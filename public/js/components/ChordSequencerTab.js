import { ICONS } from '../ui/icons.js';
import { renderAccordionCard } from '../ui/AccordionCard.js';
import { renderOverflowMenu } from '../ui/OverflowMenu.js';

export function renderChordSequencerTab() {
    const sheetMenuItems = `
        <label for="sheetFileInput" class="overflow-item" role="menuitem" title="Import Compressed MusicXML (.mxl), MusicXML (.musicxml / .xml), or Chord/Staff Sheet (.txt)">
            <span>📄 Import Sheet (.mxl / .xml / .txt)</span>
            <input type="file" id="sheetFileInput" accept=".mxl,.xml,.musicxml,.txt,.abc,.chordpro" hidden>
        </label>
        <button type="button" id="sheetExportBtn" class="overflow-item" role="menuitem" title="Export current sheet or recorded take as MusicXML (.musicxml)">
            <span>💾 Export MusicXML (.musicxml)</span>
        </button>
        <button type="button" id="midiExportBtn" class="overflow-item" role="menuitem" title="Export humanized performance as Standard MIDI File (.mid)">
            <span>🎹 Export Standard MIDI (.mid)</span>
        </button>
    `;

    const songSettingsContent = `
        <div class="chord-settings-grid-3">
            <div class="chord-setting-card">
                <label for="timeSigNumerator" class="chord-setting-label">Time Sig</label>
                <div class="time-sig-pill">
                    <input type="number" id="timeSigNumerator" class="time-sig-num-input" min="1" max="16" value="4" aria-label="Beats Per Bar">
                    <span class="time-sig-slash">/</span>
                    <select id="timeSigDenominator" aria-label="Time Signature Denominator">
                        <option value="2">2</option>
                        <option value="4" selected>4</option>
                        <option value="8">8</option>
                        <option value="16">16</option>
                    </select>
                </div>
            </div>

            <div class="chord-setting-card">
                <label for="barsPerChordSelect" class="chord-setting-label">Default Bar</label>
                <select id="barsPerChordSelect" aria-label="Default Bar Duration">
                    <option value="0.5">1/2 Bar</option>
                    <option value="1" selected>1 Bar</option>
                    <option value="2">2 Bars</option>
                    <option value="4">4 Bars</option>
                </select>
            </div>

            <div class="chord-setting-card">
                <label for="chordOctaveSelect" class="chord-setting-label">Octave</label>
                <select id="chordOctaveSelect" aria-label="Chord Octave">
                    <option value="2">Oct 2</option>
                    <option value="3">Oct 3</option>
                    <option value="4" selected>Oct 4</option>
                    <option value="5">Oct 5</option>
                </select>
            </div>
        </div>

        <div class="chord-setting-card style-setting-card">
            <div class="style-card-header">
                <span class="chord-setting-label">Playstyle</span>
            </div>
            <div class="custom-select-wrap style-dropdown-wrap">
                <select id="chordStyleSelect" class="sr-only-select" aria-label="Chord Playstyle"></select>
                <button type="button" id="styleDropdownBtn" class="custom-select-trigger style-select-trigger" aria-haspopup="listbox" aria-expanded="false">
                    <span class="custom-select-label" id="styleDropdownLabel">Artist: Cory Henry (Gospel Soul / Organ)</span>
                    ${ICONS.chevronDown(15)}
                </button>
                <div class="custom-select-menu style-dropdown-menu" id="styleDropdownMenu" role="listbox" aria-hidden="true"></div>
            </div>
        </div>

        <div class="chord-setting-card expression-card">
            <div class="expression-slider-grid">
                <div class="expression-slider">
                    <div class="expression-slider-head">
                        <label for="chordHumanizeInput" class="chord-setting-label">Humanize</label>
                        <span class="val-mini" id="chordHumanizeValue">70%</span>
                    </div>
                    <input type="range" id="chordHumanizeInput" class="chord-feel-range" min="0" max="100" value="70" aria-label="Humanize timing and velocity">
                </div>
                <div class="expression-slider">
                    <div class="expression-slider-head">
                        <label for="chordStrumInput" class="chord-setting-label">Chord Roll</label>
                        <span class="val-mini" id="chordStrumValue">18ms</span>
                    </div>
                    <input type="range" id="chordStrumInput" class="chord-feel-range" min="0" max="60" step="1" value="18" aria-label="Chord roll / strum time per note">
                </div>
            </div>
            <div class="expression-dynamics-row">
                <label for="chordDynamicsSelect" class="chord-setting-label">Dynamics</label>
                <select id="chordDynamicsSelect" aria-label="Dynamics Curve">
                    <option value="natural" selected>Natural Swell</option>
                    <option value="backbeat">Backbeat Accent (2 &amp; 4)</option>
                    <option value="melody">Top-Note Melody Boost</option>
                    <option value="flat">Flat</option>
                </select>
            </div>
        </div>

        <div class="chord-toggles-grid-2">
            <button type="button" id="chordLoopBtn" class="chord-setting-toggle active">Loop: ON</button>
            <button type="button" id="dawSyncBtn" class="chord-setting-toggle" title="Sync BPM and Play/Stop to incoming DAW MIDI Clock">DAW Sync: OFF</button>
        </div>
    `;

    const notationChips = [
        { kind: 'macro251', label: '+ 2-5-1' },
        { kind: 'roll', label: '~ Roll' },
        { kind: 'flourish', label: '~~ Flourish' },
        { kind: 'grace', label: '( ) Grace' },
        { kind: 'accent', label: '@f Accent' },
        { kind: 'staccato', label: '. Staccato' },
        { kind: 'legato', label: '_ Legato' },
        { kind: 'arpUp', label: 'arp:up' },
        { kind: 'cascade', label: 'arp:cascade' },
        { kind: 'bar', label: '| Bar' },
    ]
        .map((c) => `<button type="button" class="notation-chip" data-insert="${c.kind}">${c.label}</button>`)
        .join('');

    const notationEditorContent = `
        <div class="notation-header-bar">
            <div class="notation-chip-row" id="notationChipRow" role="toolbar" aria-label="Quick insert notation">
                ${notationChips}
            </div>
            <button type="button" id="openAiArrangeBtn" class="ai-open-shortcut-btn" title="Open Gemini Helium AI Arranger">✨ AI Arrange</button>
        </div>
        <textarea
            id="chordProgressionInput"
            class="chord-sheet-textarea"
            rows="3"
            placeholder="[Intro]&#10;| ~[C3G3B3E4]@mp | (F#4)G4 B4. D5_ | ~~G13@f |&#10;&#10;[Verse]&#10;|: 2-5-1(C) | Am9 arp:cascade :| x2"
            spellcheck="false"
        ></textarea>
        <p class="notation-hint">Notes C4 • Chords Cmaj9 • Grace (F#4)G4 • Velocity @p–@ff / @0–127 • Accent &gt; • Staccato . • Legato _ • Roll ~ • Flourish ~~ • 2-5-1(Bb) / 2-5-1(Am)</p>
    `;

    const aiPromptChips = [
        { label: '+ Gospel 2-5-1', prompt: 'Add a soulful gospel 2-5-1 turnaround with rich extended voicings and soft inner movement.' },
        { label: 'Humanize Velocity & Roll', prompt: 'Add organic @pp/@mp/@mf/@f dynamics, > accents, and ~ gentle chord rolls so this feels performed by a human pianist.' },
        { label: 'Add Arpeggio Flourish', prompt: 'Add an expressive ~~ arpeggio flourish or arp:cascade run leading into the main cadence.' },
        { label: 'Rich 9th/13th Voicings', prompt: 'Reharmonize with lush 9th, 11th, and 13th jazz/neo-soul voicings and smooth voice leading.' },
    ]
        .map((c) => `<button type="button" class="ai-prompt-chip" data-prompt="${c.prompt}">${c.label}</button>`)
        .join('');

    const aiArrangeContent = `
        <div class="ai-context-row" role="group" aria-label="AI context sources">
            <button type="button" id="aiCtxRecordingBtn" class="ai-source-pill" aria-pressed="false" disabled title="No MIDI recording captured yet">
                <span class="toggle-led" aria-hidden="true"></span>
                <span>Last Recording</span>
            </button>
            <button type="button" id="aiCtxAudioBtn" class="ai-source-pill" aria-pressed="false" title="Include a mic recording or uploaded audio clip">
                <span class="toggle-led" aria-hidden="true"></span>
                <span>Mic / Audio</span>
            </button>
            <button type="button" id="aiCtxNotationBtn" class="ai-source-pill active" aria-pressed="true" title="Include the current Chord Notation editor text">
                <span class="toggle-led" aria-hidden="true"></span>
                <span>Current Notation</span>
            </button>
        </div>

        <div class="ai-audio-bar tab-hidden" id="aiAudioBar">
            <button type="button" id="aiMicRecordBtn" class="ai-mic-btn" title="Record a short audio idea from your microphone">
                ● Record Mic
            </button>
            <label for="aiAudioFileInput" class="ai-upload-btn" title="Upload an audio clip (.webm, .wav, .mp3, .ogg, .m4a)">
                Upload Audio
                <input type="file" id="aiAudioFileInput" accept="audio/webm,audio/wav,audio/mp3,audio/mpeg,audio/ogg,audio/mp4,audio/m4a,.webm,.wav,.mp3,.ogg,.m4a" hidden>
            </label>
            <span class="ai-audio-status" id="aiAudioStatus">No clip attached</span>
            <button type="button" id="aiAudioClearBtn" class="ai-audio-clear-btn tab-hidden" aria-label="Remove attached audio clip" title="Remove clip">✕</button>
        </div>

        <div class="ai-prompt-chips" id="aiPromptChips" role="toolbar" aria-label="Quick AI prompts">
            ${aiPromptChips}
        </div>

        <div class="ai-prompt-row">
            <input
                type="text"
                id="aiPromptInput"
                class="ai-prompt-input"
                placeholder="e.g., Add a soulful 2-5-1 turnaround with a flourish..."
                autocomplete="off"
                enterkeyhint="send"
            >
            <button type="button" id="aiGenerateBtn" class="ai-generate-btn">
                <span class="ai-gen-label">✨ Generate</span>
            </button>
        </div>

        <div class="ai-error-banner tab-hidden" id="aiErrorBanner" role="alert"></div>

        <div class="ai-preview-card tab-hidden" id="aiPreviewCard">
            <div class="ai-preview-header">
                <span class="chord-setting-label">AI Suggestion</span>
                <span class="ai-preview-badge">Preview</span>
            </div>
            <p class="ai-preview-summary" id="aiPreviewSummary"></p>
            <ul class="ai-preview-changes" id="aiPreviewChanges"></ul>
            <div class="ai-rec-settings-row tab-hidden" id="aiRecSettingsRow">
                <div class="ai-rec-badges" id="aiPreviewRecSettings"></div>
                <label class="ai-apply-settings-label">
                    <input type="checkbox" id="aiApplySettingsCheck" checked>
                    <span>Apply settings</span>
                </label>
            </div>
            <pre class="ai-preview-notation" id="aiPreviewNotation"></pre>
            <div class="ai-preview-actions">
                <button type="button" id="aiApplyBtn" class="ai-apply-btn">Apply to Staff</button>
                <button type="button" id="aiRevertBtn" class="ai-revert-btn" disabled>Revert</button>
            </div>
        </div>
    `;

    return `
        <section class="chord-sequencer-panel" id="chordPanel" aria-label="Music Lab">
            <div class="chord-header-stack">
                <div class="chord-transport-group">
                    <div class="chord-row-2col">
                        <button type="button" id="chordPlayBtn" class="chord-play-btn">▶ Play Song</button>
                        <button type="button" id="chordRecordBtn" class="chord-record-btn" title="Record incoming MIDI notes">● Record</button>
                    </div>
                    <div class="chord-row-2col">
                        <div class="chord-field-pill">
                            <label for="chordRecModeSelect" class="chord-field-label">Rec</label>
                            <select id="chordRecModeSelect" class="chord-pill-select" aria-label="Recording Mode">
                                <option value="freetime" selected>Free-Time</option>
                                <option value="realtime">Metronome</option>
                                <option value="step">Step</option>
                            </select>
                        </div>
                        <button
                            type="button"
                            id="tapBarBtn"
                            class="tap-bar-btn"
                            title="Tap on Beat 1 of each new measure while recording (or press Spacebar)"
                            disabled
                        >
                            <span class="tap-bar-text">| Tap Bar</span><span class="tap-bar-kbd"> (Space)</span>
                        </button>
                    </div>
                </div>

                <div class="chord-row-2col chord-utility-row">
                    ${renderOverflowMenu({
                        wrapClass: 'sheet-menu-wrap',
                        btnId: 'sheetMenuBtn',
                        btnClass: 'hw-btn sheet-menu-btn',
                        btnTitle: 'Import or Export Sheet / MIDI',
                        btnAriaLabel: 'Sheet and MIDI menu',
                        btnContent: `<span>Sheet / MIDI</span>${ICONS.chevronDown(14)}`,
                        menuId: 'sheetMenuPopover',
                        menuClass: 'overflow-menu sheet-menu-popover',
                        itemsHtml: sheetMenuItems,
                    })}

                    <div class="bpm-stepper-pill">
                        <label for="chordBpmInput" class="chord-field-label">BPM</label>
                        <button type="button" id="bpmMinusBtn" class="bpm-step-btn" aria-label="Decrease BPM">−</button>
                        <input type="number" id="chordBpmInput" class="chord-num-input bpm-inline-input" min="20" max="300" value="105" aria-label="Tempo BPM">
                        <button type="button" id="bpmPlusBtn" class="bpm-step-btn" aria-label="Increase BPM">+</button>
                    </div>
                </div>

                ${renderAccordionCard({
                    drawerId: 'chordSettingsDrawer',
                    toggleId: 'chordSettingsToggle',
                    title: 'Song &amp; Style Settings',
                    summaryId: 'chordSettingsSummary',
                    summaryText: '4/4 • 105 BPM • Cory Henry',
                    bodyId: 'chordSettingsBody',
                    content: songSettingsContent,
                })}

                ${renderAccordionCard({
                    drawerId: 'chordEditorDrawer',
                    toggleId: 'chordEditorToggle',
                    title: 'Chord Notation Editor',
                    summaryId: 'chordEditorSummary',
                    summaryText: '12 bars',
                    content: notationEditorContent,
                })}

                ${renderAccordionCard({
                    drawerId: 'aiArrangeDrawer',
                    toggleId: 'aiArrangeToggle',
                    title: '✨ AI Arrange',
                    summaryId: 'aiArrangeSummary',
                    summaryText: 'Gemini Helium',
                    bodyId: 'aiArrangeBody',
                    content: aiArrangeContent,
                })}
            </div>

            <div class="pentagram-strip" id="pentagramContainer" aria-label="Grand Staff Pentagram Notation"></div>
            <div class="chord-cards-strip" id="chordCardsContainer"></div>
        </section>
    `;
}
