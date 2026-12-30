import { ControllerStateModel } from '../models/ControllerStateModel.js';
import { PitchModWheelsComponent } from './PitchModWheelsComponent.js';
import { AccordionManager } from '../services/AccordionManager.js';

const MPC_PAD_ORDER = Object.freeze([12, 13, 14, 15, 8, 9, 10, 11, 4, 5, 6, 7, 0, 1, 2, 3]);

export class ControlSurfaceView {
    constructor() {
        this.statusPill = document.getElementById('statusPill');
        this.statusDot = document.getElementById('statusDot');
        this.statusText = document.getElementById('statusText');
        this.bankSelect = document.getElementById('bankSelect');
        this.bankDropdownBtn = document.getElementById('bankDropdownBtn');
        this.bankDropdownLabel = document.getElementById('bankDropdownLabel');
        this.bankDropdownMenu = document.getElementById('bankDropdownMenu');
        this.saveBankBtn = document.getElementById('saveBankBtn');
        this.bankMoreBtn = document.getElementById('bankMoreBtn');
        this.bankMoreMenu = document.getElementById('bankMoreMenu');
        this.deleteBankBtn = document.getElementById('deleteBankBtn');
        this.exportBanksBtn = document.getElementById('exportBanksBtn');
        this.importBanksInput = document.getElementById('importBanksInput');
        this.midiPortsBtn = document.getElementById('midiPortsBtn');
        this.previewSynthBtn = document.getElementById('previewSynthBtn');
        this.panicBtn = document.getElementById('panicBtn');
        this.sustainBtn = document.getElementById('sustainBtn');
        this.editModeBtn = document.getElementById('editModeBtn');
        this.editBtnLabel = this.editModeBtn?.querySelector('.edit-btn-label') || null;
        this.resetMapBtn = document.getElementById('resetMapBtn');
        this.channelSelect = document.getElementById('midiChannel');
        this.channelDropdownBtn = document.getElementById('channelDropdownBtn');
        this.channelDropdownLabel = document.getElementById('channelDropdownLabel');
        this.channelDropdownMenu = document.getElementById('channelDropdownMenu');
        this.routingDrawer = document.getElementById('routingAccordionDrawer');
        this.routingToggleBtn = document.getElementById('routingAccordionToggle');
        this.routingSummaryEl = document.getElementById('routingAccordionSummary');
        this.globalSetupDrawer = document.getElementById('globalSetupDrawer');
        this.globalSetupToggleBtn = document.getElementById('globalSetupToggle');
        this.globalSetupSummaryEl = document.getElementById('globalSetupSummary');
        this.globalSynthBadge = document.getElementById('globalSynthBadge');
        this.globalSustainBadge = document.getElementById('globalSustainBadge');
        this.activeBankLabel = 'Default';
        this.activeChannelDisplay = '1';
        this.fullscreenBtn = document.getElementById('fullscreenBtn');
        this.fullscreenToast = document.getElementById('fullscreenToast');
        this.toastIconEl = document.getElementById('toastIcon');
        this.toastMessageEl = document.getElementById('toastMessage');
        this.fsToastTimer = null;
        this.isMidiConnected = false;
        this.lastStatusLabel = 'Disconnected';

        this.tabButtons = Array.from(document.querySelectorAll('.tab-btn'));
        this.chordPanel = document.getElementById('chordPanel');
        this.mainWorkspace = document.getElementById('mainWorkspace');
        this.controlsSection = document.getElementById('controlsSection');
        this.padsSection = document.getElementById('padsSection');
        this.mcuPanel = document.getElementById('mcuPanel');

        this.knobsContainer = document.getElementById('knobsContainer');
        this.fadersContainer = document.getElementById('fadersContainer');
        this.switchesContainer = document.getElementById('switchesContainer');
        this.padsContainer = document.getElementById('padsContainer');
        this.padVelModeBtn = document.getElementById('padVelModeBtn');
        this.noteRepeatSelect = document.getElementById('noteRepeatSelect');

        this.workspaceScrollShell = document.getElementById('workspaceScrollShell');
        this.pitchModInstances = [
            new PitchModWheelsComponent(document.getElementById('controlsPitchModSlot'), { variant: 'full' }),
            new PitchModWheelsComponent(document.getElementById('padsPitchModSlot'), { variant: 'docked' }),
        ];

        this.xyPad = document.getElementById('xyPad');
        this.xyDot = document.getElementById('xyDot');
        this.xyCrossX = document.getElementById('xyCrossX');
        this.xyCrossY = document.getElementById('xyCrossY');
        this.xyXLabel = document.getElementById('xyXLabel');
        this.xyYLabel = document.getElementById('xyYLabel');
        this.xyXEditBtn = document.getElementById('xyXEditBtn');
        this.xyYEditBtn = document.getElementById('xyYEditBtn');
        this.xyValDisplay = document.getElementById('xyValDisplay');

        this.knobElements = [];
        this.faderElements = [];
        this.switchElements = [];
        this.padElements = new Array(16);

        this.#bindOverflowMenu();
        this.#bindCustomDropdowns();
        this.#bindRoutingAccordion();
        this.#bindFullscreenIndicator();
        this.#bindStatusToast();
    }

