export class TouchGestureHandler {
    constructor({ onTwoFingerStart } = {}) {
        this.onTwoFingerStart = onTwoFingerStart;

        this.isTwoFingerScrolling = false;
        this.lastMidX = 0;
        this.lastMidY = 0;
        this.horizontalTarget = null;
        this.verticalTarget = null;
        this.bound = false;
    }

    bind() {
        if (this.bound) return;
        this.bound = true;

        document.addEventListener(
            'touchstart',
            (e) => {
                if (e.touches.length === 2) {
                    const t0El = e.touches[0].target instanceof Element ? e.touches[0].target : null;
                    const t1El = e.touches[1].target instanceof Element ? e.touches[1].target : null;

                    // Preserve true multi-touch on pads and simultaneous fader/knob/switch performance
                    const isPadTouch = Boolean(t0El?.closest('.pad') || t1El?.closest('.pad'));
                    const controlSelector = '.pad, .fader-track, .knob-dial, .switch-btn, .pitch-track, .mod-track, .xy-pad, .mcu-fader-track, .mcu-vpot-dial';
                    const bothOnControls = Boolean(
                        t0El?.closest(controlSelector) && t1El?.closest(controlSelector)
                    );
                    if (isPadTouch || bothOnControls) {
                        this.isTwoFingerScrolling = false;
                        return;
                    }

                    this.isTwoFingerScrolling = true;
                    this.onTwoFingerStart?.();

                    const mid = TouchGestureHandler.#getMidpoint(e.touches[0], e.touches[1]);
                    this.lastMidX = mid.x;
                    this.lastMidY = mid.y;

                    const targetEl = e.target instanceof Element ? e.target : null;
                    this.horizontalTarget = targetEl?.closest('.faders-row, .knobs-row, .switches-row, .mcu-strips-row, .chord-cards-strip') || null;
                    this.verticalTarget = targetEl?.closest('.pentagram-strip, .chord-cards-strip, .workspace-scroll-shell') || null;
                }
            },
            { passive: true }
        );

        document.addEventListener(
            'touchmove',
            (e) => {
                if (!this.isTwoFingerScrolling || e.touches.length !== 2) return;

                const mid = TouchGestureHandler.#getMidpoint(e.touches[0], e.touches[1]);
                const deltaX = this.lastMidX - mid.x;
                const deltaY = this.lastMidY - mid.y;

                this.lastMidX = mid.x;
                this.lastMidY = mid.y;

                if (this.horizontalTarget && Math.abs(deltaX) > 0.5) {
                    this.horizontalTarget.scrollLeft += deltaX;
                }

                if (Math.abs(deltaY) > 0.5) {
                    if (this.verticalTarget && this.verticalTarget.scrollHeight > this.verticalTarget.clientHeight) {
                        this.verticalTarget.scrollTop += deltaY;
                    } else {
                        window.scrollBy(0, deltaY);
                    }
                }
            },
            { passive: true }
        );

        const endGesture = (e) => {
            if (e.touches.length < 2) {
                this.isTwoFingerScrolling = false;
                this.horizontalTarget = null;
                this.verticalTarget = null;
            }
        };

        document.addEventListener('touchend', endGesture, { passive: true });
        document.addEventListener('touchcancel', endGesture, { passive: true });
    }

    static #getMidpoint(t1, t2) {
        return {
            x: (t1.clientX + t2.clientX) / 2,
            y: (t1.clientY + t2.clientY) / 2,
        };
    }
}