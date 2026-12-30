export function renderPadsTab() {
    return `
        <section class="pads-section" id="padsSection" aria-label="Drum and Note Pads">
            <div class="pads-dock-layout">
                <div id="padsPitchModSlot" class="pitch-mod-dock-slot"></div>
                <div class="pads-main-col">
                    <div class="pads-grid" id="padsContainer"></div>
                    <div class="pads-toolbar">
                        <button type="button" id="padVelModeBtn" class="active" title="Toggle vertical touch velocity vs fixed 120">Vel: Dynamic</button>
                        <div class="chord-param-group">
                            <label for="noteRepeatSelect">Note Repeat</label>
                            <select id="noteRepeatSelect" aria-label="Note Repeat Rate">
                                <option value="off" selected>OFF</option>
                                <option value="1/8">1/8</option>
                                <option value="1/16">1/16</option>
                                <option value="1/16T">1/16T</option>
                                <option value="1/32">1/32</option>
                            </select>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    `;
}