    #bindRoutingAccordion() {
        if (this.globalSetupDrawer && this.globalSetupToggleBtn) {
            AccordionManager.register('global-setup', {
                setOpen: (open) => {
                    this.globalSetupDrawer.classList.toggle('collapsed', !open);
                    this.globalSetupToggleBtn.setAttribute('aria-expanded', String(open));
                },
                isOpen: () => !this.globalSetupDrawer.classList.contains('collapsed'),
            });

            this.globalSetupToggleBtn.addEventListener('click', () => {
                AccordionManager.toggle('global-setup');
            });
        }

        if (!this.routingDrawer || !this.routingToggleBtn) return;

        const setOpen = (open) => {
            this.routingDrawer.classList.toggle('collapsed', !open);
            this.routingToggleBtn.setAttribute('aria-expanded', String(open));
        };

        AccordionManager.register('midi-routing', {
            parentId: 'global-setup',
            setOpen,
            isOpen: () => !this.routingDrawer.classList.contains('collapsed'),
        });

        this.routingToggleBtn.addEventListener('click', () => {
            AccordionManager.toggle('midi-routing');
        });
    }

    #updateGlobalSetupSummary() {
        if (this.globalSetupSummaryEl) {
            this.globalSetupSummaryEl.textContent = `${this.activeBankLabel} • Ch ${this.activeChannelDisplay}`;
        }
    }

    #bindCustomDropdowns() {
        const dropdowns = [
            { btn: this.bankDropdownBtn, menu: this.bankDropdownMenu },
            { btn: this.channelDropdownBtn, menu: this.channelDropdownMenu },
        ].filter((d) => d.btn && d.menu);

        const closeAll = (exceptMenu = null) => {
            dropdowns.forEach(({ btn, menu }) => {
                if (menu === exceptMenu) return;
                menu.classList.remove('open');
                menu.setAttribute('aria-hidden', 'true');
                btn.setAttribute('aria-expanded', 'false');
            });
        };

        dropdowns.forEach(({ btn, menu }) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const willOpen = !menu.classList.contains('open');
                closeAll(menu);
                if (this.bankMoreMenu?.classList.contains('open')) {
                    this.bankMoreMenu.classList.remove('open');
                    this.bankMoreMenu.setAttribute('aria-hidden', 'true');
                    this.bankMoreBtn?.setAttribute('aria-expanded', 'false');
                }
                menu.classList.toggle('open', willOpen);
                menu.setAttribute('aria-hidden', String(!willOpen));
                btn.setAttribute('aria-expanded', String(willOpen));
            });
        });

        document.addEventListener('click', (e) => {
            const clickedInside = dropdowns.some(
                ({ btn, menu }) => btn.contains(e.target) || menu.contains(e.target)
            );
            if (!clickedInside) closeAll();
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') closeAll();
        });

        this._closeCustomDropdowns = closeAll;
    }

    #renderCustomMenuItems(menuEl, items, activeValue, onSelect) {
        if (!menuEl) return;
        menuEl.innerHTML = '';
        items.forEach(({ value, label }) => {
            const isSelected = String(value) === String(activeValue);
            const item = document.createElement('button');
            item.type = 'button';
            item.className = `custom-select-option${isSelected ? ' selected' : ''}`;
            item.setAttribute('role', 'option');
            item.setAttribute('aria-selected', String(isSelected));

            const labelSpan = document.createElement('span');
            labelSpan.textContent = label;
            item.appendChild(labelSpan);

            const checkWrap = document.createElement('span');
            checkWrap.className = 'custom-select-check';
            checkWrap.innerHTML =
                '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
            item.appendChild(checkWrap);

            item.addEventListener('click', () => {
                onSelect(String(value), label);
                this._closeCustomDropdowns?.();
            });
            menuEl.appendChild(item);
        });
    }

    #bindStatusToast() {
        this.statusPill?.addEventListener('click', () => {
            if (this.isMidiConnected) {
                this.showToast(`MIDI Status: ${this.lastStatusLabel}`, { variant: 'success', durationMs: 2200 });
            } else {
                this.showToast('Disconnected — tap MIDI Ports to connect', { variant: 'danger', durationMs: 2400 });
            }
        });
    }

    showToast(message, { variant = 'info', durationMs = 2300 } = {}) {
        if (!this.fullscreenToast) return;
        if (this.fsToastTimer) {
            clearTimeout(this.fsToastTimer);
            this.fsToastTimer = null;
        }

        const icons = {
            info: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"></polyline><polyline points="20 10 14 10 14 4"></polyline><line x1="14" y1="10" x2="21" y2="3"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>',
            success: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><polyline points="8.5 12.5 11 15 16 9.5"></polyline></svg>',
            danger: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>',
        };

        if (this.toastIconEl) this.toastIconEl.innerHTML = icons[variant] || icons.info;
        if (this.toastMessageEl) this.toastMessageEl.textContent = message;

        this.fullscreenToast.classList.remove('toast-info', 'toast-success', 'toast-danger');
        this.fullscreenToast.classList.add(`toast-${variant}`, 'visible');
        this.fullscreenToast.setAttribute('aria-hidden', 'false');

        this.fsToastTimer = setTimeout(() => this.hideToast(), durationMs);
    }

    hideToast() {
        if (this.fsToastTimer) {
            clearTimeout(this.fsToastTimer);
            this.fsToastTimer = null;
        }
        if (this.fullscreenToast) {
            this.fullscreenToast.classList.remove('visible');
            this.fullscreenToast.setAttribute('aria-hidden', 'true');
        }
    }

    #bindFullscreenIndicator() {
        if (!this.fullscreenBtn) return;
        const TOAST_SEEN_KEY = 'wifi_midi_fs_toast_seen_v1';

        const showToastOnce = () => {
            try {
                if (localStorage.getItem(TOAST_SEEN_KEY) === '1') return;
                localStorage.setItem(TOAST_SEEN_KEY, '1');
            } catch {
                // Ignore storage errors in restricted browsing modes
            }
            this.showToast('Fullscreen active — tap MODIO logo to exit', { variant: 'info', durationMs: 2500 });
        };

        const sync = () => {
            const isFs = Boolean(document.fullscreenElement);
            this.fullscreenBtn.classList.toggle('is-fullscreen', isFs);
            this.fullscreenBtn.setAttribute('aria-pressed', String(isFs));
            if (isFs) {
                showToastOnce();
            } else {
                this.hideToast();
            }
        };
        document.addEventListener('fullscreenchange', sync);
        sync();
    }

    #bindOverflowMenu() {
        if (!this.bankMoreBtn || !this.bankMoreMenu) return;

        const closeMenu = () => {
            this.bankMoreMenu.classList.remove('open');
            this.bankMoreMenu.setAttribute('aria-hidden', 'true');
            this.bankMoreBtn.setAttribute('aria-expanded', 'false');
        };

        this.bankMoreBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const willOpen = !this.bankMoreMenu.classList.contains('open');
            this.bankMoreMenu.classList.toggle('open', willOpen);
            this.bankMoreMenu.setAttribute('aria-hidden', String(!willOpen));
            this.bankMoreBtn.setAttribute('aria-expanded', String(willOpen));
        });

        this.bankMoreMenu.addEventListener('click', () => {
            closeMenu();
        });

        document.addEventListener('click', (e) => {
            if (!this.bankMoreMenu.classList.contains('open')) return;
            if (!this.bankMoreMenu.contains(e.target) && !this.bankMoreBtn.contains(e.target)) {
                closeMenu();
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.bankMoreMenu.classList.contains('open')) {
                closeMenu();
            }
        });
    }

    renderChannelOptions(selectedChannel = 0) {
        this.channelSelect.innerHTML = '';
        const items = [];
        for (let ch = 0; ch < 16; ch++) {
            const option = document.createElement('option');
            option.value = String(ch);
            option.textContent = String(ch + 1);
            this.channelSelect.appendChild(option);
            items.push({ value: String(ch), label: `Ch ${ch + 1}` });
        }
        this.syncChannelDisplay(selectedChannel, items);
    }

    syncChannelDisplay(channelIndex, cachedItems = null) {
        const val = String(channelIndex);
        this.channelSelect.value = val;
        this.activeChannelDisplay = String(Number(val) + 1);
        if (this.channelDropdownLabel) {
            this.channelDropdownLabel.textContent = this.activeChannelDisplay;
        }
        if (this.routingSummaryEl) {
            this.routingSummaryEl.textContent = `Ports • Ch ${this.activeChannelDisplay}`;
        }
        this.#updateGlobalSetupSummary();
        const items = cachedItems || Array.from({ length: 16 }, (_, ch) => ({
            value: String(ch),
            label: `Ch ${ch + 1}`,
        }));
        this.#renderCustomMenuItems(this.channelDropdownMenu, items, val, (chosenVal) => {
            this.channelSelect.value = chosenVal;
            this.syncChannelDisplay(chosenVal, items);
            this.channelSelect.dispatchEvent(new Event('change', { bubbles: true }));
        });
    }

    setConnectionStatus(isConnected, label) {
        this.isMidiConnected = Boolean(isConnected);
        this.lastStatusLabel = label || (isConnected ? 'Connected' : 'Disconnected');
        this.statusDot.classList.toggle('connected', this.isMidiConnected);
        this.statusPill?.classList.toggle('is-connected', this.isMidiConnected);
        this.statusPill?.setAttribute('aria-label', `MIDI Status: ${this.lastStatusLabel}`);
        this.statusText.textContent = this.lastStatusLabel;
    }

    setActiveTab(tabName) {
        this.tabButtons.forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.tab === tabName);
        });

        const isSingleTab = true;
        document.body.classList.toggle('single-tab-mode', isSingleTab);
        document.body.classList.toggle('controls-tab-mode', tabName === 'controls');

        const showChords = tabName === 'chords';
        const showControls = tabName === 'controls';
        const showPads = tabName === 'pads';
        const showMcu = tabName === 'mcu';

        this.chordPanel.classList.toggle('tab-hidden', !showChords);
        this.controlsSection.classList.toggle('tab-hidden', !showControls);
        (this.padsSection || this.padsContainer).classList.toggle('tab-hidden', !showPads);
        this.mainWorkspace.classList.toggle('tab-hidden', !showControls && !showPads);
        this.mcuPanel?.classList.toggle('tab-hidden', !showMcu);

        this.refreshAllMarquees();
    }

    setPreviewSynthState(isEnabled) {
        if (!this.previewSynthBtn) return;
        this.previewSynthBtn.classList.toggle('is-on', isEnabled);
        this.previewSynthBtn.setAttribute('aria-pressed', String(isEnabled));
        this.globalSynthBadge?.classList.toggle('tab-hidden', !isEnabled);
    }

    setSustainState(isOn) {
        this.sustainBtn.classList.toggle('is-on', isOn);
        this.sustainBtn.classList.toggle('sustain-active', isOn);
        this.sustainBtn.setAttribute('aria-pressed', String(isOn));
        this.globalSustainBadge?.classList.toggle('tab-hidden', !isOn);
        if (!isOn) {
            this.clearAllSustainedPads();
        }
    }

    setEditMode(isEditMode) {
        document.body.classList.toggle('edit-mode', isEditMode);
        this.editModeBtn.classList.toggle('edit-active', isEditMode);
        this.editModeBtn.setAttribute('aria-pressed', String(isEditMode));
        if (this.editBtnLabel) {
            this.editBtnLabel.textContent = isEditMode ? 'Done' : 'Edit';
        } else {
            this.editModeBtn.textContent = isEditMode ? 'Done' : 'Edit';
        }
    }

    renderBankOptions(banks, activeBankId) {
        if (!this.bankSelect) return;
        this.bankSelect.innerHTML = '';
        const items = [];
        banks.forEach((bank) => {
            const opt = document.createElement('option');
            opt.value = bank.id;
            opt.textContent = bank.name;
            this.bankSelect.appendChild(opt);
            items.push({ value: bank.id, label: bank.name });
        });
        this.bankSelect.value = activeBankId;
        const activeBank = banks.find((b) => b.id === activeBankId) || banks[0];
        if (activeBank) {
            this.activeBankLabel = activeBank.name;
            if (this.bankDropdownLabel) this.bankDropdownLabel.textContent = activeBank.name;
            this.#updateGlobalSetupSummary();
        }
        this.#renderCustomMenuItems(this.bankDropdownMenu, items, activeBankId, (chosenId, chosenName) => {
            this.bankSelect.value = chosenId;
            if (this.bankDropdownLabel) this.bankDropdownLabel.textContent = chosenName;
            this.renderBankOptions(banks, chosenId);
            this.bankSelect.dispatchEvent(new Event('change', { bubbles: true }));
        });
        if (this.deleteBankBtn) {
            this.deleteBankBtn.disabled = banks.length <= 1;
        }
    }

    setPadVelocityMode(mode) {
        if (!this.padVelModeBtn) return;
        const isDynamic = mode === 'dynamic';
        this.padVelModeBtn.classList.toggle('active', isDynamic);
        this.padVelModeBtn.textContent = isDynamic ? 'Vel: Dynamic' : 'Vel: Fixed';
    }

    bindPitchModEvents(callbacks) {
        this.pitchModInstances.forEach((inst) => inst.bindEvents(callbacks));
    }

    isAnyPitchDragging() {
        return this.pitchModInstances.some((inst) => inst.isPitchDragging);
    }

    isAnyModDragging() {
        return this.pitchModInstances.some((inst) => inst.isModDragging);
    }

    clearPitchModPointers() {
        this.pitchModInstances.forEach((inst) => inst.clearActivePointers());
    }

    updatePitchBend(value) {
        this.pitchModInstances.forEach((inst) => inst.updatePitch(value));
    }

    updateModWheel(value) {
        this.pitchModInstances.forEach((inst) => inst.updateMod(value));
    }

    updateXyPad(x, y) {
        const cx = Math.max(0, Math.min(127, x));
        const cy = Math.max(0, Math.min(127, y));
        const pctX = (cx / 127) * 100;
        const pctY = (cy / 127) * 100;
        if (this.xyDot) {
            this.xyDot.style.left = `${pctX}%`;
            this.xyDot.style.bottom = `${pctY}%`;
        }
        if (this.xyCrossX) this.xyCrossX.style.left = `${pctX}%`;
        if (this.xyCrossY) this.xyCrossY.style.bottom = `${pctY}%`;
        if (this.xyValDisplay) this.xyValDisplay.textContent = `${cx} / ${cy}`;
    }

    updateXyMeta(xy) {
        if (this.xyXLabel) this.xyXLabel.textContent = `${xy.xName} (${xy.xCc})`;
        if (this.xyYLabel) this.xyYLabel.textContent = `${xy.yName} (${xy.yCc})`;
    }

    updateModMeta(mod) {
        this.pitchModInstances.forEach((inst) => inst.updateModMeta(mod));
    }

    renderSurface(model, handlers) {
        this.#renderKnobs(model, handlers);
        this.#renderFaders(model, handlers);
        this.#renderSwitches(model, handlers);
        this.#renderPads(model, handlers);
        this.updateXyMeta(model.map.xy);
        this.updateXyPad(model.xyValues.x, model.xyValues.y);
        this.updatePitchBend(model.pitchBendValue);
        this.updateModMeta(model.map.mod);
        this.updateModWheel(model.modWheelValue);
        this.refreshAllMarquees();
    }

    #renderKnobs(model, handlers) {
        this.knobsContainer.innerHTML = '';
        for (let i = 0; i < 8; i++) {
            const unit = document.createElement('div');
            unit.className = 'knob-unit';
            unit.innerHTML = `
                <div class="marquee-box"><span class="marquee-text"></span></div>
                <span class="cc-sub">CC ${model.map.knobs[i]}</span>
                <div class="knob-dial"><div class="knob-indicator"></div></div>
                <span class="val-mini">64</span>
            `;

            const refs = {
                unit,
                marqueeBox: unit.querySelector('.marquee-box'),
                labelEl: unit.querySelector('.marquee-text'),
                ccSubEl: unit.querySelector('.cc-sub'),
                indicator: unit.querySelector('.knob-indicator'),
                valDisplay: unit.querySelector('.val-mini'),
            };
            refs.labelEl.textContent = model.map.knobNames[i];
            this.knobElements[i] = refs;
            this.updateKnobValue(i, model.knobValues[i]);
            handlers.bindKnobEvents(i, refs);

            this.knobsContainer.appendChild(unit);
        }
    }

    #renderFaders(model, handlers) {
        this.fadersContainer.innerHTML = '';
        for (let i = 0; i < 8; i++) {
            const unit = document.createElement('div');
            unit.className = 'fader-unit';
            unit.innerHTML = `
                <span class="val-mini">0</span>
                <div class="fader-track">
                    <div class="fader-fill"></div>
                    <div class="fader-cap"></div>
                </div>
                <div class="marquee-box"><span class="marquee-text"></span></div>
                <span class="cc-sub">CC ${model.map.faders[i]}</span>
            `;

            const refs = {
                unit,
                track: unit.querySelector('.fader-track'),
                fill: unit.querySelector('.fader-fill'),
                cap: unit.querySelector('.fader-cap'),
                valDisplay: unit.querySelector('.val-mini'),
                marqueeBox: unit.querySelector('.marquee-box'),
                labelEl: unit.querySelector('.marquee-text'),
                ccSubEl: unit.querySelector('.cc-sub'),
            };
            refs.labelEl.textContent = model.map.faderNames[i];
            this.faderElements[i] = refs;
            this.updateFaderValue(i, model.faderValues[i]);
            handlers.bindFaderEvents(i, refs);

            this.fadersContainer.appendChild(unit);
        }
    }

    #renderSwitches(model, handlers) {
        if (!this.switchesContainer) return;
        this.switchesContainer.innerHTML = '';
        for (let i = 0; i < 8; i++) {
            const unit = document.createElement('div');
            unit.className = 'switch-unit';
            unit.innerHTML = `
                <button type="button" class="switch-btn" aria-pressed="false">
                    <span class="switch-led"></span>
                    <span class="switch-state">OFF</span>
                </button>
                <div class="marquee-box"><span class="marquee-text"></span></div>
                <span class="cc-sub">CC ${model.map.switches[i]}</span>
            `;

            const refs = {
                unit,
                btn: unit.querySelector('.switch-btn'),
                stateEl: unit.querySelector('.switch-state'),
                marqueeBox: unit.querySelector('.marquee-box'),
                labelEl: unit.querySelector('.marquee-text'),
                ccSubEl: unit.querySelector('.cc-sub'),
            };
            refs.labelEl.textContent = model.map.switchNames[i];
            this.switchElements[i] = refs;
            this.updateSwitchValue(i, model.switchValues[i]);
            handlers.bindSwitchEvents(i, refs);

            this.switchesContainer.appendChild(unit);
        }
    }

    #renderPads(model, handlers) {
        this.padsContainer.innerHTML = '';
        MPC_PAD_ORDER.forEach((index) => {
            const note = model.map.pads[index];
            const pad = document.createElement('div');
            pad.className = 'pad';
            pad.innerHTML = `
                <div class="marquee-box"><span class="marquee-text"></span></div>
                <span class="pad-note">${ControllerStateModel.formatNoteName(note)} (${note})</span>
            `;

            const refs = {
                pad,
                marqueeBox: pad.querySelector('.marquee-box'),
                nameLabel: pad.querySelector('.marquee-text'),
                noteLabel: pad.querySelector('.pad-note'),
            };
            refs.nameLabel.textContent = model.map.padNames[index];
            this.padElements[index] = refs;
            handlers.bindPadEvents(index, refs);

            this.padsContainer.appendChild(pad);
        });
    }

    updateKnobValue(index, value) {
        const refs = this.knobElements[index];
        if (!refs) return;
        const deg = (value / 127) * 270 - 135;
        refs.indicator.style.transform = `rotate(${deg}deg)`;
        refs.valDisplay.textContent = String(value);
    }

    updateKnobMeta(index, name, cc) {
        const refs = this.knobElements[index];
        if (!refs) return;
        this.applyMarquee(refs.marqueeBox, refs.labelEl, name);
        refs.ccSubEl.textContent = `CC ${cc}`;
    }

    updateFaderValue(index, value) {
        const refs = this.faderElements[index];
        if (!refs) return;
        const pct = (value / 127) * 100;
        refs.fill.style.height = `${pct}%`;
        refs.cap.style.bottom = `${pct}%`;
        refs.valDisplay.textContent = String(value);
    }

    updateFaderMeta(index, name, cc) {
        const refs = this.faderElements[index];
        if (!refs) return;
        this.applyMarquee(refs.marqueeBox, refs.labelEl, name);
        refs.ccSubEl.textContent = `CC ${cc}`;
    }

    updateSwitchValue(index, isOn) {
        const refs = this.switchElements[index];
        if (!refs) return;
        refs.btn.classList.toggle('active', isOn);
        refs.btn.setAttribute('aria-pressed', String(isOn));
        refs.stateEl.textContent = isOn ? 'ON' : 'OFF';
    }

    updateSwitchMeta(index, name, cc) {
        const refs = this.switchElements[index];
        if (!refs) return;
        this.applyMarquee(refs.marqueeBox, refs.labelEl, name);
        refs.ccSubEl.textContent = `CC ${cc}`;
    }

    updatePadMeta(index, name, note) {
        const refs = this.padElements[index];
        if (!refs) return;
        this.applyMarquee(refs.marqueeBox, refs.nameLabel, name);
        refs.noteLabel.textContent = `${ControllerStateModel.formatNoteName(note)} (${note})`;
    }

    setPadActive(index, isActive) {
        const refs = this.padElements[index];
        if (refs) refs.pad.classList.toggle('active', isActive);
    }

    setPadSustained(index, isSustained) {
        const refs = this.padElements[index];
        if (refs) refs.pad.classList.toggle('sustained', isSustained);
    }

    clearAllSustainedPads() {
        this.padElements.forEach((refs) => {
            if (refs) refs.pad.classList.remove('sustained');
        });
    }

    applyMarquee(boxEl, textEl, newText) {
        if (newText !== undefined) textEl.textContent = newText;

        boxEl.classList.remove('is-scrolling');
        boxEl.style.removeProperty('--scroll-distance');
        boxEl.style.removeProperty('--scroll-duration');

        requestAnimationFrame(() => {
            const overflow = textEl.scrollWidth - boxEl.clientWidth;
            if (overflow > 2) {
                const distance = -(overflow + 12);
                const duration = Math.max(3, overflow / 25 + 2);
                boxEl.style.setProperty('--scroll-distance', `${distance}px`);
                boxEl.style.setProperty('--scroll-duration', `${duration.toFixed(1)}s`);
                boxEl.classList.add('is-scrolling');
            }
        });
    }

    refreshAllMarquees() {
        document.querySelectorAll('.marquee-box').forEach((box) => {
            const textEl = box.querySelector('.marquee-text');
            if (textEl) this.applyMarquee(box, textEl);
        });
    }
}