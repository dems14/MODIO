export class McuConsoleView {
    constructor() {
        this.panel = document.getElementById('mcuPanel');
        this.stripsContainer = document.getElementById('mcuStripsContainer');
        this.toolbarButtons = Array.from(document.querySelectorAll('[data-mcu-btn]'));
        this.stripRefs = [];
        this.activeFaderPointers = new Array(8).fill(null);
        this.activeVpotPointers = new Array(8).fill(null);
        this.onAction = null;
    }

    initialize(onAction) {
        this.onAction = onAction;
        this.#renderStrips();
        this.#bindToolbarButtons();
    }

    clearActivePointers() {
        this.activeFaderPointers.fill(null);
        this.activeVpotPointers.fill(null);
    }

    #bindToolbarButtons() {
        this.toolbarButtons.forEach((btn) => {
            btn.addEventListener('click', () => {
                const button = btn.dataset.mcuBtn;
                if (button) {
                    this.onAction?.({ type: 'mcu_button', button });
                }
            });
        });
    }

    #renderStrips() {
        if (!this.stripsContainer) return;
        this.stripsContainer.innerHTML = '';
        this.stripRefs = [];

        for (let i = 0; i < 8; i++) {
            const el = document.createElement('div');
            el.className = 'mcu-strip';
            el.innerHTML = `
                <div class="mcu-lcd">
                    <span class="mcu-lcd-name"></span>
                    <span class="mcu-lcd-val"></span>
                </div>
                <div class="mcu-vpot-wrap">
                    <div class="mcu-vpot-dial"><div class="mcu-vpot-indicator"></div></div>
                    <button type="button" class="mcu-vpot-push" title="V-Pot Push / Reset">PUSH</button>
                </div>
                <div class="mcu-strip-btns">
                    <button type="button" class="mcu-mini-btn sel">SEL</button>
                    <button type="button" class="mcu-mini-btn rec">R</button>
                    <button type="button" class="mcu-mini-btn mute">M</button>
                    <button type="button" class="mcu-mini-btn solo">S</button>
                </div>
                <span class="val-mini mcu-fader-val">0%</span>
                <div class="mcu-fader-track">
                    <div class="mcu-fader-fill"></div>
                    <div class="mcu-fader-cap"></div>
                </div>
            `;

            const refs = {
                el,
                lcdName: el.querySelector('.mcu-lcd-name'),
                lcdVal: el.querySelector('.mcu-lcd-val'),
                vpotDial: el.querySelector('.mcu-vpot-dial'),
                vpotIndicator: el.querySelector('.mcu-vpot-indicator'),
                vpotPush: el.querySelector('.mcu-vpot-push'),
                selBtn: el.querySelector('.mcu-mini-btn.sel'),
                recBtn: el.querySelector('.mcu-mini-btn.rec'),
                muteBtn: el.querySelector('.mcu-mini-btn.mute'),
                soloBtn: el.querySelector('.mcu-mini-btn.solo'),
                faderVal: el.querySelector('.mcu-fader-val'),
                faderTrack: el.querySelector('.mcu-fader-track'),
                faderFill: el.querySelector('.mcu-fader-fill'),
                faderCap: el.querySelector('.mcu-fader-cap'),
            };
            refs.lcdName.textContent = `CH ${i + 1}`;
            refs.lcdVal.textContent = '';

            this.#bindStripEvents(i, refs);
            this.stripRefs[i] = refs;
            this.stripsContainer.appendChild(el);
        }
    }

    #bindStripEvents(index, refs) {
        // V-Pot relative rotary encoder
        let lastY = 0;
        let accumPx = 0;

        refs.vpotDial.addEventListener('pointerdown', (e) => {
            if (this.activeVpotPointers[index] !== null) return;
            refs.vpotDial.setPointerCapture(e.pointerId);
            this.activeVpotPointers[index] = e.pointerId;
            lastY = e.clientY;
            accumPx = 0;
        });

        refs.vpotDial.addEventListener('pointermove', (e) => {
            if (this.activeVpotPointers[index] !== e.pointerId) return;
            const dy = lastY - e.clientY;
            lastY = e.clientY;
            accumPx += dy;
            const stepPx = 7;
            if (Math.abs(accumPx) >= stepPx) {
                const ticks = Math.trunc(accumPx / stepPx);
                accumPx -= ticks * stepPx;
                this.onAction?.({ type: 'mcu_vpot', strip: index, delta: ticks });
            }
        });

        const releaseVpot = (e) => {
            if (this.activeVpotPointers[index] === e.pointerId) {
                this.activeVpotPointers[index] = null;
            }
        };
        refs.vpotDial.addEventListener('pointerup', releaseVpot);
        refs.vpotDial.addEventListener('pointercancel', releaseVpot);

        refs.vpotPush.addEventListener('click', () => {
            this.onAction?.({ type: 'mcu_strip_btn', strip: index, control: 'vpot_push' });
        });
        refs.selBtn.addEventListener('click', () => {
            this.onAction?.({ type: 'mcu_strip_btn', strip: index, control: 'select' });
        });
        refs.recBtn.addEventListener('click', () => {
            this.onAction?.({ type: 'mcu_strip_btn', strip: index, control: 'rec' });
        });
        refs.muteBtn.addEventListener('click', () => {
            this.onAction?.({ type: 'mcu_strip_btn', strip: index, control: 'mute' });
        });
        refs.soloBtn.addEventListener('click', () => {
            this.onAction?.({ type: 'mcu_strip_btn', strip: index, control: 'solo' });
        });

        // 14-bit Motorized Fader
        const updateFaderFromY = (clientY) => {
            const rect = refs.faderTrack.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (rect.bottom - clientY) / Math.max(1, rect.height)));
            const val14 = Math.round(ratio * 16383);
            this.#renderFaderPosition(refs, val14);
            this.onAction?.({ type: 'mcu_fader', strip: index, value: val14 });
        };

        refs.faderTrack.addEventListener('pointerdown', (e) => {
            if (this.activeFaderPointers[index] !== null) return;
            refs.faderTrack.setPointerCapture(e.pointerId);
            this.activeFaderPointers[index] = e.pointerId;
            this.onAction?.({ type: 'mcu_fader_touch', strip: index, touched: true });
            updateFaderFromY(e.clientY);
        });

        refs.faderTrack.addEventListener('pointermove', (e) => {
            if (this.activeFaderPointers[index] !== e.pointerId) return;
            updateFaderFromY(e.clientY);
        });

        const releaseFader = (e) => {
            if (this.activeFaderPointers[index] === e.pointerId) {
                this.activeFaderPointers[index] = null;
                this.onAction?.({ type: 'mcu_fader_touch', strip: index, touched: false });
            }
        };
        refs.faderTrack.addEventListener('pointerup', releaseFader);
        refs.faderTrack.addEventListener('pointercancel', releaseFader);
    }

    #renderFaderPosition(refs, value14) {
        const clamped = Math.max(0, Math.min(16383, value14));
        const pct = (clamped / 16383) * 100;
        refs.faderFill.style.height = `${pct}%`;
        refs.faderCap.style.bottom = `${pct}%`;
        refs.faderVal.textContent = `${Math.round(pct)}%`;
    }

    applyFullState({ strips = [], leds = {} } = {}) {
        strips.forEach((strip) => this.updateStrip(strip));
        this.updateLeds(leds);
    }

    updateStrip(strip) {
        if (!strip || typeof strip.index !== 'number') return;
        const refs = this.stripRefs[strip.index];
        if (!refs) return;

        refs.lcdName.textContent = strip.name || `CH ${strip.index + 1}`;
        refs.lcdVal.textContent = strip.valueText || '';

        const ring = Math.max(0, Math.min(11, strip.vpotLed ?? 6));
        const deg = ring === 0 ? -135 : ((ring - 1) / 10) * 270 - 135;
        refs.vpotIndicator.style.transform = `rotate(${deg}deg)`;

        refs.el.classList.toggle('selected', Boolean(strip.select));
        refs.selBtn.classList.toggle('active', Boolean(strip.select));
        refs.muteBtn.classList.toggle('active', Boolean(strip.mute));
        refs.soloBtn.classList.toggle('active', Boolean(strip.solo));
        refs.recBtn.classList.toggle('active', Boolean(strip.rec));

        if (this.activeFaderPointers[strip.index] === null) {
            this.#renderFaderPosition(refs, strip.fader ?? 0);
        }
    }

    updateLeds(leds = {}) {
        this.toolbarButtons.forEach((btn) => {
            const key = btn.dataset.mcuBtn;
            if (key && key in leds) {
                btn.classList.toggle('active', Boolean(leds[key]));
            }
        });
    }
}
