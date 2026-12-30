import { ICONS } from './icons.js';

export function renderAccordionCard({
    drawerId,
    drawerClass = 'chord-settings-drawer',
    toggleId,
    toggleClass = 'chord-settings-toggle',
    title,
    summaryId,
    summaryText = '',
    bodyClass = 'chord-settings-body',
    bodyId = '',
    extraHeaderBadges = '',
    content = '',
}) {
    return `
        <div class="${drawerClass} collapsed" id="${drawerId}">
            <button type="button" class="${toggleClass}" id="${toggleId}" aria-expanded="false">
                <div class="chord-settings-toggle-left">
                    <span class="chord-settings-title">${title}</span>
                    <span class="chord-settings-summary" id="${summaryId}">${summaryText}</span>
                    ${extraHeaderBadges}
                </div>
                ${ICONS.chevronDown(16, 'chord-settings-chevron')}
            </button>
            <div class="${bodyClass}"${bodyId ? ` id="${bodyId}"` : ''}>
                ${content}
            </div>
        </div>
    `;
}
