import { AccordionManager } from '../services/AccordionManager.js';

export class PitchModWheelsComponent {
    constructor(containerEl, { variant = 'full' } = {}) {
        this.containerEl = containerEl;
        this.variant = variant === 'docked' ? 'docked' : 'full';
        this.isCollapsedMobile = this.variant === 'docked';

        this.activePitchPointer = null;
        this.activeModPointer = null;
        this.pitchValue = 8192;
        this.modValue = 0;

        this.refs = null;
        this.callbacks = null;

        if (this.containerEl) {
            this.#render();
        }
    }

    #render() {
        const isDocked = this.variant === 'docked';
        this.containerEl.innerHTML = '';

        const root = document.createElement('div');
        root.className = `pitch-mod-wheels variant-${this.variant}${this.isCollapsedMobile ? ' mobile-collapsed' : ''}`;

        root.innerHTML = `
            ${isDocked ? `
                <button type="button" class="pm-drawer-toggle" aria-expanded="${!this.isCollapsedMobile}">
                    <span class="pm-drawer-title">Pitch / Mod</span>
                    <span class="pm-drawer-chevron" aria-hidden="true">▾</span>
                </button>
            ` : ''}
            <div class="pm-body">
                <div class="strip-unit pitch-unit">
                    <span class="val-mini pitch-val-display">0</span>
                    <div class="pitch-track" aria-label="Pitch Bend">
                        <div class="pitch-center-line"></div>
                        <div class="pitch-fill"></div>
                        <div class="pitch-thumb"></div>
                    </div>
                    <span class="cc-sub">PITCH</span>
                </div>
                <div class="strip-unit mod-unit">
                    <span class="val-mini mod-val-display">0</span>
                    <div class="mod-track" aria-label="Modulation Wheel">
                        <div class="mod-fill"></div>
                        <div class="mod-thumb"></div>
                    </div>
                    <span class="cc-sub mod-label">MOD CC1</span>
                </div>
            </div>
        `;

        this.containerEl.appendChild(root);

        this.refs = {
            root,
            drawerToggle: root.querySelector('.pm-drawer-toggle'),
            pitchTrack: root.querySelector('.pitch-track'),
            pitchFill: root.querySelector('.pitch-fill'),
            pitchThumb: root.querySelector('.pitch-thumb'),
            pitchVal: root.querySelector('.pitch-val-display'),
            modUnit: root.querySelector('.mod-unit'),
            modTrack: root.querySelector('.mod-track'),
            modFill: root.querySelector('.mod-fill'),
            modThumb: root.querySelector('.mod-thumb'),
            modVal: root.querySelector('.mod-val-display'),
            modLabel: root.querySelector('.mod-label'),
        };

        if (this.variant === 'docked' && this.refs.drawerToggle) {
            const accordionId = `pitch-mod-${this.containerEl?.id || 'docked'}`;
            AccordionManager.register(accordionId, {
                setOpen: (open) => {
                    this.isCollapsedMobile = !open;
                    this.refs.root.classList.toggle('mobile-collapsed', this.isCollapsedMobile);
                    this.refs.drawerToggle.setAttribute('aria-expanded', String(open));
                },
                isOpen: () => !this.isCollapsedMobile,
            });
            this.refs.drawerToggle.addEventListener('click', () => {
                AccordionManager.toggle(accordionId);
            });
        }

