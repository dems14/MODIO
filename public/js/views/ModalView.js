import { ControllerStateModel } from '../models/ControllerStateModel.js';

const PRESETS_BY_TYPE = Object.freeze({
    knob: ['Cutoff', 'Resonance', 'Pan', 'Reverb', 'Delay', 'Drive', 'Attack', 'Release'],
    fader: ['Volume', 'Kick', 'Snare', 'Bass', 'Vocals', 'Synth', 'Drums', 'Master'],
    switch: ['Mute', 'Solo', 'Bypass', 'Arm', 'Play', 'Stop', 'Loop', 'FX'],
    pad: ['Kick', 'Snare', 'Clap', 'Hi-Hat', 'Crash', 'Perc', 'FX', 'Loop'],
    xy: ['Cutoff', 'Resonance', 'Dynamics', 'Expression', 'Reverb', 'Delay', 'Drive', 'Pan'],
});

export class ModalView {
    constructor() {
        this.backdrop = document.getElementById('customModal');
        this.titleEl = document.getElementById('modalTitle');
        this.messageEl = document.getElementById('modalMessage');
        this.fieldsEl = document.getElementById('modalFields');
        this.nameInput = document.getElementById('modalNameInput');
        this.clearNameBtn = document.getElementById('clearNameBtn');
        this.presetChipsEl = document.getElementById('presetChips');
        this.midiLabelEl = document.getElementById('modalMidiLabel');
        this.notePreviewBadge = document.getElementById('notePreviewBadge');
        this.midiLearnBtn = document.getElementById('midiLearnBtn');
        this.midiInput = document.getElementById('modalMidiInput');
        this.portsFieldsEl = document.getElementById('modalPortsFields');
        this.outPortSelect = document.getElementById('modalOutPortSelect');
        this.inPortSelect = document.getElementById('modalInPortSelect');
        this.refreshPortsBtn = document.getElementById('modalRefreshPortsBtn');
        this.errorEl = document.getElementById('modalError');
        this.cancelBtn = document.getElementById('modalCancelBtn');
        this.confirmBtn = document.getElementById('modalConfirmBtn');

        this.nameLabelEl = this.nameInput?.closest('.modal-field-group')?.querySelector('label') || null;
        this.midiFieldGroup = this.midiInput?.closest('.modal-field-group') || null;

        this.activeResolver = null;
        this.activeMode = null;
        this.showNotePreview = false;
        this.isMidiLearning = false;
        this.onRefreshPorts = null;

        this.#bindInternalEvents();
    }

