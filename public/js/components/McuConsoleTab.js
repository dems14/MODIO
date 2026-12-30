export function renderMcuConsoleTab() {
    return `
        <section class="mcu-panel tab-hidden" id="mcuPanel" aria-label="Mackie Control DAW Mixer and Plugin Console">
            <div class="mcu-toolbar">
                <div class="mcu-btn-group">
                    <span class="mcu-group-label">Transport</span>
                    <button type="button" class="mcu-btn" data-mcu-btn="rewind" title="Rewind">⏮</button>
                    <button type="button" class="mcu-btn" data-mcu-btn="ff" title="Fast Forward">⏭</button>
                    <button type="button" class="mcu-btn" data-mcu-btn="stop" title="Stop">■</button>
                    <button type="button" class="mcu-btn mcu-play" data-mcu-btn="play" title="Play">▶</button>
                    <button type="button" class="mcu-btn mcu-rec" data-mcu-btn="record" title="Record">●</button>
                    <button type="button" class="mcu-btn" data-mcu-btn="loop" title="Cycle / Loop">⟳</button>
                </div>

                <div class="mcu-btn-group">
                    <span class="mcu-group-label">Mode</span>
                    <button type="button" class="mcu-btn active" data-mcu-btn="assign_pan" title="Mixer Pan Mode">Pan</button>
                    <button type="button" class="mcu-btn" data-mcu-btn="assign_plugin" title="Focused Plugin / Device Parameters">Plug-In</button>
                    <button type="button" class="mcu-btn" data-mcu-btn="assign_send" title="Track Sends">Send</button>
                    <button type="button" class="mcu-btn" data-mcu-btn="assign_eq" title="Channel EQ">EQ</button>
                    <button type="button" class="mcu-btn" data-mcu-btn="flip" title="Flip V-Pots onto Faders">Flip</button>
                </div>

                <div class="mcu-btn-group">
                    <span class="mcu-group-label">Bank</span>
                    <button type="button" class="mcu-btn" data-mcu-btn="bank_left" title="Previous 8 Channels / Plugin Page">◀ Bank</button>
                    <button type="button" class="mcu-btn" data-mcu-btn="bank_right" title="Next 8 Channels / Plugin Page">Bank ▶</button>
                    <button type="button" class="mcu-btn" data-mcu-btn="ch_left" title="Shift 1 Channel Left">◀ Ch</button>
                    <button type="button" class="mcu-btn" data-mcu-btn="ch_right" title="Shift 1 Channel Right">Ch ▶</button>
                </div>
            </div>
            <p class="mcu-hint">In Ableton, Reaper, or GarageBand: select <strong>MackieControl</strong> as your Control Surface pointed at MODIO ports. Tap <strong>Plug-In</strong> to auto-map focused device parameters.</p>
            <div class="mcu-strips-row" id="mcuStripsContainer"></div>
        </section>
    `;
}
