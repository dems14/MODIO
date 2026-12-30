class AccordionManagerImpl {
    constructor() {
        this.activeAccordionId = null;
        this.entries = new Map();
    }

    register(id, { setOpen, isOpen, parentId = null }) {
        if (!id) return;
        this.entries.set(id, { setOpen, isOpen, parentId });
    }

    toggle(id) {
        const entry = this.entries.get(id);
        if (!entry) return false;
        const willOpen = !entry.isOpen();
        if (willOpen) {
            this.open(id);
        } else {
            this.close(id);
        }
        return willOpen;
    }

    open(id) {
        const next = this.entries.get(id);
        if (!next) return;

        // Collect ancestor chain of the target accordion so parent containers stay open
        const keepOpenIds = new Set([id]);
        let ancestorId = next.parentId;
        while (ancestorId) {
            keepOpenIds.add(ancestorId);
            ancestorId = this.entries.get(ancestorId)?.parentId || null;
        }

        this.entries.forEach((entry, entryId) => {
            if (!keepOpenIds.has(entryId) && entry.isOpen()) {
                entry.setOpen(false);
            }
        });

        keepOpenIds.forEach((openId) => {
            this.entries.get(openId)?.setOpen(true);
        });
        this.activeAccordionId = id;
    }

    close(id) {
        const entry = this.entries.get(id);
        if (entry) {
            entry.setOpen(false);
        }
        // Also collapse any child accordions when their parent closes
        this.entries.forEach((child, childId) => {
            if (child.parentId === id && child.isOpen()) {
                child.setOpen(false);
                if (this.activeAccordionId === childId) this.activeAccordionId = null;
            }
        });
        if (this.activeAccordionId === id) {
            this.activeAccordionId = entry?.parentId || null;
        }
    }

    closeAll() {
        this.entries.forEach((entry) => entry.setOpen(false));
        this.activeAccordionId = null;
    }
}

export const AccordionManager = new AccordionManagerImpl();
