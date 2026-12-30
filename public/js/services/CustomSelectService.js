const CHECK_SVG =
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';

const CHEVRON_SVG =
    '<svg class="custom-select-chevron" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>';

const instances = new Set();
let globalListenersBound = false;

function closeAllMenus(except = null) {
    instances.forEach((inst) => {
        if (inst !== except) inst.close();
    });
    document.querySelectorAll('.custom-select-menu.open, .overflow-menu.open').forEach((menu) => {
        if (except && menu === except.menuEl) return;
        menu.classList.remove('open');
        menu.setAttribute('aria-hidden', 'true');
        const wrap = menu.parentElement;
        const trigger = wrap?.querySelector('[aria-expanded="true"]');
        if (trigger) trigger.setAttribute('aria-expanded', 'false');
    });
}

function ensureGlobalListeners() {
    if (globalListenersBound) return;
    globalListenersBound = true;

    document.addEventListener('click', (e) => {
        let clickedAny = false;
        instances.forEach((inst) => {
            if (inst.wrapEl.contains(e.target)) clickedAny = true;
        });
        if (!clickedAny) closeAllMenus();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeAllMenus();
    });
}

export class CustomSelectInstance {
    constructor(selectEl, { compact = false, alignRight = false, openUpward = false, extraTriggerClass = '' } = {}) {
        this.selectEl = selectEl;
        this.compact = compact;
        this.alignRight = alignRight;
        this.openUpward = openUpward;

        ensureGlobalListeners();

        this.wrapEl = document.createElement('div');
        this.wrapEl.className = `custom-select-wrap${compact ? ' is-compact' : ''}`;

        const parent = selectEl.parentNode;
        parent.insertBefore(this.wrapEl, selectEl);
        this.wrapEl.appendChild(selectEl);

        selectEl.classList.add('sr-only-select');
        selectEl.tabIndex = -1;

        this.triggerBtn = document.createElement('button');
        this.triggerBtn.type = 'button';
        this.triggerBtn.className = `custom-select-trigger${compact ? ' is-compact' : ''}${extraTriggerClass ? ` ${extraTriggerClass}` : ''}`;
        this.triggerBtn.setAttribute('aria-haspopup', 'listbox');
        this.triggerBtn.setAttribute('aria-expanded', 'false');
        const ariaLabel = selectEl.getAttribute('aria-label') || selectEl.title || '';
        if (ariaLabel) this.triggerBtn.setAttribute('aria-label', ariaLabel);

        this.labelSpan = document.createElement('span');
        this.labelSpan.className = 'custom-select-label';
        this.triggerBtn.appendChild(this.labelSpan);
        this.triggerBtn.insertAdjacentHTML('beforeend', CHEVRON_SVG);

        this.menuEl = document.createElement('div');
        this.menuEl.className = `custom-select-menu${alignRight ? ' align-right' : ''}${openUpward ? ' open-upward' : ''}`;
        this.menuEl.setAttribute('role', 'listbox');
        this.menuEl.setAttribute('aria-hidden', 'true');

        this.wrapEl.appendChild(this.triggerBtn);
        this.wrapEl.appendChild(this.menuEl);

        this.triggerBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const willOpen = !this.menuEl.classList.contains('open');
            closeAllMenus(willOpen ? this : null);
            this.menuEl.classList.toggle('open', willOpen);
            this.menuEl.setAttribute('aria-hidden', String(!willOpen));
            this.triggerBtn.setAttribute('aria-expanded', String(willOpen));
        });

        selectEl.addEventListener('change', () => this.syncFromSelect());

        this.observer = new MutationObserver(() => this.syncFromSelect());
        this.observer.observe(selectEl, { childList: true, subtree: true, attributes: true });

        instances.add(this);
        this.syncFromSelect();
    }

    close() {
        this.menuEl.classList.remove('open');
        this.menuEl.setAttribute('aria-hidden', 'true');
        this.triggerBtn.setAttribute('aria-expanded', 'false');
    }

    syncFromSelect() {
        const options = Array.from(this.selectEl.options);
        const activeVal = this.selectEl.value;
        const selectedOpt = options.find((o) => o.value === activeVal) || options[0];
        this.labelSpan.textContent = selectedOpt ? selectedOpt.textContent : '';

        this.menuEl.innerHTML = '';
        options.forEach((opt) => {
            const isSelected = opt.value === activeVal;
            const item = document.createElement('button');
            item.type = 'button';
            item.className = `custom-select-option${isSelected ? ' selected' : ''}`;
            item.setAttribute('role', 'option');
            item.setAttribute('aria-selected', String(isSelected));

            const textSpan = document.createElement('span');
            textSpan.textContent = opt.textContent;
            item.appendChild(textSpan);

            const checkSpan = document.createElement('span');
            checkSpan.className = 'custom-select-check';
            checkSpan.innerHTML = CHECK_SVG;
            item.appendChild(checkSpan);

            item.addEventListener('click', (e) => {
                e.stopPropagation();
                if (this.selectEl.value !== opt.value) {
                    this.selectEl.value = opt.value;
                    this.selectEl.dispatchEvent(new Event('change', { bubbles: true }));
                }
                this.syncFromSelect();
                this.close();
            });

            this.menuEl.appendChild(item);
        });
    }
}

export class CustomSelectService {
    static enhance(selectEl, options = {}) {
        if (!selectEl || selectEl._customSelectInstance) {
            selectEl?._customSelectInstance?.syncFromSelect();
            return selectEl?._customSelectInstance || null;
        }
        const inst = new CustomSelectInstance(selectEl, options);
        selectEl._customSelectInstance = inst;
        return inst;
    }

    static enhanceAllRemaining() {
        const targets = [
            { id: 'chordRecModeSelect', opts: { compact: true, extraTriggerClass: 'chord-pill-trigger' } },
            { id: 'timeSigDenominator', opts: { compact: true, extraTriggerClass: 'time-sig-denom-trigger' } },
            { id: 'barsPerChordSelect', opts: { compact: true, extraTriggerClass: 'chord-compact-trigger' } },
            { id: 'chordOctaveSelect', opts: { compact: true, alignRight: true, extraTriggerClass: 'chord-compact-trigger' } },
            { id: 'chordDynamicsSelect', opts: { compact: true, extraTriggerClass: 'chord-compact-trigger dynamics-trigger' } },
            { id: 'noteRepeatSelect', opts: { compact: true, alignRight: true, openUpward: true, extraTriggerClass: 'chord-compact-trigger' } },
            { id: 'modalOutPortSelect', opts: { extraTriggerClass: 'modal-select-trigger' } },
            { id: 'modalInPortSelect', opts: { extraTriggerClass: 'modal-select-trigger' } },
        ];
        targets.forEach(({ id, opts }) => {
            const el = document.getElementById(id);
            if (el) CustomSelectService.enhance(el, opts);
        });
    }

    static syncById(id) {
        const el = document.getElementById(id);
        el?._customSelectInstance?.syncFromSelect();
    }
}
