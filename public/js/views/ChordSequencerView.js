import { ControllerStateModel } from '../models/ControllerStateModel.js';
import { GENRE_STYLES } from '../data/genreStyles.js';
import { GrandStaffRenderer } from './GrandStaffRenderer.js';
import { AccordionManager } from '../services/AccordionManager.js';
import { CustomSelectService } from '../services/CustomSelectService.js';

export class ChordSequencerView {
    constructor() {
        this.progressionInput = document.getElementById('chordProgressionInput');
        this.sheetFileInput = document.getElementById('sheetFileInput');
        this.exportBtn = document.getElementById('sheetExportBtn');
        this.midiExportBtn = document.getElementById('midiExportBtn');
        this.sheetMenuBtn = document.getElementById('sheetMenuBtn');
        this.sheetMenuPopover = document.getElementById('sheetMenuPopover');
        this.dawSyncBtn = document.getElementById('dawSyncBtn');
        this.bpmInput = document.getElementById('chordBpmInput');
        this.bpmMinusBtn = document.getElementById('bpmMinusBtn');
        this.bpmPlusBtn = document.getElementById('bpmPlusBtn');
        this.settingsDrawer = document.getElementById('chordSettingsDrawer');
        this.settingsToggleBtn = document.getElementById('chordSettingsToggle');
        this.settingsSummaryEl = document.getElementById('chordSettingsSummary');
        this.editorDrawer = document.getElementById('chordEditorDrawer');
        this.editorToggleBtn = document.getElementById('chordEditorToggle');
        this.editorSummaryEl = document.getElementById('chordEditorSummary');
        this.openAiArrangeBtn = document.getElementById('openAiArrangeBtn');
        this.aiDrawer = document.getElementById('aiArrangeDrawer');
        this.aiToggleBtn = document.getElementById('aiArrangeToggle');
        this.aiSummaryEl = document.getElementById('aiArrangeSummary');
        this.aiCtxRecordingBtn = document.getElementById('aiCtxRecordingBtn');
        this.aiCtxAudioBtn = document.getElementById('aiCtxAudioBtn');
        this.aiCtxNotationBtn = document.getElementById('aiCtxNotationBtn');
        this.aiAudioBar = document.getElementById('aiAudioBar');
        this.aiMicRecordBtn = document.getElementById('aiMicRecordBtn');
        this.aiAudioFileInput = document.getElementById('aiAudioFileInput');
        this.aiAudioStatus = document.getElementById('aiAudioStatus');
        this.aiAudioClearBtn = document.getElementById('aiAudioClearBtn');
        this.aiPromptChips = document.getElementById('aiPromptChips');
        this.aiPromptInput = document.getElementById('aiPromptInput');
        this.aiGenerateBtn = document.getElementById('aiGenerateBtn');
        this.aiErrorBanner = document.getElementById('aiErrorBanner');
        this.aiPreviewCard = document.getElementById('aiPreviewCard');
        this.aiPreviewSummary = document.getElementById('aiPreviewSummary');
        this.aiPreviewChanges = document.getElementById('aiPreviewChanges');
        this.aiRecSettingsRow = document.getElementById('aiRecSettingsRow');
        this.aiPreviewRecSettings = document.getElementById('aiPreviewRecSettings');
        this.aiApplySettingsCheck = document.getElementById('aiApplySettingsCheck');
        this.aiPreviewNotation = document.getElementById('aiPreviewNotation');
        this.aiApplyBtn = document.getElementById('aiApplyBtn');
        this.aiRevertBtn = document.getElementById('aiRevertBtn');
        this.aiContextState = {
            includeRecording: false,
            includeAudio: false,
            includeNotation: true,
        };
        this.aiLastRecordedSummary = null;
        this.aiAttachedAudio = null;
        this.aiMediaRecorder = null;
        this.aiMicStream = null;
        this.aiMicChunks = [];
        this.aiCurrentSuggestion = null;
        this.beatsPerBarInput = document.getElementById('timeSigNumerator');
        this.beatUnitSelect = document.getElementById('timeSigDenominator');
        this.barsPerChordSelect = document.getElementById('barsPerChordSelect');
        this.octaveSelect = document.getElementById('chordOctaveSelect');
        this.styleSelect = document.getElementById('chordStyleSelect');
        this.styleDropdownBtn = document.getElementById('styleDropdownBtn');
        this.styleDropdownLabel = document.getElementById('styleDropdownLabel');
        this.styleDropdownMenu = document.getElementById('styleDropdownMenu');
        this.humanizeInput = document.getElementById('chordHumanizeInput');
        this.humanizeValueEl = document.getElementById('chordHumanizeValue');
        this.strumInput = document.getElementById('chordStrumInput');
        this.strumValueEl = document.getElementById('chordStrumValue');
        this.dynamicsSelect = document.getElementById('chordDynamicsSelect');
        this.notationChipRow = document.getElementById('notationChipRow');
        this.loopToggleBtn = document.getElementById('chordLoopBtn');
        this.playStopBtn = document.getElementById('chordPlayBtn');
        this.recordBtn = document.getElementById('chordRecordBtn');
        this.recModeSelect = document.getElementById('chordRecModeSelect');
        this.tapBarBtn = document.getElementById('tapBarBtn');
        this.tapBarTextEl = this.tapBarBtn?.querySelector('.tap-bar-text') || null;
        this.tapBarFlashTimer = null;
        this.pentagramContainer = document.getElementById('pentagramContainer');
        this.cardsContainer = document.getElementById('chordCardsContainer');
        this.cardElements = [];
        this.lastRenderedChords = [];
        this.lastActiveIndex = -1;
        this.pentagramMeta = { barsPerRow: 4, systemHeight: 164 };
        this.activeMeasureEl = null;
        this.onCardSelect = null;

        this.#populateStyleOptions();
        this.#bindHeaderDrawers();
        this.#bindNotationChips();
        this.#bindAiArrangeUi();
        this.#bindResponsiveResize();
    }

