export function mountModalDialog(rootEl) {
    if (!rootEl) return;

    rootEl.innerHTML = `
        <div class="modal-backdrop" id="customModal" aria-hidden="true">
            <div class="modal-box" role="dialog" aria-modal="true">
                <div class="modal-header">
                    <h3 class="modal-title" id="modalTitle">Edit Control</h3>
                </div>
                <p class="modal-message" id="modalMessage"></p>

                <div class="modal-fields" id="modalFields">
                    <div class="modal-field-group">
                        <label for="modalNameInput">Control Name</label>
                        <div class="input-with-clear">
                            <input type="text" id="modalNameInput" class="modal-input" maxlength="40" autocomplete="off" enterkeyhint="done">
                            <button type="button" class="clear-input-btn" id="clearNameBtn" title="Clear name">✕</button>
                        </div>
                        <div class="preset-chips" id="presetChips"></div>
                    </div>

                    <div class="modal-field-group">
                        <div class="modal-label-row">
                            <label for="modalMidiInput">
                                <span id="modalMidiLabel">MIDI CC (0 – 127)</span>
                                <span class="note-preview-badge" id="notePreviewBadge"></span>
                            </label>
                            <button type="button" class="midi-learn-btn" id="midiLearnBtn" title="Listen for incoming MIDI CC or Note from DAW">
                                MIDI Learn
                            </button>
                        </div>
                        <div class="stepper-row">
                            <button type="button" class="step-btn" data-step="-10">-10</button>
                            <button type="button" class="step-btn" data-step="-1">-1</button>
                            <input type="number" id="modalMidiInput" class="modal-input stepper-input" min="0" max="127" inputmode="numeric" enterkeyhint="done">
                            <button type="button" class="step-btn" data-step="1">+1</button>
                            <button type="button" class="step-btn" data-step="10">+10</button>
                        </div>
                    </div>
                </div>

                <div class="modal-fields" id="modalPortsFields" style="display: none;">
                    <div class="modal-field-group">
                        <label for="modalOutPortSelect">MIDI Out Port (To DAW)</label>
                        <select id="modalOutPortSelect" class="modal-input"></select>
                    </div>
                    <div class="modal-field-group">
                        <label for="modalInPortSelect">MIDI In Port (From DAW)</label>
                        <select id="modalInPortSelect" class="modal-input"></select>
                    </div>
                    <button type="button" class="btn-modal" id="modalRefreshPortsBtn">↻ Refresh Available Ports</button>
                </div>

                <div class="modal-error" id="modalError"></div>

                <div class="modal-actions">
                    <button type="button" class="btn-modal" id="modalCancelBtn">Cancel</button>
                    <button type="button" class="btn-modal btn-primary" id="modalConfirmBtn">Save</button>
                </div>
            </div>
        </div>
    `;
}
