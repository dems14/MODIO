import { ChordSequencerModel } from '../models/ChordSequencerModel.js';
import { MusicXmlService } from '../services/MusicXmlService.js';
import { MidiTransportService } from '../services/MidiTransportService.js';
import { PlaybackScheduler } from '../services/PlaybackScheduler.js';
import { MidiRecorderService } from '../services/MidiRecorderService.js';
import { TouchGestureHandler } from '../services/TouchGestureHandler.js';

export class MidiClientController {
    constructor(model, surfaceView, modalView, chordModel, chordView) {
        this.model = model;
        this.surfaceView = surfaceView;
        this.modalView = modalView;
        this.chordModel = chordModel;
        this.chordView = chordView;

        this.draggingKnobs = new Array(8).fill(false);
        this.draggingFaders = new Array(8).fill(false);

        this.transport = new MidiTransportService({
            getChannel: () => this.model.midiChannel,
            onStatusChange: (connected, label) => {
                this.surfaceView.setConnectionStatus(connected, label);
            },
            onMessage: (msg) => this.#handleIncomingMidi(msg),
        });

        this.scheduler = new PlaybackScheduler({
            chordModel: this.chordModel,
            sendMidi: (payload) => this.transport.send(payload),
            onStepChange: (stepIndex) => this.chordView.highlightStep(stepIndex),
            onPlaybackStateChange: (isPlaying) => this.chordView.setPlaybackState(isPlaying),
        });

        this.recorder = new MidiRecorderService({
            chordModel: this.chordModel,
            getRecordMode: () => this.chordView.recModeSelect?.value || 'freetime',
            onRecordingStateChange: (isRecording) => this.chordView.setRecordingState(isRecording),
            onTapBarStateChange: (armed, count) => this.chordView.setTapBarState(armed, count),
            onTapBarFlash: (count) => this.chordView.flashTapBar(count),
            onTakeComplete: () => this.chordView.syncFromModel(this.chordModel),
            onStepChordCommitted: (nextText, activeIdx) => {
                this.chordView.progressionInput.value = nextText;
                this.chordView.renderChordCards(this.chordModel.parsedChords, activeIdx);
            },
        });

        this.touchHandler = new TouchGestureHandler({
            onTwoFingerStart: () => {
                this.draggingKnobs.fill(false);
                this.draggingFaders.fill(false);
            },
        });
    }

    initialize() {
        this.surfaceView.renderChannelOptions();
        this.surfaceView.channelSelect.value = String(this.model.midiChannel);

        this.#bindHeaderEvents();
        this.#bindTabEvents();
        this.#bindChordSequencerEvents();
        this.touchHandler.bind();

        this.chordView.syncFromModel(this.chordModel);
        this.surfaceView.renderSurface(this.model, {
            bindKnobEvents: (i, refs) => this.#bindKnobEvents(i, refs),
            bindFaderEvents: (i, refs) => this.#bindFaderEvents(i, refs),
            bindSwitchEvents: (i, refs) => this.#bindSwitchEvents(i, refs),
            bindPadEvents: (i, refs) => this.#bindPadEvents(i, refs),
        });

        this.surfaceView.setActiveTab(this.model.activeTab);

        window.addEventListener('resize', () => this.surfaceView.refreshAllMarquees());
        this.transport.connect();
    }

    #bindTabEvents() {
        this.surfaceView.tabButtons.forEach((btn) => {
            btn.addEventListener('click', () => {
                const selectedTab = btn.dataset.tab;
                this.model.setActiveTab(selectedTab);
                this.surfaceView.setActiveTab(selectedTab);
                window.scrollTo(0, 0);
            });
        });
    }

    #bindHeaderEvents() {
        this.surfaceView.sustainBtn.addEventListener('click', () => {
            const nextState = !this.model.isSustainOn;
            this.model.setSustain(nextState);
            this.surfaceView.setSustainState(nextState);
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
                this.surfaceView.renderSurface(this.model, {
                    bindKnobEvents: (i, refs) => this.#bindKnobEvents(i, refs),
                    bindFaderEvents: (i, refs) => this.#bindFaderEvents(i, refs),
                    bindSwitchEvents: (i, refs) => this.#bindSwitchEvents(i, refs),
                    bindPadEvents: (i, refs) => this.#bindPadEvents(i, refs),
                });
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

    #handleIncomingMidi(msg) {
        if (msg.type === 'noteon' || msg.type === 'noteoff') {
            this.recorder.handleMidiMessage(msg);
            return;
        }

        if (msg.type !== 'cc' || msg.channel !== this.model.midiChannel) return;

        this.model.map.knobs.forEach((cc, idx) => {
            if (cc === msg.cc && !this.draggingKnobs[idx]) {
                this.model.knobValues[idx] = msg.value;
                this.surfaceView.updateKnobValue(idx, msg.value);
            }
        });

        this.model.map.faders.forEach((cc, idx) => {
            if (cc === msg.cc && !this.draggingFaders[idx]) {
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
            if (this.model.isEditMode || !e.isPrimary) return;
            unit.setPointerCapture(e.pointerId);
            this.draggingKnobs[index] = true;
            startY = e.clientY;
            startVal = this.model.knobValues[index];
        });

        unit.addEventListener('pointermove', (e) => {
            if (this.model.isEditMode || !this.draggingKnobs[index] || !unit.hasPointerCapture(e.pointerId)) return;
            const deltaY = startY - e.clientY;
            const newVal = Math.max(0, Math.min(127, Math.round(startVal + deltaY * 0.8)));

            if (newVal !== this.model.knobValues[index]) {
                this.model.knobValues[index] = newVal;
                this.surfaceView.updateKnobValue(index, newVal);
                this.transport.send({ type: 'cc', cc: this.model.map.knobs[index], value: newVal });
            }
        });

        const release = () => {
            this.draggingKnobs[index] = false;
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
            if (this.model.isEditMode || !e.isPrimary) return;
            track.setPointerCapture(e.pointerId);
            this.draggingFaders[index] = true;
            computeAndSend(e.clientY);
        });

        track.addEventListener('pointermove', (e) => {
            if (this.model.isEditMode || !this.draggingFaders[index] || !track.hasPointerCapture(e.pointerId)) return;
            computeAndSend(e.clientY);
        });

        const release = () => {
            this.draggingFaders[index] = false;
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
            if (this.model.isEditMode || !e.isPrimary) return;
            activePointerId = e.pointerId;
            pad.setPointerCapture(e.pointerId);
            this.surfaceView.setPadActive(index, true);

            if (this.model.isSustainOn) {
                this.model.sustainedPads.add(index);
                this.surfaceView.setPadSustained(index, true);
            }

            this.transport.send({
                type: 'noteon',
                note: this.model.map.pads[index],
                velocity: 120,
            });
        };

        const triggerOff = (e) => {
            if (activePointerId !== null && (!e || e.pointerId === activePointerId)) {
                activePointerId = null;
                this.surfaceView.setPadActive(index, false);
                this.transport.send({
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