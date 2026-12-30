import { ChordSequencerModel } from '../models/ChordSequencerModel.js';
import { MusicXmlService } from '../services/MusicXmlService.js';
import { MidiExportService } from '../services/MidiExportService.js';
import { WebAudioSynthService } from '../services/WebAudioSynthService.js';
import { MidiTransportService } from '../services/MidiTransportService.js';
import { PlaybackScheduler } from '../services/PlaybackScheduler.js';
import { MidiRecorderService } from '../services/MidiRecorderService.js';
import { TouchGestureHandler } from '../services/TouchGestureHandler.js';

const PIN_STORAGE_KEY = 'wifi_midi_pairing_pin_v1';

export class MidiClientController {
    constructor(model, surfaceView, modalView, chordModel, chordView, mcuView = null) {
        this.model = model;
        this.surfaceView = surfaceView;
        this.modalView = modalView;
        this.chordModel = chordModel;
        this.chordView = chordView;
        this.mcuView = mcuView;

        this.activeKnobPointers = new Array(8).fill(null);
        this.activeFaderPointers = new Array(8).fill(null);
        this.activeXyPointer = null;
        this.padRepeatTimers = new Map();
        this.dawSyncEnabled = false;
        this.isPromptingPin = false;
        this.wakeLockSentinel = null;
        this.aiUndoSnapshot = null;
        this.previewSynth = new WebAudioSynthService();
        this.lastMidiStatus = {
            connected: false,
            outPort: null,
            inPort: null,
            availableOutputs: [],
            availableInputs: [],
        };

        this.transport = new MidiTransportService({
            getChannel: () => this.model.midiChannel,
            getPin: () => localStorage.getItem(PIN_STORAGE_KEY) || '',
            onStatusChange: (connected, label) => {
                this.surfaceView.setConnectionStatus(connected, label);
            },
            onMessage: (msg) => this.#handleIncomingMidi(msg),
            onAuthRequired: () => this.#promptForPairingPin(),
        });

        this.scheduler = new PlaybackScheduler({
            chordModel: this.chordModel,
            sendMidi: (payload) => this.#emitMidi(payload),
            onStepChange: (stepIndex) => this.chordView.highlightStep(stepIndex),
            onPlaybackStateChange: (isPlaying) => this.chordView.setPlaybackState(isPlaying),
        });

        this.recorder = new MidiRecorderService({
            chordModel: this.chordModel,
            getRecordMode: () => this.chordView.recModeSelect?.value || 'freetime',
            onRecordingStateChange: (isRecording) => this.chordView.setRecordingState(isRecording),
            onTapBarStateChange: (armed, count) => this.chordView.setTapBarState(armed, count),
            onTapBarFlash: (count) => this.chordView.flashTapBar(count),
            onTakeComplete: (summary) => {
                this.chordView.syncFromModel(this.chordModel);
                if (summary) this.chordView.setAiRecordingAvailable(summary);
            },
            onStepChordCommitted: (nextText, activeIdx, summary) => {
                this.chordView.progressionInput.value = nextText;
                this.chordView.renderChordCards(this.chordModel.parsedChords, activeIdx);
                if (summary) this.chordView.setAiRecordingAvailable(summary);
            },
        });

        this.touchHandler = new TouchGestureHandler({
            onTwoFingerStart: () => {
                this.activeKnobPointers.fill(null);
                this.activeFaderPointers.fill(null);
                this.activeXyPointer = null;
                this.surfaceView.clearPitchModPointers();
                this.mcuView?.clearActivePointers();
            },
        });
    }

    initialize() {
        this.surfaceView.renderChannelOptions(this.model.midiChannel);
        this.surfaceView.renderBankOptions(this.model.banks, this.model.activeBankId);
        this.surfaceView.setPadVelocityMode(this.model.padVelocityMode);

        this.#bindHeaderEvents();
        this.#bindTabEvents();
        this.#bindExpressionEvents();
        this.#bindPadToolbarEvents();
        this.#bindChordSequencerEvents();
        this.mcuView?.initialize((action) => this.transport.send(action));
        this.touchHandler.bind();

        this.chordView.syncFromModel(this.chordModel);
        this.#renderControlSurface();

        this.surfaceView.setActiveTab(this.model.activeTab);

        window.addEventListener('resize', () => this.surfaceView.refreshAllMarquees());
        this.#setupScreenWakeLock();
        this.transport.connect();
    }

    #setupScreenWakeLock() {
        if (!('wakeLock' in navigator) || typeof navigator.wakeLock?.request !== 'function') return;

        const acquire = async () => {
            if (document.visibilityState !== 'visible' || this.wakeLockSentinel) return;
            try {
                this.wakeLockSentinel = await navigator.wakeLock.request('screen');
                this.wakeLockSentinel.addEventListener('release', () => {
                    this.wakeLockSentinel = null;
                });
            } catch {
                // Ignore if browser rejects wake lock before gesture or low-power mode
            }
        };

