import { ICONS } from '../ui/icons.js';
import { renderOverflowMenu } from '../ui/OverflowMenu.js';

export function mountAppHeader(rootEl) {
    if (!rootEl) return;

    const bankMenuItems = `
        <button type="button" id="exportBanksBtn" class="overflow-item" role="menuitem">
            ${ICONS.download(16)}
            <span>Export Banks (.json)</span>
        </button>
        <label for="importBanksInput" class="overflow-item" role="menuitem">
            ${ICONS.upload(16)}
            <span>Import Banks (.json)</span>
            <input type="file" id="importBanksInput" accept=".json" hidden>
        </label>
        <div class="overflow-divider"></div>
        <button type="button" id="deleteBankBtn" class="overflow-item danger" role="menuitem">
            ${ICONS.trash(16)}
            <span>Delete Current Bank</span>
        </button>
        <button type="button" id="resetMapBtn" class="overflow-item danger" role="menuitem">
            ${ICONS.reset(16)}
            <span>Reset Mapping to Defaults</span>
        </button>
    `;

    rootEl.innerHTML = `
        <header class="app-header">
            <div class="header-row header-row-brand">
                <div class="header-brand-left">
                    <button
                        type="button"
                        id="fullscreenBtn"
                        class="brand-lockup brand-fullscreen-btn"
                        title="Tap logo to toggle Fullscreen"
                        aria-label="MODIO — Toggle Fullscreen"
                        aria-pressed="false"
                    >
                        ${ICONS.brandEmblem}
                        <div class="brand-text">
                            <span class="brand-wordmark">MOD<span class="brand-io">IO</span></span>
                            <span class="brand-subtitle">Music Over Digital I/O</span>
                        </div>
                        <span class="brand-fs-cue" aria-hidden="true">
                            ${ICONS.expand(13, 'fs-icon-expand')}
                            ${ICONS.compress(13, 'fs-icon-compress')}
                        </span>
                    </button>
                </div>

                <div class="header-brand-right">
                    <button type="button" class="status status-pill" id="statusPill" title="MIDI Connection Status" aria-label="MIDI Connection Status">
                        <span id="statusDot" class="status-dot" aria-hidden="true"></span>
                        <span id="statusText" class="status-label">Disconnected</span>
                    </button>
                    <button type="button" id="panicBtn" class="panic-btn" title="MIDI Panic: All Notes Off, Sustain Off, Center Pitch" aria-label="MIDI Panic">
                        ${ICONS.alertCircle(17)}
                        <span class="panic-label">PANIC</span>
                    </button>
                </div>
            </div>

            <div class="global-setup-drawer collapsed" id="globalSetupDrawer">
                <button type="button" class="global-setup-toggle" id="globalSetupToggle" aria-expanded="false">
                    <div class="global-setup-toggle-left">
                        <span class="chord-settings-title">Setup</span>
                        <span class="chord-settings-summary" id="globalSetupSummary">Default • Ch 1</span>
                        <span class="setup-live-badge tab-hidden" id="globalSynthBadge">Synth</span>
                        <span class="setup-live-badge tab-hidden" id="globalSustainBadge">Sustain</span>
                    </div>
                    ${ICONS.chevronDown(16, 'chord-settings-chevron')}
                </button>

                <div class="header-rack">
                    <div class="header-row header-row-banks">
                        <div class="custom-select-wrap bank-dropdown-wrap" id="bankDropdownWrap">
                            <select id="bankSelect" class="sr-only-select" title="Active Controller Preset Bank" aria-label="Controller Preset Bank"></select>
                            <button
                                type="button"
                                id="bankDropdownBtn"
                                class="custom-select-trigger bank-select"
                                aria-haspopup="listbox"
                                aria-expanded="false"
                                aria-label="Controller Preset Bank"
                            >
                                <span class="custom-select-label" id="bankDropdownLabel">Default</span>
                                ${ICONS.chevronDown(15)}
                            </button>
                            <div class="custom-select-menu" id="bankDropdownMenu" role="listbox" aria-hidden="true"></div>
                        </div>

                        <button type="button" id="saveBankBtn" class="hw-btn bank-add-btn" title="Save current mapping as a new bank">
                            ${ICONS.plus(15)}
                            <span>Bank</span>
                        </button>

                        ${renderOverflowMenu({
                            btnId: 'bankMoreBtn',
                            btnTitle: 'Bank Actions (Import, Export, Delete, Reset)',
                            btnAriaLabel: 'More bank actions',
                            btnContent: ICONS.moreDots(18),
                            menuId: 'bankMoreMenu',
                            itemsHtml: bankMenuItems,
                        })}
                    </div>

                    <div class="rack-divider" aria-hidden="true"></div>

                    <div class="header-row header-row-routing collapsed" id="routingAccordionDrawer">
                        <button type="button" class="routing-accordion-toggle" id="routingAccordionToggle" aria-expanded="false">
                            <div class="chord-settings-toggle-left">
                                <span class="chord-settings-title">MIDI / Routing</span>
                                <span class="chord-settings-summary" id="routingAccordionSummary">Ports • Ch 1</span>
                            </div>
                            ${ICONS.chevronDown(16, 'chord-settings-chevron')}
                        </button>
                        <div class="midi-route-group" id="routingAccordionBody">
                            <button type="button" id="midiPortsBtn" class="hw-btn ports-btn" title="Select MIDI Out / In Ports">
                                ${ICONS.midiPort(15)}
                                <span>MIDI Ports</span>
                            </button>
                            <div class="custom-select-wrap channel-dropdown-wrap" id="channelDropdownWrap" title="Active MIDI Channel">
                                <select id="midiChannel" class="sr-only-select" aria-label="MIDI Channel"></select>
                                <button
                                    type="button"
                                    id="channelDropdownBtn"
                                    class="channel-pill custom-select-trigger"
                                    aria-haspopup="listbox"
                                    aria-expanded="false"
                                    aria-label="MIDI Channel"
                                >
                                    <span class="channel-label">Ch</span>
                                    <span class="channel-value" id="channelDropdownLabel">1</span>
                                    ${ICONS.chevronDown(13)}
                                </button>
                                <div class="custom-select-menu channel-menu" id="channelDropdownMenu" role="listbox" aria-hidden="true"></div>
                            </div>
                        </div>
                    </div>

                    <div class="rack-divider" aria-hidden="true"></div>

                    <div class="header-row header-row-perf">
                        <div class="perf-toggles-group">
                            <button type="button" id="previewSynthBtn" class="toggle-pill" aria-pressed="false" title="Built-in WebAudio electric piano preview (no DAW required)">
                                <span class="toggle-led" aria-hidden="true"></span>
                                <span class="toggle-label">Synth</span>
                            </button>
                            <button type="button" id="sustainBtn" class="toggle-pill" aria-pressed="false" title="Toggle MIDI Sustain Pedal (CC 64)">
                                <span class="toggle-led" aria-hidden="true"></span>
                                <span class="toggle-label">Sustain</span>
                            </button>
                        </div>

                        <button type="button" id="editModeBtn" class="hw-btn edit-toggle-btn" aria-pressed="false" title="Edit knob, fader, switch, and pad mappings">
                            ${ICONS.edit(15)}
                            <span class="edit-btn-label">Edit</span>
                        </button>
                    </div>
                </div>
            </div>
        </header>
    `;
}