    #bindHeaderDrawers() {
        // Sheet / MIDI dropdown menu
        if (this.sheetMenuBtn && this.sheetMenuPopover) {
            const closeSheetMenu = () => {
                this.sheetMenuPopover.classList.remove('open');
                this.sheetMenuPopover.setAttribute('aria-hidden', 'true');
                this.sheetMenuBtn.setAttribute('aria-expanded', 'false');
            };

            this.sheetMenuBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const willOpen = !this.sheetMenuPopover.classList.contains('open');
                this.sheetMenuPopover.classList.toggle('open', willOpen);
                this.sheetMenuPopover.setAttribute('aria-hidden', String(!willOpen));
                this.sheetMenuBtn.setAttribute('aria-expanded', String(willOpen));
            });

            this.sheetMenuPopover.addEventListener('click', () => closeSheetMenu());
            document.addEventListener('click', (e) => {
                if (!this.sheetMenuPopover.contains(e.target) && !this.sheetMenuBtn.contains(e.target)) {
                    closeSheetMenu();
                }
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') closeSheetMenu();
            });
        }

        // Collapsible Song & Style Settings drawer (single-open accordion)
        if (this.settingsDrawer && this.settingsToggleBtn) {
            AccordionManager.register('song-settings', {
                setOpen: (open) => {
                    this.settingsDrawer.classList.toggle('collapsed', !open);
                    this.settingsToggleBtn.setAttribute('aria-expanded', String(open));
                },
                isOpen: () => !this.settingsDrawer.classList.contains('collapsed'),
            });
            this.settingsToggleBtn.addEventListener('click', () => {
                AccordionManager.toggle('song-settings');
            });
        }

        // Collapsible Chord Notation Editor drawer (single-open accordion)
        if (this.editorDrawer && this.editorToggleBtn) {
            AccordionManager.register('chord-editor', {
                setOpen: (open) => {
                    this.editorDrawer.classList.toggle('collapsed', !open);
                    this.editorToggleBtn.setAttribute('aria-expanded', String(open));
                },
                isOpen: () => !this.editorDrawer.classList.contains('collapsed'),
            });
            this.editorToggleBtn.addEventListener('click', () => {
                AccordionManager.toggle('chord-editor');
            });
        }

        // Collapsible AI Arrange drawer (single-open accordion)
        if (this.aiDrawer && this.aiToggleBtn) {
            AccordionManager.register('ai-arrange', {
                setOpen: (open) => {
                    this.aiDrawer.classList.toggle('collapsed', !open);
                    this.aiToggleBtn.setAttribute('aria-expanded', String(open));
                },
                isOpen: () => !this.aiDrawer.classList.contains('collapsed'),
            });
            this.aiToggleBtn.addEventListener('click', () => {
                AccordionManager.toggle('ai-arrange');
            });
        }

        this.openAiArrangeBtn?.addEventListener('click', () => {
            AccordionManager.open('ai-arrange');
            this.aiPromptInput?.focus();
        });

        // BPM - / + stepper buttons
        const stepBpm = (delta) => {
            if (!this.bpmInput) return;
            const current = parseInt(this.bpmInput.value, 10) || 105;
            const next = Math.max(20, Math.min(300, current + delta));
            this.bpmInput.value = String(next);
            this.bpmInput.dispatchEvent(new Event('change', { bubbles: true }));
            this.updateSettingsSummary();
        };
        this.bpmMinusBtn?.addEventListener('click', () => stepBpm(-1));
        this.bpmPlusBtn?.addEventListener('click', () => stepBpm(1));

        // Custom dark Style dropdown
        if (this.styleDropdownBtn && this.styleDropdownMenu) {
            const closeStyleMenu = () => {
                this.styleDropdownMenu.classList.remove('open');
                this.styleDropdownMenu.setAttribute('aria-hidden', 'true');
                this.styleDropdownBtn.setAttribute('aria-expanded', 'false');
            };

            this.styleDropdownBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const willOpen = !this.styleDropdownMenu.classList.contains('open');
                this.styleDropdownMenu.classList.toggle('open', willOpen);
                this.styleDropdownMenu.setAttribute('aria-hidden', String(!willOpen));
                this.styleDropdownBtn.setAttribute('aria-expanded', String(willOpen));
            });

            document.addEventListener('click', (e) => {
                if (!this.styleDropdownMenu.contains(e.target) && !this.styleDropdownBtn.contains(e.target)) {
                    closeStyleMenu();
                }
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') closeStyleMenu();
            });
            this._closeStyleMenu = closeStyleMenu;
        }

        // Keep expression readouts and summary pill synced on direct input
        this.humanizeInput?.addEventListener('input', () => {
            if (this.humanizeValueEl) this.humanizeValueEl.textContent = `${this.humanizeInput.value}%`;
        });
        this.strumInput?.addEventListener('input', () => {
            if (this.strumValueEl) this.strumValueEl.textContent = `${this.strumInput.value}ms`;
        });
        [this.bpmInput, this.beatsPerBarInput, this.beatUnitSelect, this.styleSelect].forEach((el) => {
            el?.addEventListener('change', () => this.updateSettingsSummary());
        });
    }

    #bindNotationChips() {
        if (!this.notationChipRow || !this.progressionInput) return;

        // Keep the textarea focused/caret in place when tapping chips (no keyboard flicker)
        this.notationChipRow.addEventListener('pointerdown', (e) => {
            if (e.target.closest('.notation-chip')) e.preventDefault();
        });
        this.notationChipRow.addEventListener('mousedown', (e) => {
            if (e.target.closest('.notation-chip')) e.preventDefault();
        });

        this.notationChipRow.addEventListener('click', (e) => {
            const chip = e.target.closest('.notation-chip');
            if (!chip) return;
            this.applyNotationInsert(chip.dataset.insert);
        });
    }

    applyNotationInsert(kind) {
        const ta = this.progressionInput;
        if (!ta) return;

        const text = ta.value;
        const selStart = ta.selectionStart ?? text.length;
        const selEnd = ta.selectionEnd ?? selStart;
        const isSeparator = (ch) => /\s|\|/.test(ch);

        let tokenStart = selStart;
        while (tokenStart > 0 && !isSeparator(text[tokenStart - 1])) tokenStart--;
        let tokenEnd = selEnd;
        while (tokenEnd < text.length && !isSeparator(text[tokenEnd])) tokenEnd++;

        const token = text.slice(tokenStart, tokenEnd);
        const hasToken = token.length > 0 && !/^(?::|x\d+|arp:\w+|flourish)$/i.test(token);

        const SUFFIX_BLOCK_RE = /((?:\.|_|>|@(?:ppp|pp|p|mp|mf|fff|ff|f|\d{1,3}))*)$/i;
        const splitSuffix = (tok) => {
            const m = tok.match(SUFFIX_BLOCK_RE);
            const block = m ? m[1] : '';
            const core = tok.slice(0, tok.length - block.length);
            return {
                core,
                gate: /_/.test(block) ? '_' : /\./.test(block) ? '.' : '',
                accent: block.includes('>') ? '>' : '',
                velocity: (block.match(/@(?:ppp|pp|p|mp|mf|fff|ff|f|\d{1,3})/i) || [''])[0],
            };
        };
        const splitPrefix = (core) => {
            const m = core.match(/^((?:~~|~v|~)?)((?:\([^)]*\))?)((?:~~|~v|~)?)(.*)$/);
            return {
                art: (m?.[1] || '') + (m?.[3] || ''),
                grace: m?.[2] || '',
                body: m?.[4] ?? core,
            };
        };

        let replacement = null;
        let replaceFrom = selStart;
        let replaceTo = selEnd;
        let cursorStart = null;
        let cursorEnd = null;

        const insertAtCursor = (snippet, selectFrom = snippet.length, selectTo = snippet.length) => {
            const before = text.slice(0, selStart);
            const needsLeadSpace = before.length > 0 && !/\s$/.test(before) ? ' ' : '';
            const finalSnippet = `${needsLeadSpace}${snippet}`;
            replacement = finalSnippet;
            replaceFrom = selStart;
            replaceTo = selEnd;
            cursorStart = selStart + needsLeadSpace.length + selectFrom;
            cursorEnd = selStart + needsLeadSpace.length + selectTo;
        };

        const rewriteToken = (builder) => {
            const suffix = splitSuffix(token);
            const prefix = splitPrefix(suffix.core);
            const result = builder({ ...suffix, ...prefix });
            replacement = result.text;
            replaceFrom = tokenStart;
            replaceTo = tokenEnd;
            cursorStart = tokenStart + (result.cursor ?? result.text.length);
            cursorEnd = tokenStart + (result.cursorEnd ?? result.cursor ?? result.text.length);
        };

        const rebuild = ({ art, grace, body, gate, accent, velocity }) => `${art}${grace}${body}${gate}${accent}${velocity}`;

        switch (kind) {
            case 'macro251': {
                if (hasToken) {
                    replaceFrom = tokenEnd;
                    replaceTo = tokenEnd;
                    replacement = ' | 2-5-1(C)';
                    cursorStart = tokenEnd + ' | 2-5-1('.length;
                    cursorEnd = cursorStart + 1;
                } else {
                    insertAtCursor('2-5-1(C)', '2-5-1('.length, '2-5-1(C'.length);
                }
                break;
            }
            case 'roll':
            case 'flourish': {
                const mark = kind === 'roll' ? '~' : '~~';
                if (hasToken) {
                    rewriteToken((p) => {
                        const out = rebuild({ ...p, art: mark });
                        return { text: out };
                    });
                } else {
                    insertAtCursor(kind === 'roll' ? '~Cmaj9' : '~~G13');
                }
                break;
            }
            case 'grace': {
                if (hasToken) {
                    rewriteToken((p) => {
                        const graceBody = p.grace ? p.grace : '()';
                        const out = rebuild({ ...p, grace: graceBody });
                        const cursor = p.art.length + 1;
                        return { text: out, cursor, cursorEnd: p.grace ? cursor + p.grace.length - 2 : cursor };
                    });
                } else {
                    insertAtCursor('(D4)E4', 1, 3);
                }
                break;
            }
            case 'accent': {
                if (hasToken) {
                    rewriteToken((p) => ({ text: rebuild({ ...p, velocity: '@f' }) }));
                } else {
                    insertAtCursor('C4@f');
                }
                break;
            }
            case 'staccato':
            case 'legato': {
                const mark = kind === 'staccato' ? '.' : '_';
                if (hasToken) {
                    rewriteToken((p) => ({ text: rebuild({ ...p, gate: mark }) }));
                } else {
                    insertAtCursor(`C4${mark}`);
                }
                break;
            }
            case 'arpUp':
            case 'cascade': {
                const word = kind === 'arpUp' ? 'arp:up' : 'arp:cascade';
                if (hasToken) {
                    replaceFrom = tokenEnd;
                    replaceTo = tokenEnd;
                    replacement = ` ${word}`;
                    cursorStart = cursorEnd = tokenEnd + replacement.length;
                } else {
                    insertAtCursor(`Cmaj9 ${word}`);
                }
                break;
            }
            case 'bar':
            default: {
                const pos = hasToken ? tokenEnd : selStart;
                replaceFrom = pos;
                replaceTo = hasToken ? tokenEnd : selEnd;
                replacement = ' | ';
                cursorStart = cursorEnd = pos + replacement.length;
                break;
            }
        }

        if (replacement === null) return;

        ta.value = text.slice(0, replaceFrom) + replacement + text.slice(replaceTo);
        try {
            ta.focus({ preventScroll: true });
        } catch {
            ta.focus();
        }
        ta.setSelectionRange(cursorStart ?? replaceFrom + replacement.length, cursorEnd ?? cursorStart ?? replaceFrom + replacement.length);
        ta.dispatchEvent(new Event('input', { bubbles: true }));
    }

    #bindAiArrangeUi() {
        const setPill = (btn, active) => {
            if (!btn) return;
            btn.classList.toggle('active', Boolean(active));
            btn.setAttribute('aria-pressed', String(Boolean(active)));
        };

        this.aiCtxRecordingBtn?.addEventListener('click', () => {
            if (!this.aiLastRecordedSummary) return;
            this.aiContextState.includeRecording = !this.aiContextState.includeRecording;
            setPill(this.aiCtxRecordingBtn, this.aiContextState.includeRecording);
        });

        this.aiCtxAudioBtn?.addEventListener('click', () => {
            this.aiContextState.includeAudio = !this.aiContextState.includeAudio;
            setPill(this.aiCtxAudioBtn, this.aiContextState.includeAudio);
            this.aiAudioBar?.classList.toggle('tab-hidden', !this.aiContextState.includeAudio);
        });

        this.aiCtxNotationBtn?.addEventListener('click', () => {
            this.aiContextState.includeNotation = !this.aiContextState.includeNotation;
            setPill(this.aiCtxNotationBtn, this.aiContextState.includeNotation);
        });

        this.aiPromptChips?.addEventListener('click', (e) => {
            const chip = e.target.closest('.ai-prompt-chip');
            if (!chip || !this.aiPromptInput) return;
            this.aiPromptInput.value = chip.dataset.prompt || chip.textContent || '';
            this.aiPromptInput.focus();
        });

        this.aiAudioClearBtn?.addEventListener('click', () => {
            this.#stopMicCapture();
            this.aiAttachedAudio = null;
            if (this.aiAudioStatus) this.aiAudioStatus.textContent = 'No clip attached';
            this.aiAudioClearBtn.classList.add('tab-hidden');
        });

        this.aiAudioFileInput?.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
                if (file.size > 10 * 1024 * 1024) {
                    throw new Error('Audio clip must be under 10 MB.');
                }
                const buffer = await file.arrayBuffer();
                const base64 = this.#arrayBufferToBase64(buffer);
                const mimeType = (file.type || 'audio/wav').split(';')[0].trim().toLowerCase();
                this.aiAttachedAudio = { base64, mimeType, label: file.name };
                this.aiContextState.includeAudio = true;
                setPill(this.aiCtxAudioBtn, true);
                this.aiAudioBar?.classList.remove('tab-hidden');
                if (this.aiAudioStatus) this.aiAudioStatus.textContent = `Clip: ${file.name}`;
                this.aiAudioClearBtn?.classList.remove('tab-hidden');
                this.showAiError('');
            } catch (err) {
                this.showAiError(err.message);
            } finally {
                e.target.value = '';
            }
        });

        this.aiMicRecordBtn?.addEventListener('click', () => {
            if (this.aiMediaRecorder && this.aiMediaRecorder.state === 'recording') {
                this.#stopMicCapture();
            } else {
                this.#startMicCapture();
            }
        });
    }

    async #startMicCapture() {
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
            this.showAiError('Microphone recording is not supported on this browser.');
            return;
        }
        try {
            this.showAiError('');
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const preferredMime = MediaRecorder.isTypeSupported('audio/webm')
                ? 'audio/webm'
                : (MediaRecorder.isTypeSupported('audio/ogg') ? 'audio/ogg' : '');
            const recorder = preferredMime
                ? new MediaRecorder(stream, { mimeType: preferredMime })
                : new MediaRecorder(stream);

            this.aiMicStream = stream;
            this.aiMediaRecorder = recorder;
            this.aiMicChunks = [];

            recorder.addEventListener('dataavailable', (event) => {
                if (event.data && event.data.size > 0) this.aiMicChunks.push(event.data);
            });

            recorder.addEventListener('stop', async () => {
                const tracks = this.aiMicStream?.getTracks() || [];
                tracks.forEach((t) => t.stop());
                this.aiMicStream = null;
                this.aiMediaRecorder = null;

                if (this.aiMicRecordBtn) {
                    this.aiMicRecordBtn.classList.remove('recording');
                    this.aiMicRecordBtn.textContent = '● Record Mic';
                }

                if (!this.aiMicChunks.length) return;
                const rawMime = (recorder.mimeType || preferredMime || 'audio/webm').split(';')[0].trim().toLowerCase();
                const blob = new Blob(this.aiMicChunks, { type: rawMime });
                this.aiMicChunks = [];
                const base64 = this.#arrayBufferToBase64(await blob.arrayBuffer());
                this.aiAttachedAudio = { base64, mimeType: rawMime, label: 'Mic Capture' };
                this.aiContextState.includeAudio = true;
                this.aiCtxAudioBtn?.classList.add('active');
                this.aiCtxAudioBtn?.setAttribute('aria-pressed', 'true');
                this.aiAudioBar?.classList.remove('tab-hidden');
                if (this.aiAudioStatus) {
                    this.aiAudioStatus.textContent = `Mic clip (${Math.max(1, Math.round(blob.size / 1024))} KB)`;
                }
                this.aiAudioClearBtn?.classList.remove('tab-hidden');
            });

            recorder.start();
            if (this.aiMicRecordBtn) {
                this.aiMicRecordBtn.classList.add('recording');
                this.aiMicRecordBtn.textContent = '■ Stop Mic';
            }
            if (this.aiAudioStatus) this.aiAudioStatus.textContent = 'Recording mic…';
        } catch (err) {
            this.showAiError(`Microphone access denied: ${err.message}`);
        }
    }

    #stopMicCapture() {
        if (this.aiMediaRecorder && this.aiMediaRecorder.state === 'recording') {
            this.aiMediaRecorder.stop();
        } else if (this.aiMicStream) {
            this.aiMicStream.getTracks().forEach((t) => t.stop());
            this.aiMicStream = null;
        }
    }

    #arrayBufferToBase64(buffer) {
        const bytes = new Uint8Array(buffer);
        const chunkSize = 0x8000;
        let binary = '';
        for (let i = 0; i < bytes.length; i += chunkSize) {
            binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
        }
        return btoa(binary);
    }

    setAiRecordingAvailable(summary) {
        this.aiLastRecordedSummary = summary || null;
        const hasTake = Boolean(summary && summary.eventCount > 0);
        if (this.aiCtxRecordingBtn) {
            this.aiCtxRecordingBtn.disabled = !hasTake;
            this.aiCtxRecordingBtn.title = hasTake
                ? `Last ${summary.mode} take (${summary.eventCount} notes, ${summary.barCount} bars)`
                : 'No MIDI recording captured yet';
            this.aiContextState.includeRecording = hasTake;
            this.aiCtxRecordingBtn.classList.toggle('active', hasTake);
            this.aiCtxRecordingBtn.setAttribute('aria-pressed', String(hasTake));
        }
        if (this.aiSummaryEl && hasTake) {
            this.aiSummaryEl.textContent = `Take ready (${summary.eventCount} notes)`;
        }
    }

    getAiRequestContext() {
        return {
            currentNotation: this.aiContextState.includeNotation ? (this.progressionInput?.value || '') : '',
            recordedMidiSummary: this.aiContextState.includeRecording ? this.aiLastRecordedSummary : null,
            audioData:
                this.aiContextState.includeAudio && this.aiAttachedAudio
                    ? { base64: this.aiAttachedAudio.base64, mimeType: this.aiAttachedAudio.mimeType }
                    : null,
            userPrompt: this.aiPromptInput?.value?.trim() || '',
        };
    }

    setAiLoading(isLoading) {
        if (!this.aiGenerateBtn) return;
        this.aiGenerateBtn.disabled = Boolean(isLoading);
        this.aiGenerateBtn.classList.toggle('loading', Boolean(isLoading));
        const labelEl = this.aiGenerateBtn.querySelector('.ai-gen-label');
        if (labelEl) {
            labelEl.textContent = isLoading ? 'Arranging' : '✨ Generate';
        }
    }

    showAiError(message) {
        if (!this.aiErrorBanner) return;
        if (!message) {
            this.aiErrorBanner.textContent = '';
            this.aiErrorBanner.classList.add('tab-hidden');
            return;
        }
        this.aiErrorBanner.textContent = message;
        this.aiErrorBanner.classList.remove('tab-hidden');
    }

    showAiPreview(result) {
        this.aiCurrentSuggestion = result || null;
        if (!this.aiPreviewCard || !result) {
            this.aiPreviewCard?.classList.add('tab-hidden');
            return;
        }
        if (this.aiPreviewSummary) this.aiPreviewSummary.textContent = result.summary || '';
        if (this.aiPreviewChanges) {
            this.aiPreviewChanges.innerHTML = '';
            (result.suggestedChanges || []).forEach((bullet) => {
                const li = document.createElement('li');
                li.textContent = bullet;
                this.aiPreviewChanges.appendChild(li);
            });
        }
        if (this.aiPreviewNotation) {
            this.aiPreviewNotation.textContent = result.updatedNotation || '';
        }

        const rec = result.recommendedSettings;
        if (rec && this.aiRecSettingsRow && this.aiPreviewRecSettings) {
            this.aiPreviewRecSettings.innerHTML = '';
            if (typeof rec.chordRollMs === 'number') {
                const b = document.createElement('span');
                b.className = 'ai-rec-pill';
                b.textContent = `Roll ${rec.chordRollMs}ms`;
                this.aiPreviewRecSettings.appendChild(b);
            }
            if (typeof rec.humanizePercent === 'number') {
                const b = document.createElement('span');
                b.className = 'ai-rec-pill';
                b.textContent = `Humanize ${rec.humanizePercent}%`;
                this.aiPreviewRecSettings.appendChild(b);
            }
            if (rec.dynamicsCurve) {
                const b = document.createElement('span');
                b.className = 'ai-rec-pill';
                b.textContent = `Dynamics: ${rec.dynamicsCurve}`;
                this.aiPreviewRecSettings.appendChild(b);
            }
            this.aiRecSettingsRow.classList.toggle('tab-hidden', this.aiPreviewRecSettings.children.length === 0);
        } else {
            this.aiRecSettingsRow?.classList.add('tab-hidden');
        }

        if (this.aiSummaryEl) this.aiSummaryEl.textContent = 'Suggestion ready';
        this.aiPreviewCard.classList.remove('tab-hidden');
    }

    setAiRevertEnabled(enabled) {
        if (this.aiRevertBtn) {
            this.aiRevertBtn.disabled = !enabled;
        }
    }

    #formatShortStyleLabel(styleKey) {
        const raw = GENRE_STYLES[styleKey]?.label || styleKey || 'Style';
        return raw.replace(/^Artist:\s*/i, '').replace(/^Latin:\s*/i, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
    }

    updateSettingsSummary() {
        if (!this.settingsSummaryEl) return;
        const num = this.beatsPerBarInput?.value || '4';
        const den = this.beatUnitSelect?.value || '4';
        const bpm = this.bpmInput?.value || '105';
        const styleKey = this.styleSelect?.value || 'cory_henry';
        const shortStyle = this.#formatShortStyleLabel(styleKey);
        this.settingsSummaryEl.textContent = `${num}/${den} • ${bpm} BPM • ${shortStyle}`;
    }

    #syncStyleDropdown(activeKey) {
        if (!this.styleDropdownMenu) return;
        const activeLabel = GENRE_STYLES[activeKey]?.label || activeKey;
        if (this.styleDropdownLabel) this.styleDropdownLabel.textContent = activeLabel;

        this.styleDropdownMenu.innerHTML = '';
        Object.entries(GENRE_STYLES).forEach(([key, cfg]) => {
            const isSelected = key === activeKey;
            const item = document.createElement('button');
            item.type = 'button';
            item.className = `custom-select-option${isSelected ? ' selected' : ''}`;
            item.setAttribute('role', 'option');
            item.setAttribute('aria-selected', String(isSelected));

            const span = document.createElement('span');
            span.textContent = cfg.label;
            item.appendChild(span);

            const check = document.createElement('span');
            check.className = 'custom-select-check';
            check.innerHTML =
                '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
            item.appendChild(check);

            item.addEventListener('click', () => {
                if (this.styleSelect) {
                    this.styleSelect.value = key;
                    this.styleSelect.dispatchEvent(new Event('change', { bubbles: true }));
                }
                this.#syncStyleDropdown(key);
                this.updateSettingsSummary();
                this._closeStyleMenu?.();
            });
            this.styleDropdownMenu.appendChild(item);
        });
    }

    #populateStyleOptions() {
        if (!this.styleSelect) return;
        this.styleSelect.innerHTML = '';
        Object.entries(GENRE_STYLES).forEach(([key, cfg]) => {
            const opt = document.createElement('option');
            opt.value = key;
            opt.textContent = cfg.label;
            this.styleSelect.appendChild(opt);
        });
        this.#syncStyleDropdown(this.styleSelect.value || 'cory_henry');
    }

    #bindResponsiveResize() {
        if (!this.pentagramContainer || typeof ResizeObserver === 'undefined') return;
        let resizeRaf = null;
        const observer = new ResizeObserver(() => {
            if (resizeRaf) cancelAnimationFrame(resizeRaf);
            resizeRaf = requestAnimationFrame(() => {
                if (this.lastRenderedChords.length) {
                    this.renderPentagram(this.lastRenderedChords, this.lastActiveIndex, false);
                }
            });
        });
        observer.observe(this.pentagramContainer);
    }

    #escapeHtml(text) {
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    syncFromModel(model) {
        this.progressionInput.value = model.progressionText;
        this.bpmInput.value = String(model.bpm);
        this.beatsPerBarInput.value = String(model.beatsPerBar);
        this.beatUnitSelect.value = String(model.beatUnit);
        this.barsPerChordSelect.value = String(model.barsPerChord);
        this.octaveSelect.value = String(model.octave);
        if (this.styleSelect) {
            this.styleSelect.value = model.style;
            this.#syncStyleDropdown(model.style);
        }
        if (this.humanizeInput) this.humanizeInput.value = String(model.humanize);
        if (this.humanizeValueEl) this.humanizeValueEl.textContent = `${model.humanize}%`;
        if (this.strumInput) this.strumInput.value = String(model.strumMs ?? 18);
        if (this.strumValueEl) this.strumValueEl.textContent = `${model.strumMs ?? 18}ms`;
        if (this.dynamicsSelect) this.dynamicsSelect.value = model.dynamicsCurve || 'natural';
        CustomSelectService.syncById('chordDynamicsSelect');
        CustomSelectService.syncById('timeSigDenominator');
        CustomSelectService.syncById('barsPerChordSelect');
        CustomSelectService.syncById('chordOctaveSelect');
        this.updateSettingsSummary();
        this.setLoopState(model.loop);
        this.setPlaybackState(model.isPlaying);
        this.renderChordCards(model.parsedChords, model.currentStepIndex);
    }

    renderChordCards(chords, activeIndex = -1) {
        this.lastRenderedChords = chords;
        this.lastActiveIndex = activeIndex;
        if (this.editorSummaryEl) {
            const firstSection = chords.find((c) => c.section)?.section;
            const barCount = `${chords.length} ${chords.length === 1 ? 'bar' : 'bars'}`;
            this.editorSummaryEl.textContent = firstSection ? `${barCount} • ${firstSection}` : barCount;
        }
        this.renderPentagram(chords, activeIndex, true);

        this.cardsContainer.innerHTML = '';
        this.cardElements = [];

        if (!chords.length) {
            this.cardsContainer.innerHTML =
                '<span class="chord-empty-hint">Type chords (Cmaj7), arpeggios (~Cmaj9), glissandos (C4~&gt;G5), record MIDI, or import .mxl/.musicxml</span>';
            return;
        }

        let lastRenderedSection = '';

        chords.forEach((chord, idx) => {
            if (chord.section && chord.section !== lastRenderedSection) {
                lastRenderedSection = chord.section;
                const badge = document.createElement('div');
                badge.className = 'sheet-section-badge';
                badge.textContent = chord.section;
                this.cardsContainer.appendChild(badge);
            }

            const card = document.createElement('div');
            card.className = 'chord-card';
            if (!chord.valid) card.classList.add('invalid');
            if (chord.isRest) card.classList.add('is-rest');
            if (idx === activeIndex) card.classList.add('playing');

            const graceLabel = chord.graceNotes?.length
                ? `(${chord.graceNotes.map((n) => ControllerStateModel.formatNoteName(n)).join(' ')}) `
                : '';
            const noteLabels = !chord.valid
                ? 'Unknown'
                : chord.isRest
                    ? 'Tacet / Rest'
                    : graceLabel + chord.notes.slice(0, 5).map((n) => ControllerStateModel.formatNoteName(n)).join(' ');

            const badgeList = [];
            if (chord.romanLabel) {
                badgeList.push(`<span class="chord-roman-badge">${this.#escapeHtml(chord.romanLabel)}</span>`);
            }
            const flourishLabels = { up: 'ARP ↑', down: 'ARP ↓', cascade: 'CASCADE', flourish: 'FLOURISH' };
            if (chord.flourish) {
                badgeList.push(`<span class="chord-art-badge flourish">${flourishLabels[chord.flourish] || 'ARP'}</span>`);
            } else if (chord.articulation === 'glissando') {
                badgeList.push('<span class="chord-art-badge">GLISS</span>');
            } else if (chord.articulation === 'arp_up') {
                badgeList.push('<span class="chord-art-badge">ROLL ▲</span>');
            } else if (chord.articulation === 'arp_down') {
                badgeList.push('<span class="chord-art-badge">ROLL ▼</span>');
            }
            if (chord.graceNotes?.length) badgeList.push('<span class="chord-art-badge">GRACE</span>');
            if (chord.gate === 'staccato') badgeList.push('<span class="chord-art-badge">STAC</span>');
            if (chord.gate === 'legato') badgeList.push('<span class="chord-art-badge">LEG</span>');
            if (chord.isAccent) badgeList.push('<span class="chord-dyn-badge">&gt;</span>');
            if (chord.velocityTag) {
                badgeList.push(`<span class="chord-dyn-badge">${this.#escapeHtml(chord.velocityTag)}</span>`);
            }
            if (chord.durationFactor !== 1) {
                badgeList.push(`<span class="chord-dur-tag">${Math.round(chord.durationFactor * 100) / 100}x</span>`);
            }

            const safeSymbol = this.#escapeHtml(chord.symbol);
            const safeNotes = this.#escapeHtml(noteLabels);

            card.innerHTML = `
                <div class="chord-card-header">
                    <span class="chord-bar-num">m.${idx + 1}</span>
                    <span class="chord-badges">${badgeList.join('')}</span>
                </div>
                <span class="chord-symbol" title="${safeSymbol}">${safeSymbol}</span>
                <span class="chord-notes" title="${safeNotes}">${safeNotes}</span>
            `;

            card.addEventListener('click', () => {
                if (typeof this.onCardSelect === 'function') {
                    this.onCardSelect(idx);
                }
            });

            this.cardElements.push(card);
            this.cardsContainer.appendChild(card);
        });
    }

    renderPentagram(chords, activeIndex = -1, autoScroll = true) {
        if (!this.pentagramContainer) return;

        const { svg, barsPerRow, systemHeight } = GrandStaffRenderer.render(chords, {
            activeIndex,
            containerWidth: this.pentagramContainer.clientWidth,
        });

        this.pentagramMeta = { barsPerRow, systemHeight };
        this.pentagramContainer.innerHTML = svg;
        this.activeMeasureEl = activeIndex >= 0
            ? this.pentagramContainer.querySelector(`.pentagram-measure[data-step="${activeIndex}"]`)
            : null;

        if (autoScroll && activeIndex >= 0) {
            this.#scrollPentagramToStep(activeIndex);
        }
    }

    #scrollPentagramToStep(activeIndex) {
        if (!this.pentagramContainer || activeIndex < 0) return;
        const { barsPerRow, systemHeight } = this.pentagramMeta;
        const activeRow = Math.floor(activeIndex / Math.max(1, barsPerRow));
        const targetTop = Math.max(
            0,
            activeRow * systemHeight - this.pentagramContainer.clientHeight / 2 + systemHeight / 2
        );
        this.pentagramContainer.scrollTo({ top: targetTop, behavior: 'smooth' });
    }

    highlightStep(activeIndex) {
        this.lastActiveIndex = activeIndex;

        if (this.activeMeasureEl) {
            this.activeMeasureEl.classList.remove('is-playing');
            this.activeMeasureEl = null;
        }
        if (this.pentagramContainer && activeIndex >= 0) {
            const nextMeasure = this.pentagramContainer.querySelector(
                `.pentagram-measure[data-step="${activeIndex}"]`
            );
            if (nextMeasure) {
                nextMeasure.classList.add('is-playing');
                this.activeMeasureEl = nextMeasure;
            }
            this.#scrollPentagramToStep(activeIndex);
        }

        let activeCardEl = null;
        this.cardElements.forEach((el, idx) => {
            const isCurrent = idx === activeIndex;
            el.classList.toggle('playing', isCurrent);
            if (isCurrent) activeCardEl = el;
        });

        if (activeCardEl && this.cardsContainer) {
            const container = this.cardsContainer;
            const isVerticalGrid = container.scrollHeight > container.clientHeight + 4;

            if (isVerticalGrid) {
                const targetTop = Math.max(
                    0,
                    activeCardEl.offsetTop - container.offsetTop - container.clientHeight / 2 + activeCardEl.offsetHeight / 2
                );
                container.scrollTo({ top: targetTop, behavior: 'smooth' });
            } else {
                const targetLeft = Math.max(
                    0,
                    activeCardEl.offsetLeft - container.offsetLeft - container.clientWidth / 2 + activeCardEl.offsetWidth / 2
                );
                container.scrollTo({ left: targetLeft, behavior: 'smooth' });
            }
        }
    }

    setPlaybackState(isPlaying) {
        this.playStopBtn.classList.toggle('playing', isPlaying);
        this.playStopBtn.textContent = isPlaying ? '■ Stop' : '▶ Play Song';
    }

    setRecordingState(isRecording) {
        if (!this.recordBtn) return;
        this.recordBtn.classList.toggle('recording', isRecording);
        this.recordBtn.textContent = isRecording ? '■ Rec ON' : '● Record';
    }

    setTapBarState(isArmed, barCount = 0) {
        if (!this.tapBarBtn) return;
        this.tapBarBtn.disabled = !isArmed;
        this.tapBarBtn.classList.toggle('armed', isArmed);
        const label = !isArmed
            ? '| Tap Bar'
            : (barCount > 0 ? `| Bar ${barCount}` : '| Tap Bar');
        if (this.tapBarTextEl) {
            this.tapBarTextEl.textContent = label;
        } else {
            this.tapBarBtn.textContent = label;
        }
        if (!isArmed) {
            this.tapBarBtn.classList.remove('flash');
        }
    }

    flashTapBar(barCount) {
        if (!this.tapBarBtn) return;
        if (this.tapBarTextEl) {
            this.tapBarTextEl.textContent = `| Bar ${barCount}`;
        } else {
            this.tapBarBtn.textContent = `| Bar ${barCount}`;
        }
        this.tapBarBtn.classList.add('flash');
        if (this.tapBarFlashTimer) clearTimeout(this.tapBarFlashTimer);
        this.tapBarFlashTimer = setTimeout(() => {
            this.tapBarBtn.classList.remove('flash');
            this.tapBarFlashTimer = null;
        }, 120);
    }

    setLoopState(isLooping) {
        this.loopToggleBtn.classList.toggle('active', isLooping);
        this.loopToggleBtn.textContent = isLooping ? 'Loop: ON' : 'Loop: OFF';
    }

    setDawSyncState(isSynced) {
        if (!this.dawSyncBtn) return;
        this.dawSyncBtn.classList.toggle('active', isSynced);
        this.dawSyncBtn.textContent = isSynced ? 'DAW Sync: ON' : 'DAW Sync: OFF';
    }
}