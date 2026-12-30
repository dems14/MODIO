export function renderControlsTab() {
    return `
        <section class="left-section" id="controlsSection">
            <section class="control-panel knobs-panel" aria-label="Knobs">
                <h2 class="controls-heading">Knobs</h2>
                <div class="knobs-row" id="knobsContainer"></div>
            </section>
            <section class="control-panel faders-panel" aria-label="Faders">
                <h2 class="controls-heading">Faders</h2>
                <div class="faders-row" id="fadersContainer"></div>
            </section>
            <section class="switches-panel" aria-label="Toggle switches">
                <h2 class="controls-heading">Switches</h2>
                <div class="switches-row" id="switchesContainer"></div>
            </section>
            <section class="control-panel expression-panel" aria-label="Expression controls">
                <h2 class="controls-heading">Expression (Pitch / Mod / XY Morph)</h2>
                <div class="expression-row">
                    <div id="controlsPitchModSlot" class="pitch-mod-full-slot"></div>
                    <div class="xy-unit">
                        <div class="xy-meta-row">
                            <button type="button" class="xy-axis-btn" id="xyXEditBtn" title="Edit X-Axis CC">X: <span id="xyXLabel">Cutoff (74)</span></button>
                            <button type="button" class="xy-axis-btn" id="xyYEditBtn" title="Edit Y-Axis CC">Y: <span id="xyYLabel">Resonance (71)</span></button>
                            <span class="val-mini" id="xyValDisplay">64 / 64</span>
                        </div>
                        <div class="xy-pad" id="xyPad" aria-label="XY Morph Pad">
                            <div class="xy-grid-h"></div>
                            <div class="xy-grid-v"></div>
                            <div class="xy-crosshair-x" id="xyCrossX"></div>
                            <div class="xy-crosshair-y" id="xyCrossY"></div>
                            <div class="xy-dot" id="xyDot"></div>
                        </div>
                    </div>
                </div>
            </section>
        </section>
    `;
}