        this.updatePitch(this.pitchValue);
        this.updateMod(this.modValue);
    }

    bindEvents({ isEditMode, onPitchChange, onModChange, onModEdit } = {}) {
        if (!this.refs) return;
        this.callbacks = { isEditMode, onPitchChange, onModChange, onModEdit };

        const { pitchTrack, modTrack, modUnit } = this.refs;

        const isHorizontalMode = () =>
            this.variant === 'docked' && window.matchMedia('(max-width: 767px)').matches;

        const computeRatio = (trackEl, e) => {
            const rect = trackEl.getBoundingClientRect();
            if (isHorizontalMode()) {
                return Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
            }
            return Math.max(0, Math.min(1, (rect.bottom - e.clientY) / Math.max(1, rect.height)));
        };

        // Pitch Bend (spring-return to center 8192)
        const handlePitchMove = (e) => {
            const ratio = computeRatio(pitchTrack, e);
            const val = Math.round(ratio * 16383);
            if (val !== this.pitchValue) {
                this.pitchValue = val;
                this.callbacks.onPitchChange?.(val);
            }
        };

        pitchTrack.addEventListener('pointerdown', (e) => {
            if (this.callbacks.isEditMode?.() || this.activePitchPointer !== null) return;
            pitchTrack.setPointerCapture(e.pointerId);
            this.activePitchPointer = e.pointerId;
            handlePitchMove(e);
        });

        pitchTrack.addEventListener('pointermove', (e) => {
            if (this.activePitchPointer !== e.pointerId) return;
            handlePitchMove(e);
        });

        const springPitchCenter = (e) => {
            if (this.activePitchPointer !== e.pointerId) return;
            this.activePitchPointer = null;
            this.pitchValue = 8192;
            this.callbacks.onPitchChange?.(8192);
        };
        pitchTrack.addEventListener('pointerup', springPitchCenter);
        pitchTrack.addEventListener('pointercancel', springPitchCenter);

        // Mod Wheel (persistent 0..127, editable in Edit Mode)
        modUnit.addEventListener('click', () => {
            if (this.callbacks.isEditMode?.()) {
                this.callbacks.onModEdit?.();
            }
        });

        const handleModMove = (e) => {
            const ratio = computeRatio(modTrack, e);
            const val = Math.round(ratio * 127);
            if (val !== this.modValue) {
                this.modValue = val;
                this.callbacks.onModChange?.(val);
            }
        };

        modTrack.addEventListener('pointerdown', (e) => {
            if (this.callbacks.isEditMode?.() || this.activeModPointer !== null) return;
            modTrack.setPointerCapture(e.pointerId);
            this.activeModPointer = e.pointerId;
            handleModMove(e);
        });

        modTrack.addEventListener('pointermove', (e) => {
            if (this.activeModPointer !== e.pointerId) return;
            handleModMove(e);
        });

        const releaseMod = (e) => {
            if (this.activeModPointer === e.pointerId) {
                this.activeModPointer = null;
            }
        };
        modTrack.addEventListener('pointerup', releaseMod);
        modTrack.addEventListener('pointercancel', releaseMod);
    }

    get isPitchDragging() {
        return this.activePitchPointer !== null;
    }

    get isModDragging() {
        return this.activeModPointer !== null;
    }

    clearActivePointers() {
        this.activePitchPointer = null;
        this.activeModPointer = null;
    }

    updatePitch(value) {
        this.pitchValue = Math.max(0, Math.min(16383, value));
        if (!this.refs) return;
        const pct = (this.pitchValue / 16383) * 100;
        const centered = Math.round(((this.pitchValue - 8192) / 8192) * 100);

        this.refs.root.style.setProperty('--pitch-pct', `${pct}%`);
        if (pct >= 50) {
            this.refs.root.style.setProperty('--pitch-fill-start', '50%');
            this.refs.root.style.setProperty('--pitch-fill-size', `${pct - 50}%`);
        } else {
            this.refs.root.style.setProperty('--pitch-fill-start', `${pct}%`);
            this.refs.root.style.setProperty('--pitch-fill-size', `${50 - pct}%`);
        }
        this.refs.pitchVal.textContent = centered > 0 ? `+${centered}` : String(centered);
    }

    updateMod(value) {
        this.modValue = Math.max(0, Math.min(127, value));
        if (!this.refs) return;
        const pct = (this.modValue / 127) * 100;
        this.refs.root.style.setProperty('--mod-pct', `${pct}%`);
        this.refs.modVal.textContent = String(this.modValue);
    }

    updateModMeta(mod) {
        if (!this.refs || !mod) return;
        this.refs.modLabel.textContent = `${mod.name} CC${mod.cc}`;
    }
}