        document.addEventListener('pointerdown', acquire, { passive: true });
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                acquire();
            }
        });
    }

    #renderControlSurface() {
        this.surfaceView.renderSurface(this.model, {
            bindKnobEvents: (i, refs) => this.#bindKnobEvents(i, refs),
            bindFaderEvents: (i, refs) => this.#bindFaderEvents(i, refs),
            bindSwitchEvents: (i, refs) => this.#bindSwitchEvents(i, refs),
            bindPadEvents: (i, refs) => this.#bindPadEvents(i, refs),
        });
    }

    #bindTabEvents() {
        this.surfaceView.tabButtons.forEach((btn) => {
            btn.addEventListener('click', () => {
                const selectedTab = btn.dataset.tab;
                this.model.setActiveTab(selectedTab);
                this.surfaceView.setActiveTab(selectedTab);
                if (this.surfaceView.workspaceScrollShell) {
                    this.surfaceView.workspaceScrollShell.scrollTop = 0;
                } else {
                    window.scrollTo(0, 0);
                }
            });
        });
    }

    #bindHeaderEvents() {
        this.surfaceView.bankSelect?.addEventListener('change', (e) => {
            if (this.model.selectBank(e.target.value)) {
                this.#renderControlSurface();
                this.surfaceView.setActiveTab(this.model.activeTab);
            }
        });

        this.surfaceView.saveBankBtn?.addEventListener('click', async () => {
            const name = await this.modalView.openPrompt({
                title: 'Save Controller Bank',
                label: 'New Bank Name',
                defaultValue: '',
                placeholder: 'e.g. Ableton Live Set',
                confirmText: 'Save Bank',
            });
            if (!name) return;
            if (this.model.saveAsNewBank(name)) {
                this.surfaceView.renderBankOptions(this.model.banks, this.model.activeBankId);
            }
        });

        this.surfaceView.deleteBankBtn?.addEventListener('click', async () => {
            if (this.model.banks.length <= 1) return;
            const current = this.model.banks.find((b) => b.id === this.model.activeBankId);
            const confirmed = await this.modalView.openConfirm({
                title: 'Delete Bank',
                message: `Delete preset bank "${current?.name || ''}"?`,
                confirmText: 'Delete',
                isDanger: true,
            });
            if (confirmed && this.model.deleteActiveBank()) {
                this.surfaceView.renderBankOptions(this.model.banks, this.model.activeBankId);
                this.#renderControlSurface();
                this.surfaceView.setActiveTab(this.model.activeTab);
            }
        });

        this.surfaceView.exportBanksBtn?.addEventListener('click', () => {
            const json = this.model.exportBanksJson();
            const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'modio-banks.json';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
        });

        this.surfaceView.importBanksInput?.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
                const text = await file.text();
                this.model.importBanksJson(text);
                this.surfaceView.renderBankOptions(this.model.banks, this.model.activeBankId);
                this.#renderControlSurface();
                this.surfaceView.setActiveTab(this.model.activeTab);
            } catch (err) {
                await this.modalView.openConfirm({
                    title: 'Bank Import Error',
                    message: err.message,
                    confirmText: 'OK',
                    isDanger: true,
                });
            } finally {
                e.target.value = '';
            }
        });

        this.surfaceView.midiPortsBtn?.addEventListener('click', async () => {
            this.transport.send({ type: 'list_ports' });
            const selection = await this.modalView.openMidiPorts({
                outputs: this.lastMidiStatus.availableOutputs,
                inputs: this.lastMidiStatus.availableInputs,
                activeOut: this.lastMidiStatus.outPort || '',
                activeIn: this.lastMidiStatus.inPort || '',
                onRefresh: () => this.transport.send({ type: 'list_ports' }),
            });
            if (selection && (selection.outPort || selection.inPort)) {
                this.transport.send({
                    type: 'select_ports',
                    outPort: selection.outPort,
                    inPort: selection.inPort,
                });
            }
        });

        this.surfaceView.previewSynthBtn?.addEventListener('click', () => {
            const next = !this.previewSynth.enabled;
            this.previewSynth.setEnabled(next);
            this.previewSynth.setSustain(this.model.isSustainOn);
            this.surfaceView.setPreviewSynthState(next);
        });

        this.surfaceView.panicBtn?.addEventListener('click', () => {
            this.#triggerMidiPanic();
        });

        this.surfaceView.sustainBtn.addEventListener('click', () => {
            const nextState = !this.model.isSustainOn;
            this.model.setSustain(nextState);
            this.surfaceView.setSustainState(nextState);
            this.previewSynth.setSustain(nextState);
            this.transport.send({
                type: 'cc',
                cc: 64,
                value: nextState ? 127 : 0,
            });
        });

        this.surfaceView.editModeBtn.addEventListener('click', () => {
            this.model.isEditMode = !this.model.isEditMode;
            this.surfaceView.setEditMode(this.model.isEditMode);
        });

        this.surfaceView.resetMapBtn.addEventListener('click', async () => {
            const confirmed = await this.modalView.openConfirm({
                title: 'Reset Controller Mapping',
                message: 'Restore all knob, fader, and pad names and MIDI numbers back to defaults?',
                confirmText: 'Reset All',
                isDanger: true,
            });
            if (confirmed) {
                this.model.reset();
                this.#renderControlSurface();
                this.surfaceView.setActiveTab(this.model.activeTab);
            }
        });

        this.surfaceView.channelSelect.addEventListener('change', (e) => {
            if (this.model.isSustainOn) {
                this.transport.send({ type: 'cc', cc: 64, value: 0 });
                this.model.setSustain(false);
                this.surfaceView.setSustainState(false);
            }
            if (this.scheduler.isPlaying) {
                this.scheduler.stop();
            }
            this.model.setMidiChannel(parseInt(e.target.value, 10));
        });

        this.surfaceView.fullscreenBtn.addEventListener('click', () => {
            if (!document.fullscreenElement) {
                document.documentElement.requestFullscreen().catch(() => {});
            } else {
                document.exitFullscreen();
            }
        });
    }

    #bindChordSequencerEvents() {
        const refreshProgression = (partialOverride) => {
            this.chordModel.updateSettings({
                ...(partialOverride || {
                    progressionText: this.chordView.progressionInput.value,
                    bpm: this.chordView.bpmInput.value,
                    beatsPerBar: this.chordView.beatsPerBarInput.value,
                    beatUnit: this.chordView.beatUnitSelect.value,
                    barsPerChord: this.chordView.barsPerChordSelect.value,
                    octave: this.chordView.octaveSelect.value,
                    style: this.chordView.styleSelect?.value,
                    humanize: this.chordView.humanizeInput?.value,
                    strumMs: this.chordView.strumInput?.value,
                    dynamicsCurve: this.chordView.dynamicsSelect?.value,
                }),
            });
            this.chordView.renderChordCards(
                this.chordModel.parsedChords,
                this.chordModel.currentStepIndex
            );
        };

        this.chordView.progressionInput.addEventListener('input', () =>
            refreshProgression({ progressionText: this.chordView.progressionInput.value })
        );
        this.chordView.bpmInput.addEventListener('change', () =>
            refreshProgression({ bpm: this.chordView.bpmInput.value })
        );
        this.chordView.beatsPerBarInput.addEventListener('change', () =>
            refreshProgression({ beatsPerBar: this.chordView.beatsPerBarInput.value })
        );
        this.chordView.beatUnitSelect.addEventListener('change', () =>
            refreshProgression({ beatUnit: this.chordView.beatUnitSelect.value })
        );
        this.chordView.barsPerChordSelect.addEventListener('change', () =>
            refreshProgression({ barsPerChord: this.chordView.barsPerChordSelect.value })
        );
        this.chordView.octaveSelect.addEventListener('change', () =>
            refreshProgression({ octave: this.chordView.octaveSelect.value })
        );
        this.chordView.styleSelect?.addEventListener('change', () =>
            refreshProgression({ style: this.chordView.styleSelect.value })
        );
        this.chordView.humanizeInput?.addEventListener('input', () =>
            refreshProgression({ humanize: this.chordView.humanizeInput.value })
        );
        this.chordView.strumInput?.addEventListener('input', () =>
            refreshProgression({ strumMs: this.chordView.strumInput.value })
        );
        this.chordView.dynamicsSelect?.addEventListener('change', () =>
            refreshProgression({ dynamicsCurve: this.chordView.dynamicsSelect.value })
        );

        this.chordView.aiGenerateBtn?.addEventListener('click', () => this.#handleAiArrangeGenerate());
        this.chordView.aiPromptInput?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                this.#handleAiArrangeGenerate();
            }
        });
        this.chordView.aiApplyBtn?.addEventListener('click', () => this.#handleAiArrangeApply());
        this.chordView.aiRevertBtn?.addEventListener('click', () => this.#handleAiArrangeRevert());

        this.chordView.sheetFileInput?.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;

            try {
                const { content, isXml } = await MusicXmlService.extractSheetContent(file);

                if (isXml) {
                    const importedScore = ChordSequencerModel.parseMusicXmlTimeline(content);
                    this.chordModel.loadImportedScore(importedScore);
                } else {
                    this.chordModel.updateSettings({ progressionText: content.trim() });
                }

                if (this.scheduler.isPlaying) this.scheduler.stop();
                this.chordView.syncFromModel(this.chordModel);
            } catch (err) {
                console.error('[Sheet Import Error]', err.message);
                await this.modalView.openConfirm({
                    title: 'Sheet Import Error',
                    message: err.message,
                    confirmText: 'OK',
                    isDanger: true,
                });
            } finally {
                e.target.value = '';
            }
        });

        this.chordView.exportBtn?.addEventListener('click', async () => {
            if (!this.chordModel.parsedChords.length) return;

            const chosenTitle = await this.modalView.openPrompt({
                title: 'Export MusicXML',
                label: 'Score Title / File Name',
                defaultValue: 'MODIO Session',
                placeholder: 'e.g. Ballad in C',
                confirmText: 'Export',
            });

            if (!chosenTitle) return;

            const xmlContent = this.chordModel.exportToMusicXml(chosenTitle);
            MusicXmlService.downloadMusicXml(xmlContent, chosenTitle);
        });

        this.chordView.midiExportBtn?.addEventListener('click', async () => {
            if (!this.chordModel.parsedChords.length) return;

            const chosenTitle = await this.modalView.openPrompt({
                title: 'Export Standard MIDI (.mid)',
                label: 'MIDI File Name',
                defaultValue: 'MODIO Session',
                placeholder: 'e.g. Gospel Progression',
                confirmText: 'Export .mid',
            });
            if (!chosenTitle) return;

            const bytes = MidiExportService.buildMidiBytes(
                {
                    parsedChords: this.chordModel.parsedChords,
                    bpm: this.chordModel.bpm,
                    beatsPerBar: this.chordModel.beatsPerBar,
                    beatUnit: this.chordModel.beatUnit,
                    channel: this.model.midiChannel,
                    buildStepEvents: (chord, durMs, idx, next) =>
                        this.chordModel.buildStepEvents(chord, durMs, idx, next),
                },
                chosenTitle
            );
            MidiExportService.downloadMidi(bytes, chosenTitle);
        });

        this.chordView.dawSyncBtn?.addEventListener('click', () => {
            this.dawSyncEnabled = !this.dawSyncEnabled;
            this.chordView.setDawSyncState(this.dawSyncEnabled);
        });

        this.chordView.onCardSelect = (index) => {
            this.scheduler.jumpToStep(index);
        };

        this.chordView.loopToggleBtn.addEventListener('click', () => {
            this.chordModel.updateSettings({ loop: !this.chordModel.loop });
            this.chordView.setLoopState(this.chordModel.loop);
        });

        this.chordView.playStopBtn.addEventListener('click', () => {
            if (this.scheduler.isPlaying) {
                this.scheduler.stop();
            } else {
                if (this.recorder.isRecording) this.recorder.toggle(false);
                this.scheduler.start(0);
            }
        });

        this.chordView.recordBtn?.addEventListener('click', () => {
            this.chordView.recordBtn?.blur();
            if (!this.recorder.isRecording && this.scheduler.isPlaying) {
                this.scheduler.stop();
            }
            this.recorder.toggle();
        });

        this.chordView.tapBarBtn?.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            this.recorder.markFreeTimeBar();
        });

        document.addEventListener('keydown', (e) => {
            if (e.code !== 'Space' || e.repeat) return;
            if (!this.recorder.isRecording || this.recorder.activeRecordMode !== 'freetime') return;

            const tag = document.activeElement?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            if (this.modalView.backdrop?.classList.contains('open')) return;

            e.preventDefault();
            this.recorder.markFreeTimeBar();
        });
    }

    #bindPadToolbarEvents() {
        this.surfaceView.padVelModeBtn?.addEventListener('click', () => {
            const next = this.model.padVelocityMode === 'dynamic' ? 'fixed' : 'dynamic';
            this.model.setPadVelocityMode(next);
            this.surfaceView.setPadVelocityMode(next);
        });

        this.surfaceView.noteRepeatSelect?.addEventListener('change', (e) => {
            this.model.setNoteRepeatRate(e.target.value);
        });
    }

    #bindExpressionEvents() {
        this.surfaceView.bindPitchModEvents({
            isEditMode: () => this.model.isEditMode,
            onPitchChange: (val) => {
                this.model.pitchBendValue = val;
                this.surfaceView.updatePitchBend(val);
                this.transport.send({ type: 'pitch', value: val });
            },
            onModChange: (val) => {
                this.model.modWheelValue = val;
                this.surfaceView.updateModWheel(val);
                this.transport.send({ type: 'cc', cc: this.model.map.mod.cc, value: val });
            },
            onModEdit: async () => {
                const res = await this.modalView.openEdit({
                    title: 'Edit Mod Strip',
                    currentName: this.model.map.mod.name,
                    currentMidi: this.model.map.mod.cc,
                    controlType: 'xy',
                });
                if (res) {
                    this.model.updateControlConfig('mod', 0, res.name, res.midi);
                    this.surfaceView.updateModMeta(this.model.map.mod);
                }
            },
        });

        const xyPad = this.surfaceView.xyPad;
        if (xyPad) {
            const updateXyFromPoint = (clientX, clientY) => {
                const rect = xyPad.getBoundingClientRect();
                const ratioX = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
                const ratioY = Math.max(0, Math.min(1, (rect.bottom - clientY) / Math.max(1, rect.height)));
                const nextX = Math.round(ratioX * 127);
                const nextY = Math.round(ratioY * 127);

                if (nextX !== this.model.xyValues.x) {
                    this.model.xyValues.x = nextX;
                    this.transport.send({ type: 'cc', cc: this.model.map.xy.xCc, value: nextX });
                }
                if (nextY !== this.model.xyValues.y) {
                    this.model.xyValues.y = nextY;
                    this.transport.send({ type: 'cc', cc: this.model.map.xy.yCc, value: nextY });
                }
                this.surfaceView.updateXyPad(nextX, nextY);
            };

            xyPad.addEventListener('pointerdown', (e) => {
                if (this.model.isEditMode || this.activeXyPointer !== null) return;
                xyPad.setPointerCapture(e.pointerId);
                this.activeXyPointer = e.pointerId;
                updateXyFromPoint(e.clientX, e.clientY);
            });

            xyPad.addEventListener('pointermove', (e) => {
                if (this.activeXyPointer !== e.pointerId) return;
                updateXyFromPoint(e.clientX, e.clientY);
            });

            const releaseXy = (e) => {
                if (this.activeXyPointer === e.pointerId) this.activeXyPointer = null;
            };
            xyPad.addEventListener('pointerup', releaseXy);
            xyPad.addEventListener('pointercancel', releaseXy);
        }

        this.surfaceView.xyXEditBtn?.addEventListener('click', async () => {
            const res = await this.modalView.openEdit({
                title: 'Edit XY Pad — X Axis',
                currentName: this.model.map.xy.xName,
                currentMidi: this.model.map.xy.xCc,
                controlType: 'xy',
            });
            if (res) {
                this.model.updateControlConfig('xy_x', 0, res.name, res.midi);
                this.surfaceView.updateXyMeta(this.model.map.xy);
            }
        });

        this.surfaceView.xyYEditBtn?.addEventListener('click', async () => {
            const res = await this.modalView.openEdit({
                title: 'Edit XY Pad — Y Axis',
                currentName: this.model.map.xy.yName,
                currentMidi: this.model.map.xy.yCc,
                controlType: 'xy',
            });
            if (res) {
                this.model.updateControlConfig('xy_y', 0, res.name, res.midi);
                this.surfaceView.updateXyMeta(this.model.map.xy);
            }
        });
    }

    async #handleAiArrangeGenerate() {
        const ctx = this.chordView.getAiRequestContext();
        const hasAnyInput = Boolean(
            ctx.currentNotation.trim() ||
            ctx.recordedMidiSummary ||
            ctx.audioData ||
            ctx.userPrompt
        );
        if (!hasAnyInput) {
            this.chordView.showAiError('Select a context source or enter a prompt first.');
            return;
        }

        const payload = {
            ...ctx,
            songSettings: {
                bpm: this.chordModel.bpm,
                timeSig: `${this.chordModel.beatsPerBar}/${this.chordModel.beatUnit}`,
                style: this.chordModel.style,
                humanize: this.chordModel.humanize,
                chordRoll: this.chordModel.strumMs,
                dynamicsCurve: this.chordModel.dynamicsCurve,
            },
        };

        this.chordView.showAiError('');
        this.chordView.setAiLoading(true);
        try {
            const res = await fetch('/api/ai-arrange', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || `AI Arranger error (${res.status})`);
            }
            this.chordView.showAiPreview(data);
        } catch (err) {
            this.chordView.showAiError(err.message || 'Unable to reach AI Arranger.');
        } finally {
            this.chordView.setAiLoading(false);
        }
    }

    #handleAiArrangeApply() {
        const suggestion = this.chordView.aiCurrentSuggestion;
        if (!suggestion || !suggestion.updatedNotation) return;

        this.aiUndoSnapshot = {
            progressionText: this.chordModel.progressionText,
            humanize: this.chordModel.humanize,
            strumMs: this.chordModel.strumMs,
            dynamicsCurve: this.chordModel.dynamicsCurve,
        };

        const partial = { progressionText: suggestion.updatedNotation };
        if (this.chordView.aiApplySettingsCheck?.checked && suggestion.recommendedSettings) {
            const rec = suggestion.recommendedSettings;
            if (typeof rec.humanizePercent === 'number') partial.humanize = rec.humanizePercent;
            if (typeof rec.chordRollMs === 'number') partial.strumMs = rec.chordRollMs;
            if (rec.dynamicsCurve) partial.dynamicsCurve = rec.dynamicsCurve;
        }

        if (this.scheduler.isPlaying) this.scheduler.stop();
        this.chordModel.updateSettings(partial);
        this.chordView.syncFromModel(this.chordModel);
        this.chordView.setAiRevertEnabled(true);
        this.surfaceView.showToast('AI arrangement applied', { variant: 'success', durationMs: 2200 });
    }

    #handleAiArrangeRevert() {
        if (!this.aiUndoSnapshot) return;
        if (this.scheduler.isPlaying) this.scheduler.stop();
        this.chordModel.updateSettings(this.aiUndoSnapshot);
        this.chordView.syncFromModel(this.chordModel);
        this.aiUndoSnapshot = null;
        this.chordView.setAiRevertEnabled(false);
        this.surfaceView.showToast('Reverted to previous arrangement', { variant: 'info', durationMs: 2200 });
    }

    #triggerMidiPanic() {
        if (this.scheduler.isPlaying) {
            this.scheduler.stop();
        }
        this.padRepeatTimers.forEach((timerId) => clearInterval(timerId));
        this.padRepeatTimers.clear();

        this.model.setSustain(false);
        this.surfaceView.setSustainState(false);
        this.model.pitchBendValue = 8192;
        this.surfaceView.updatePitchBend(8192);

        this.previewSynth.setSustain(false);
        this.previewSynth.allNotesOff();

        this.transport.send({ type: 'panic', allChannels: true });
        this.surfaceView.showToast('MIDI Panic sent — all notes silenced', {
            variant: 'danger',
            durationMs: 2200,
        });

        if (this.surfaceView.panicBtn) {
            this.surfaceView.panicBtn.classList.add('flashing');
            setTimeout(() => this.surfaceView.panicBtn?.classList.remove('flashing'), 220);
        }
    }

    #emitMidi(payload) {
        if (this.previewSynth.enabled) {
            if (payload.type === 'noteon' && (payload.velocity ?? 100) > 0) {
                this.previewSynth.noteOn(payload.note, payload.velocity);
            } else if (payload.type === 'noteoff' || (payload.type === 'noteon' && payload.velocity === 0)) {
                this.previewSynth.noteOff(payload.note);
            }
        }
        return this.transport.send(payload);
    }

    async #promptForPairingPin() {
        if (this.isPromptingPin) return;
        this.isPromptingPin = true;
        try {
            const enteredPin = await this.modalView.openPrompt({
                title: 'LAN Pairing PIN Required',
                message: 'Enter the MODIO_PIN configured on the server.',
                label: 'Pairing PIN',
                defaultValue: '',
                placeholder: 'e.g. 1234',
                confirmText: 'Connect',
            });
            if (enteredPin) {
                localStorage.setItem(PIN_STORAGE_KEY, enteredPin.trim());
                this.transport.connect();
            }
        } finally {
            this.isPromptingPin = false;
        }
    }

    #handleIncomingMidi(msg) {
        if (msg.type === 'mcu_state') {
            this.mcuView?.applyFullState(msg);
            return;
        }
        if (msg.type === 'mcu_strip_update') {
            this.mcuView?.updateStrip(msg.strip);
            return;
        }
        if (msg.type === 'mcu_leds') {
            this.mcuView?.updateLeds(msg.leds);
            return;
        }

        if (msg.type === 'daw_bpm') {
            if (this.dawSyncEnabled && typeof msg.bpm === 'number') {
                const rounded = Math.round(msg.bpm);
                if (rounded !== this.chordModel.bpm) {
                    this.chordModel.updateSettings({ bpm: rounded });
                    if (this.chordView.bpmInput) this.chordView.bpmInput.value = String(rounded);
                }
            }
            return;
        }

        if (msg.type === 'daw_transport') {
            if (!this.dawSyncEnabled) return;
            if (msg.action === 'start') {
                if (this.recorder.isRecording) this.recorder.toggle(false);
                this.scheduler.start(0);
            } else if (msg.action === 'continue') {
                if (!this.scheduler.isPlaying) {
                    const resumeIdx = Math.max(0, this.chordModel.currentStepIndex);
                    this.scheduler.start(resumeIdx);
                }
            } else if (msg.action === 'stop') {
                if (this.scheduler.isPlaying) this.scheduler.stop();
            }
            return;
        }

        if (msg.type === 'midi_status') {
            this.lastMidiStatus = {
                connected: Boolean(msg.connected),
                outPort: msg.outPort || null,
                inPort: msg.inPort || null,
                availableOutputs: Array.isArray(msg.availableOutputs) ? msg.availableOutputs : [],
                availableInputs: Array.isArray(msg.availableInputs) ? msg.availableInputs : [],
            };
            if (this.modalView.activeMode === 'ports') {
                this.modalView.updateMidiPortOptions({
                    outputs: this.lastMidiStatus.availableOutputs,
                    inputs: this.lastMidiStatus.availableInputs,
                    activeOut: this.lastMidiStatus.outPort || '',
                    activeIn: this.lastMidiStatus.inPort || '',
                });
            }
            if (this.transport.isConnected) {
                this.surfaceView.setConnectionStatus(
                    this.lastMidiStatus.connected,
                    this.lastMidiStatus.connected ? 'Connected' : 'Connected (No MIDI Port)'
                );
            }
            return;
        }

        if (msg.type === 'state_sync') {
            if (Array.isArray(msg.cc)) {
                msg.cc.forEach((entry) => this.#applyIncomingCc(entry));
            }
            if (Array.isArray(msg.pitch)) {
                msg.pitch.forEach((entry) => this.#applyIncomingPitch(entry));
            }
            return;
        }

        if (this.modalView.isMidiLearning && this.modalView.feedMidiLearn(msg)) {
            return;
        }

        if (msg.type === 'noteon' || msg.type === 'noteoff') {
            this.recorder.handleMidiMessage(msg);
            return;
        }

        if (msg.type === 'pitch') {
            this.#applyIncomingPitch(msg);
            return;
        }

        if (msg.type === 'cc') {
            this.#applyIncomingCc(msg);
        }
    }

    #applyIncomingPitch(msg) {
        if (msg.channel !== this.model.midiChannel || this.surfaceView.isAnyPitchDragging()) return;
        this.model.pitchBendValue = msg.value;
        this.surfaceView.updatePitchBend(msg.value);
    }

    #applyIncomingCc(msg) {
        if (msg.channel !== this.model.midiChannel) return;

        if (msg.cc === 64) {
            const isOn = msg.value >= 64;
            this.model.setSustain(isOn);
            this.surfaceView.setSustainState(isOn);
        }

        if (msg.cc === this.model.map.mod.cc && !this.surfaceView.isAnyModDragging()) {
            this.model.modWheelValue = msg.value;
            this.surfaceView.updateModWheel(msg.value);
        }

        if (this.activeXyPointer === null) {
            let xyChanged = false;
            if (msg.cc === this.model.map.xy.xCc) {
                this.model.xyValues.x = msg.value;
                xyChanged = true;
            }
            if (msg.cc === this.model.map.xy.yCc) {
                this.model.xyValues.y = msg.value;
                xyChanged = true;
            }
            if (xyChanged) {
                this.surfaceView.updateXyPad(this.model.xyValues.x, this.model.xyValues.y);
            }
        }

        this.model.map.knobs.forEach((cc, idx) => {
            if (cc === msg.cc && this.activeKnobPointers[idx] === null) {
                this.model.knobValues[idx] = msg.value;
                this.surfaceView.updateKnobValue(idx, msg.value);
            }
        });

        this.model.map.faders.forEach((cc, idx) => {
            if (cc === msg.cc && this.activeFaderPointers[idx] === null) {
                this.model.faderValues[idx] = msg.value;
                this.surfaceView.updateFaderValue(idx, msg.value);
            }
        });

        this.model.map.switches.forEach((cc, idx) => {
            if (cc === msg.cc) {
                const isOn = msg.value >= 64;
                this.model.switchValues[idx] = isOn;
                this.surfaceView.updateSwitchValue(idx, isOn);
            }
        });
    }

    #bindKnobEvents(index, { unit }) {
        let startY = 0;
        let startVal = 64;

        unit.addEventListener('click', async () => {
            if (!this.model.isEditMode) return;
            const res = await this.modalView.openEdit({
                title: `Edit Knob ${index + 1}`,
                currentName: this.model.map.knobNames[index],
                currentMidi: this.model.map.knobs[index],
                controlType: 'knob',
            });
            if (res) {
                this.model.updateControlConfig('knob', index, res.name, res.midi);
                this.surfaceView.updateKnobMeta(index, res.name, res.midi);
            }
        });

        unit.addEventListener('pointerdown', (e) => {
            if (this.model.isEditMode || this.activeKnobPointers[index] !== null) return;
            unit.setPointerCapture(e.pointerId);
            this.activeKnobPointers[index] = e.pointerId;
            startY = e.clientY;
            startVal = this.model.knobValues[index];
        });

        unit.addEventListener('pointermove', (e) => {
            if (this.model.isEditMode || this.activeKnobPointers[index] !== e.pointerId) return;
            const deltaY = startY - e.clientY;
            const newVal = Math.max(0, Math.min(127, Math.round(startVal + deltaY * 0.8)));

            if (newVal !== this.model.knobValues[index]) {
                this.model.knobValues[index] = newVal;
                this.surfaceView.updateKnobValue(index, newVal);
                this.transport.send({ type: 'cc', cc: this.model.map.knobs[index], value: newVal });
            }
        });

        const release = (e) => {
            if (this.activeKnobPointers[index] === e.pointerId) {
                this.activeKnobPointers[index] = null;
            }
        };
        unit.addEventListener('pointerup', release);
        unit.addEventListener('pointercancel', release);
    }

    #bindFaderEvents(index, { unit, track }) {
        const computeAndSend = (clientY) => {
            const rect = track.getBoundingClientRect();
            const relY = Math.max(0, Math.min(rect.height, rect.bottom - clientY));
            const midiVal = Math.round((relY / rect.height) * 127);

            if (midiVal !== this.model.faderValues[index]) {
                this.model.faderValues[index] = midiVal;
                this.surfaceView.updateFaderValue(index, midiVal);
                this.transport.send({ type: 'cc', cc: this.model.map.faders[index], value: midiVal });
            }
        };

        unit.addEventListener('click', async () => {
            if (!this.model.isEditMode) return;
            const res = await this.modalView.openEdit({
                title: `Edit Fader ${index + 1}`,
                currentName: this.model.map.faderNames[index],
                currentMidi: this.model.map.faders[index],
                controlType: 'fader',
            });
            if (res) {
                this.model.updateControlConfig('fader', index, res.name, res.midi);
                this.surfaceView.updateFaderMeta(index, res.name, res.midi);
            }
        });

        unit.addEventListener('pointerdown', (e) => {
            if (this.model.isEditMode || this.activeFaderPointers[index] !== null) return;
            track.setPointerCapture(e.pointerId);
            this.activeFaderPointers[index] = e.pointerId;
            computeAndSend(e.clientY);
        });

        track.addEventListener('pointermove', (e) => {
            if (this.model.isEditMode || this.activeFaderPointers[index] !== e.pointerId) return;
            computeAndSend(e.clientY);
        });

        const release = (e) => {
            if (this.activeFaderPointers[index] === e.pointerId) {
                this.activeFaderPointers[index] = null;
            }
        };
        track.addEventListener('pointerup', release);
        track.addEventListener('pointercancel', release);
    }

    #bindSwitchEvents(index, { unit, btn }) {
        unit.addEventListener('click', async () => {
            if (!this.model.isEditMode) return;
            const res = await this.modalView.openEdit({
                title: `Edit Switch ${index + 1}`,
                currentName: this.model.map.switchNames[index],
                currentMidi: this.model.map.switches[index],
                controlType: 'switch',
            });
            if (res) {
                this.model.updateControlConfig('switch', index, res.name, res.midi);
                this.surfaceView.updateSwitchMeta(index, res.name, res.midi);
            }
        });

        btn.addEventListener('click', () => {
            if (this.model.isEditMode) return;
            const isOn = !this.model.switchValues[index];
            this.model.switchValues[index] = isOn;
            this.surfaceView.updateSwitchValue(index, isOn);
            this.transport.send({
                type: 'cc',
                cc: this.model.map.switches[index],
                value: isOn ? 127 : 0,
            });
        });
    }

    #computePadVelocity(e, pad) {
        if (this.model.padVelocityMode === 'fixed') return 120;
        const rect = pad.getBoundingClientRect();
        const relY = Math.max(0, Math.min(1, (rect.bottom - e.clientY) / Math.max(1, rect.height)));
        let vel = 48 + relY * 79;
        if (typeof e.pressure === 'number' && e.pressure > 0 && e.pressure < 1 && e.pointerType !== 'mouse') {
            vel = vel * 0.65 + (40 + e.pressure * 87) * 0.35;
        }
        return Math.max(1, Math.min(127, Math.round(vel)));
    }

    #getNoteRepeatIntervalMs() {
        const multMap = {
            '1/8': 0.5,
            '1/16': 0.25,
            '1/16T': 1 / 6,
            '1/32': 0.125,
        };
        const mult = multMap[this.model.noteRepeatRate];
        if (!mult) return null;
        const quarterMs = 60000 / Math.max(20, this.chordModel.bpm || 105);
        return Math.max(30, Math.round(quarterMs * mult));
    }

    #stopPadRepeat(index) {
        const timerId = this.padRepeatTimers.get(index);
        if (timerId) {
            clearInterval(timerId);
            this.padRepeatTimers.delete(index);
        }
    }

    #bindPadEvents(index, { pad }) {
        let activePointerId = null;

        pad.addEventListener('click', async () => {
            if (!this.model.isEditMode) return;
            const res = await this.modalView.openEdit({
                title: `Edit Pad ${index + 1}`,
                currentName: this.model.map.padNames[index],
                currentMidi: this.model.map.pads[index],
                controlType: 'pad',
            });
            if (res) {
                this.model.updateControlConfig('pad', index, res.name, res.midi);
                this.surfaceView.updatePadMeta(index, res.name, res.midi);
            }
        });

        const triggerOn = (e) => {
            e.preventDefault();
            if (this.model.isEditMode || activePointerId !== null) return;
            activePointerId = e.pointerId;
            pad.setPointerCapture(e.pointerId);
            this.surfaceView.setPadActive(index, true);

            if (this.model.isSustainOn) {
                this.model.sustainedPads.add(index);
                this.surfaceView.setPadSustained(index, true);
            }

            const velocity = this.#computePadVelocity(e, pad);
            const note = this.model.map.pads[index];
            this.#emitMidi({ type: 'noteon', note, velocity });

            this.#stopPadRepeat(index);
            const repeatMs = this.#getNoteRepeatIntervalMs();
            if (repeatMs) {
                const timerId = setInterval(() => {
                    if (activePointerId === null) {
                        this.#stopPadRepeat(index);
                        return;
                    }
                    const currentNote = this.model.map.pads[index];
                    this.#emitMidi({ type: 'noteoff', note: currentNote });
                    this.#emitMidi({ type: 'noteon', note: currentNote, velocity });
                }, repeatMs);
                this.padRepeatTimers.set(index, timerId);
            }
        };

        const triggerOff = (e) => {
            if (activePointerId !== null && (!e || e.pointerId === activePointerId)) {
                activePointerId = null;
                this.#stopPadRepeat(index);
                this.surfaceView.setPadActive(index, false);
                this.#emitMidi({
                    type: 'noteoff',
                    note: this.model.map.pads[index],
                });
            }
        };

        pad.addEventListener('pointerdown', triggerOn);
        pad.addEventListener('pointerup', triggerOff);
        pad.addEventListener('pointercancel', triggerOff);
    }
}