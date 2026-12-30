export function renderOverflowMenu({
    wrapClass = 'overflow-menu-wrap',
    btnId,
    btnClass = 'icon-btn',
    btnTitle = 'More actions',
    btnAriaLabel = 'More actions',
    btnContent,
    menuId,
    menuClass = 'overflow-menu',
    itemsHtml = '',
}) {
    return `
        <div class="${wrapClass}">
            <button type="button" id="${btnId}" class="${btnClass}" title="${btnTitle}" aria-label="${btnAriaLabel}" aria-haspopup="menu" aria-expanded="false">
                ${btnContent}
            </button>
            <div class="${menuClass}" id="${menuId}" role="menu" aria-hidden="true">
                ${itemsHtml}
            </div>
        </div>
    `;
}
