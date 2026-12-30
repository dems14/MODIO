export function mountToast(rootEl) {
    if (!rootEl) return;
    rootEl.innerHTML = `
        <div class="fs-toast" id="fullscreenToast" role="status" aria-live="polite" aria-hidden="true">
            <span class="fs-toast-icon" id="toastIcon" aria-hidden="true"></span>
            <span id="toastMessage">Fullscreen active — tap MODIO logo to exit</span>
        </div>
    `;
}
