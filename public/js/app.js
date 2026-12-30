import { mountAppHeader } from './components/AppHeader.js';
import { mountTabBar } from './components/TabBar.js';
import { renderControlsTab } from './components/ControlsTab.js';
import { renderPadsTab } from './components/PadsTab.js';
import { renderChordSequencerTab } from './components/ChordSequencerTab.js';
import { renderMcuConsoleTab } from './components/McuConsoleTab.js';
import { mountModalDialog } from './components/ModalDialog.js';
import { mountToast } from './ui/Toast.js';

import { ControllerStateModel } from './models/ControllerStateModel.js';
import { ControlSurfaceView } from './views/ControlSurfaceView.js';
import { ModalView } from './views/ModalView.js';
import { ChordSequencerModel } from './models/ChordSequencerModel.js';
import { ChordSequencerView } from './views/ChordSequencerView.js';
import { McuConsoleView } from './views/McuConsoleView.js';
import { MidiClientController } from './controllers/MidiClientController.js';
import { CustomSelectService } from './services/CustomSelectService.js';

function mountApplicationShell() {
    mountAppHeader(document.getElementById('appHeaderRoot'));
    mountTabBar(document.getElementById('appTabsRoot'));

    const workspaceEl = document.getElementById('workspaceScrollShell');
    if (workspaceEl) {
        workspaceEl.innerHTML = `
            ${renderChordSequencerTab()}
            <main class="workspace" id="mainWorkspace">
                ${renderControlsTab()}
                ${renderPadsTab()}
            </main>
            ${renderMcuConsoleTab()}
        `;
    }

    mountModalDialog(document.getElementById('appModalRoot'));
    mountToast(document.getElementById('appToastRoot'));
}

document.addEventListener('DOMContentLoaded', () => {
    mountApplicationShell();

    const model = new ControllerStateModel();
    const surfaceView = new ControlSurfaceView();
    const modalView = new ModalView();
    const chordModel = new ChordSequencerModel();
    const chordView = new ChordSequencerView();
    const mcuView = new McuConsoleView();

    const controller = new MidiClientController(
        model,
        surfaceView,
        modalView,
        chordModel,
        chordView,
        mcuView
    );
    controller.initialize();
    CustomSelectService.enhanceAllRemaining();

    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost')) {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
});
