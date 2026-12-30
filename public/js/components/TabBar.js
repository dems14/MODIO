const TABS = Object.freeze([
    { id: 'controls', label: 'Controls', active: true },
    { id: 'pads', label: 'Pads', active: false },
    { id: 'chords', label: 'Music Lab', active: false },
    { id: 'mcu', label: 'DAW', active: false },
]);

export function mountTabBar(rootEl) {
    if (!rootEl) return;

    const buttonsHtml = TABS.map(
        (tab) => `<button type="button" class="tab-btn${tab.active ? ' active' : ''}" data-tab="${tab.id}">${tab.label}</button>`
    ).join('\n');

    rootEl.innerHTML = `
        <nav class="tab-bar" id="mainTabBar" aria-label="Workspace Sections">
            ${buttonsHtml}
        </nav>
    `;
}