    #bindInternalEvents() {
        document.querySelectorAll('.step-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const delta = parseInt(btn.dataset.step, 10);
                const current = parseInt(this.midiInput.value, 10) || 0;
                this.midiInput.value = Math.max(0, Math.min(127, current + delta));
                this.errorEl.classList.remove('visible');
                this.#updateNotePreview();
            });
        });

        this.midiInput?.addEventListener('input', () => this.#updateNotePreview());

        this.clearNameBtn?.addEventListener('click', () => {
            this.nameInput.value = '';
            this.nameInput.focus();
        });

        this.midiLearnBtn?.addEventListener('click', () => {
            this.#setMidiLearning(!this.isMidiLearning);
        });

        this.refreshPortsBtn?.addEventListener('click', () => {
            this.onRefreshPorts?.();
        });

        this.cancelBtn?.addEventListener('click', () => this.close(null));
        this.backdrop?.addEventListener('click', (e) => {
            if (e.target === this.backdrop) this.close(null);
        });

        this.confirmBtn?.addEventListener('click', () => this.#handleConfirm());

        document.addEventListener('keydown', (e) => {
            if (!this.backdrop?.classList.contains('open')) return;
            if (e.key === 'Escape') this.close(null);
            if (e.key === 'Enter') {
                e.preventDefault();
                this.confirmBtn.click();
            }
        });
    }

    #updateNotePreview() {
        if (!this.showNotePreview) {
            this.notePreviewBadge.textContent = '';
            return;
        }
        const val = parseInt(this.midiInput.value, 10);
        this.notePreviewBadge.textContent =
            !Number.isNaN(val) && val >= 0 && val <= 127
                ? `(${ControllerStateModel.formatNoteName(val)})`
                : '';
    }

    #setMidiLearning(isLearning) {
        this.isMidiLearning = Boolean(isLearning);
        if (!this.midiLearnBtn) return;
        this.midiLearnBtn.classList.toggle('learning', this.isMidiLearning);
        this.midiLearnBtn.textContent = this.isMidiLearning ? 'Listening...' : 'MIDI Learn';
    }

    feedMidiLearn(msg) {
        if (!this.isMidiLearning || this.activeMode !== 'edit') return false;
        if (this.showNotePreview) {
            if (msg.type === 'noteon' && (msg.velocity ?? 127) > 0 && typeof msg.note === 'number') {
                this.midiInput.value = String(msg.note);
                this.#updateNotePreview();
                this.#setMidiLearning(false);
                this.errorEl.classList.remove('visible');
                return true;
            }
        } else if (msg.type === 'cc' && typeof msg.cc === 'number') {
            this.midiInput.value = String(msg.cc);
            this.#setMidiLearning(false);
            this.errorEl.classList.remove('visible');
            return true;
        }
        return false;
    }

    #handleConfirm() {
        if (this.activeMode === 'edit') {
            const parsedMidi = parseInt(this.midiInput.value.trim(), 10);
            if (Number.isNaN(parsedMidi) || parsedMidi < 0 || parsedMidi > 127) {
                this.errorEl.textContent = 'MIDI number must be between 0 and 127.';
                this.errorEl.classList.add('visible');
                return;
            }
            const cleanName = this.nameInput.value.trim();
            if (!cleanName) {
                this.errorEl.textContent = 'Control name cannot be empty.';
                this.errorEl.classList.add('visible');
                return;
            }
            this.close({ name: cleanName, midi: parsedMidi });
        } else if (this.activeMode === 'prompt') {
            const cleanValue = this.nameInput.value.trim();
            if (!cleanValue) {
                this.errorEl.textContent = 'Title cannot be empty.';
                this.errorEl.classList.add('visible');
                return;
            }
            this.close(cleanValue);
        } else if (this.activeMode === 'ports') {
            this.close({
                outPort: this.outPortSelect?.value || '',
                inPort: this.inPortSelect?.value || '',
            });
        } else {
            this.close(true);
        }
    }

    openEdit({ title, currentName, currentMidi, controlType = 'fader' }) {
        return new Promise((resolve) => {
            this.activeResolver = resolve;
            this.activeMode = 'edit';
            this.showNotePreview = controlType === 'pad';
            this.#setMidiLearning(false);

            this.titleEl.textContent = title;
            this.messageEl.style.display = 'none';
            this.fieldsEl.style.display = 'flex';
            if (this.portsFieldsEl) this.portsFieldsEl.style.display = 'none';
            this.errorEl.classList.remove('visible');

            if (this.nameLabelEl) this.nameLabelEl.textContent = 'Control Name';
            this.nameInput.value = currentName;
            this.nameInput.placeholder = '';
            this.presetChipsEl.style.display = 'flex';
            if (this.midiFieldGroup) this.midiFieldGroup.style.display = 'flex';

            this.midiLabelEl.textContent = this.showNotePreview ? 'MIDI Note (0 – 127)' : 'MIDI CC (0 – 127)';
            this.midiInput.value = currentMidi;
            this.#updateNotePreview();

            this.presetChipsEl.innerHTML = '';
            (PRESETS_BY_TYPE[controlType] || []).forEach((preset) => {
                const chip = document.createElement('button');
                chip.type = 'button';
                chip.className = 'chip-btn';
                chip.textContent = preset;
                chip.addEventListener('click', () => {
                    this.nameInput.value = preset;
                    this.errorEl.classList.remove('visible');
                });
                this.presetChipsEl.appendChild(chip);
            });

            this.cancelBtn.style.display = 'inline-block';
            this.confirmBtn.textContent = 'Save';
            this.confirmBtn.className = 'btn-modal btn-primary';

            this.backdrop.scrollTop = 0;
            this.backdrop.classList.add('open');
            this.backdrop.setAttribute('aria-hidden', 'false');
        });
    }

    openMidiPorts({ outputs = [], inputs = [], activeOut = '', activeIn = '', onRefresh = null } = {}) {
        return new Promise((resolve) => {
            this.activeResolver = resolve;
            this.activeMode = 'ports';
            this.showNotePreview = false;
            this.onRefreshPorts = onRefresh;
            this.#setMidiLearning(false);

            this.titleEl.textContent = 'MIDI Ports';
            this.messageEl.textContent = 'Select virtual or hardware MIDI ports bridged to your DAW.';
            this.messageEl.style.display = 'block';
            this.fieldsEl.style.display = 'none';
            if (this.portsFieldsEl) this.portsFieldsEl.style.display = 'flex';
            this.errorEl.classList.remove('visible');

            this.updateMidiPortOptions({ outputs, inputs, activeOut, activeIn });

            this.cancelBtn.style.display = 'inline-block';
            this.confirmBtn.textContent = 'Apply Ports';
            this.confirmBtn.className = 'btn-modal btn-primary';

            this.backdrop.scrollTop = 0;
            this.backdrop.classList.add('open');
            this.backdrop.setAttribute('aria-hidden', 'false');
        });
    }

    updateMidiPortOptions({ outputs = [], inputs = [], activeOut = '', activeIn = '' } = {}) {
        const fillSelect = (selectEl, items, current) => {
            if (!selectEl) return;
            selectEl.innerHTML = '';
            const list = items.length ? items : [current || '(No MIDI ports detected)'];
            list.forEach((portName) => {
                const opt = document.createElement('option');
                opt.value = items.length ? portName : '';
                opt.textContent = portName;
                selectEl.appendChild(opt);
            });
            if (current && items.includes(current)) {
                selectEl.value = current;
            }
        };
        fillSelect(this.outPortSelect, outputs, activeOut);
        fillSelect(this.inPortSelect, inputs, activeIn);
    }

    openConfirm({ title, message, confirmText = 'Confirm', isDanger = false }) {
        return new Promise((resolve) => {
            this.activeResolver = resolve;
            this.activeMode = 'confirm';
            this.showNotePreview = false;
            this.#setMidiLearning(false);

            this.titleEl.textContent = title;
            this.messageEl.textContent = message;
            this.messageEl.style.display = 'block';
            this.fieldsEl.style.display = 'none';
            if (this.portsFieldsEl) this.portsFieldsEl.style.display = 'none';
            this.errorEl.classList.remove('visible');

            this.cancelBtn.style.display = 'inline-block';
            this.confirmBtn.textContent = confirmText;
            this.confirmBtn.className = isDanger ? 'btn-modal btn-danger' : 'btn-modal btn-primary';

            this.backdrop.scrollTop = 0;
            this.backdrop.classList.add('open');
            this.backdrop.setAttribute('aria-hidden', 'false');
        });
    }

    openPrompt({
        title = 'Enter Title',
        message = '',
        label = 'Title',
        defaultValue = '',
        placeholder = '',
        confirmText = 'Save',
    }) {
        return new Promise((resolve) => {
            this.activeResolver = resolve;
            this.activeMode = 'prompt';
            this.showNotePreview = false;
            this.#setMidiLearning(false);

            this.titleEl.textContent = title;
            this.messageEl.textContent = message;
            this.messageEl.style.display = message ? 'block' : 'none';
            this.fieldsEl.style.display = 'flex';
            if (this.portsFieldsEl) this.portsFieldsEl.style.display = 'none';
            this.errorEl.classList.remove('visible');

            if (this.nameLabelEl) this.nameLabelEl.textContent = label;
            this.nameInput.value = defaultValue;
            this.nameInput.placeholder = placeholder;
            this.presetChipsEl.style.display = 'none';
            if (this.midiFieldGroup) this.midiFieldGroup.style.display = 'none';

            this.cancelBtn.style.display = 'inline-block';
            this.confirmBtn.textContent = confirmText;
            this.confirmBtn.className = 'btn-modal btn-primary';

            this.backdrop.scrollTop = 0;
            this.backdrop.classList.add('open');
            this.backdrop.setAttribute('aria-hidden', 'false');
            setTimeout(() => {
                this.nameInput.focus();
                this.nameInput.select();
            }, 50);
        });
    }

    close(result = null) {
        this.#setMidiLearning(false);
        this.onRefreshPorts = null;
        if (this.portsFieldsEl) this.portsFieldsEl.style.display = 'none';
        if (document.activeElement) document.activeElement.blur();
        this.backdrop.classList.remove('open');
        this.backdrop.setAttribute('aria-hidden', 'true');
        if (this.activeResolver) {
            const resolve = this.activeResolver;
            this.activeResolver = null;
            resolve(result);
        }
    }
}