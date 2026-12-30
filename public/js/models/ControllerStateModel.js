const STORAGE_KEY = 'wifi_midi_custom_map_v2';
const BANKS_STORAGE_KEY = 'wifi_midi_banks_v1';
const CHANNEL_STORAGE_KEY = 'wifi_midi_selected_channel_v1';
const TAB_STORAGE_KEY = 'wifi_midi_active_tab_v1';
const PAD_VEL_STORAGE_KEY = 'wifi_midi_pad_vel_mode_v1';
const VALID_TABS = Object.freeze(['controls', 'pads', 'chords', 'mcu']);
const VALID_REPEAT_RATES = Object.freeze(['off', '1/8', '1/16', '1/16T', '1/32']);
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const DEFAULT_XY = Object.freeze({
    xCc: 74,
    xName: 'Cutoff',
    yCc: 71,
    yName: 'Resonance',
});

const DEFAULT_MOD = Object.freeze({
    cc: 1,
    name: 'MOD',
});

const DEFAULT_MAP = Object.freeze({
    knobs: [16, 17, 18, 19, 20, 21, 22, 23],
    knobNames: ['K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7', 'K8'],
    faders: [1, 2, 3, 4, 5, 6, 7, 8],
    faderNames: ['Fader 1', 'Fader 2', 'Fader 3', 'Fader 4', 'Fader 5', 'Fader 6', 'Fader 7', 'Fader 8'],
    switches: [24, 25, 26, 27, 28, 29, 30, 31],
    switchNames: ['SW 1', 'SW 2', 'SW 3', 'SW 4', 'SW 5', 'SW 6', 'SW 7', 'SW 8'],
    pads: [36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51],
    padNames: Array.from({ length: 16 }, (_, idx) => `PAD ${idx + 1}`),
    xy: { ...DEFAULT_XY },
    mod: { ...DEFAULT_MOD },
});

const STARTER_BANKS = [
    {
        id: 'kontakt_orch',
        name: 'Orchestral / Kontakt',
        map: {
            ...DEFAULT_MAP,
            knobs: [1, 11, 21, 2, 74, 71, 91, 93],
            knobNames: ['Dynamics', 'Expression', 'Vibrato', 'Breath', 'Cutoff', 'Resonance', 'Reverb', 'Chorus'],
            faders: [1, 11, 21, 7, 10, 74, 91, 93],
            faderNames: ['Mod CC1', 'Expr CC11', 'Vib CC21', 'Volume', 'Pan', 'Filter', 'Reverb', 'Chorus'],
            xy: { xCc: 1, xName: 'Dynamics', yCc: 11, yName: 'Expression' },
        },
    },
    {
        id: 'mixer_8ch',
        name: '8-Ch DAW Mixer',
        map: {
            ...DEFAULT_MAP,
            knobs: [10, 11, 12, 13, 14, 15, 16, 17],
            knobNames: ['Pan 1', 'Pan 2', 'Pan 3', 'Pan 4', 'Pan 5', 'Pan 6', 'Pan 7', 'Pan 8'],
            faders: [70, 71, 72, 73, 74, 75, 76, 77],
            faderNames: ['Ch 1', 'Ch 2', 'Ch 3', 'Ch 4', 'Ch 5', 'Ch 6', 'Ch 7', 'Master'],
            switches: [80, 81, 82, 83, 84, 85, 86, 87],
            switchNames: ['Mute 1', 'Mute 2', 'Mute 3', 'Mute 4', 'Mute 5', 'Mute 6', 'Mute 7', 'Mute 8'],
            xy: { xCc: 74, xName: 'Master Cut', yCc: 91, yName: 'Send Rev' },
        },
    },
];

function normalizeMap(raw = {}) {
    const safeArr = (arr, fallback, len) =>
        Array.isArray(arr) && arr.length === len ? [...arr] : [...fallback];
    const rawXy = raw && typeof raw.xy === 'object' && raw.xy !== null ? raw.xy : {};
    const rawMod = raw && typeof raw.mod === 'object' && raw.mod !== null ? raw.mod : {};
    return {
        knobs: safeArr(raw.knobs, DEFAULT_MAP.knobs, 8),
        knobNames: safeArr(raw.knobNames, DEFAULT_MAP.knobNames, 8),
        faders: safeArr(raw.faders, DEFAULT_MAP.faders, 8),
        faderNames: safeArr(raw.faderNames, DEFAULT_MAP.faderNames, 8),
        switches: safeArr(raw.switches, DEFAULT_MAP.switches, 8),
        switchNames: safeArr(raw.switchNames, DEFAULT_MAP.switchNames, 8),
        pads: safeArr(raw.pads, DEFAULT_MAP.pads, 16),
        padNames: safeArr(raw.padNames, DEFAULT_MAP.padNames, 16),
        xy: {
            xCc: Number.isInteger(rawXy.xCc) ? Math.max(0, Math.min(127, rawXy.xCc)) : DEFAULT_XY.xCc,
            xName: typeof rawXy.xName === 'string' && rawXy.xName.trim() ? rawXy.xName.trim() : DEFAULT_XY.xName,
            yCc: Number.isInteger(rawXy.yCc) ? Math.max(0, Math.min(127, rawXy.yCc)) : DEFAULT_XY.yCc,
            yName: typeof rawXy.yName === 'string' && rawXy.yName.trim() ? rawXy.yName.trim() : DEFAULT_XY.yName,
        },
        mod: {
            cc: Number.isInteger(rawMod.cc) ? Math.max(0, Math.min(127, rawMod.cc)) : DEFAULT_MOD.cc,
            name: typeof rawMod.name === 'string' && rawMod.name.trim() ? rawMod.name.trim() : DEFAULT_MOD.name,
        },
    };
}

export class ControllerStateModel {
    constructor() {
        this.midiChannel = this.#loadChannelFromStorage();
        this.activeTab = this.#loadTabFromStorage();
        this.padVelocityMode = this.#loadPadVelocityMode();
        this.noteRepeatRate = 'off';
        this.isEditMode = false;
        this.isSustainOn = false;
        this.sustainedPads = new Set();

        const bankState = this.#loadBanksFromStorage();
        this.banks = bankState.banks;
        this.activeBankId = bankState.activeBankId;
        this.map = this.#getActiveBank().map;

        this.knobValues = new Array(8).fill(64);
        this.faderValues = new Array(8).fill(0);
        this.switchValues = new Array(8).fill(false);
        this.pitchBendValue = 8192;
        this.modWheelValue = 0;
        this.xyValues = { x: 64, y: 64 };
    }

    static formatNoteName(noteNumber) {
        const name = NOTE_NAMES[noteNumber % 12];
        const octave = Math.floor(noteNumber / 12) - 1;
        return `${name}${octave}`;
    }

    #loadChannelFromStorage() {
        const saved = parseInt(localStorage.getItem(CHANNEL_STORAGE_KEY), 10);
        return !Number.isNaN(saved) && saved >= 0 && saved <= 15 ? saved : 0;
    }

    #loadTabFromStorage() {
        const saved = localStorage.getItem(TAB_STORAGE_KEY);
        return VALID_TABS.includes(saved) ? saved : 'controls';
    }

    #loadPadVelocityMode() {
        const saved = localStorage.getItem(PAD_VEL_STORAGE_KEY);
        return saved === 'fixed' ? 'fixed' : 'dynamic';
    }

    setPadVelocityMode(mode) {
        this.padVelocityMode = mode === 'fixed' ? 'fixed' : 'dynamic';
        localStorage.setItem(PAD_VEL_STORAGE_KEY, this.padVelocityMode);
    }

    setNoteRepeatRate(rate) {
        this.noteRepeatRate = VALID_REPEAT_RATES.includes(rate) ? rate : 'off';
    }

    setMidiChannel(channelIndex) {
        const clamped = Math.max(0, Math.min(15, Number(channelIndex) || 0));
        this.midiChannel = clamped;
        localStorage.setItem(CHANNEL_STORAGE_KEY, String(clamped));
    }

    setActiveTab(tabName) {
        if (!VALID_TABS.includes(tabName)) return;
        this.activeTab = tabName;
        localStorage.setItem(TAB_STORAGE_KEY, tabName);
    }

    setSustain(isOn) {
        this.isSustainOn = Boolean(isOn);
        if (!this.isSustainOn) {
            this.sustainedPads.clear();
        }
    }

    #loadLegacyMap() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            return normalizeMap(raw ? JSON.parse(raw) : {});
        } catch {
            return normalizeMap(DEFAULT_MAP);
        }
    }

    #loadBanksFromStorage() {
        try {
            const raw = localStorage.getItem(BANKS_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed.banks) && parsed.banks.length > 0) {
                    const banks = parsed.banks.map((b, idx) => ({
                        id: typeof b.id === 'string' && b.id ? b.id : `bank_${idx}`,
                        name: typeof b.name === 'string' && b.name.trim() ? b.name.trim() : `Bank ${idx + 1}`,
                        map: normalizeMap(b.map),
                    }));
                    const activeBankId = banks.some((b) => b.id === parsed.activeBankId)
                        ? parsed.activeBankId
                        : banks[0].id;
                    return { banks, activeBankId };
                }
            }
        } catch {
            // Fall through to seed banks
        }

        const seeded = [
            { id: 'default', name: 'Default', map: this.#loadLegacyMap() },
            ...STARTER_BANKS.map((b) => ({ id: b.id, name: b.name, map: normalizeMap(b.map) })),
        ];
        return { banks: seeded, activeBankId: 'default' };
    }

    #getActiveBank() {
        return this.banks.find((b) => b.id === this.activeBankId) || this.banks[0];
    }

    selectBank(bankId) {
        const found = this.banks.find((b) => b.id === bankId);
        if (!found) return false;
        this.activeBankId = found.id;
        this.map = found.map;
        this.save();
        return true;
    }

    saveAsNewBank(name) {
        const cleanName = String(name || '').trim().slice(0, 32);
        if (!cleanName) return null;
        const id = `bank_${Date.now().toString(36)}`;
        const clonedMap = normalizeMap(structuredClone(this.map));
        const bank = { id, name: cleanName, map: clonedMap };
        this.banks.push(bank);
        this.activeBankId = id;
        this.map = bank.map;
        this.save();
        return bank;
    }

    deleteActiveBank() {
        if (this.banks.length <= 1) return false;
        this.banks = this.banks.filter((b) => b.id !== this.activeBankId);
        this.activeBankId = this.banks[0].id;
        this.map = this.banks[0].map;
        this.save();
        return true;
    }

    exportBanksJson() {
        return JSON.stringify(
            {
                version: 1,
                activeBankId: this.activeBankId,
                banks: this.banks,
            },
            null,
            2
        );
    }

    importBanksJson(jsonText) {
        const parsed = JSON.parse(jsonText);
        let importedBanks = [];
        if (Array.isArray(parsed?.banks)) {
            importedBanks = parsed.banks;
        } else if (parsed && Array.isArray(parsed.knobs)) {
            importedBanks = [{ id: `imported_${Date.now().toString(36)}`, name: 'Imported Map', map: parsed }];
        } else {
            throw new Error('Invalid MODIO bank JSON file.');
        }

        const sanitized = importedBanks
            .filter((b) => b && typeof b === 'object')
            .map((b, idx) => ({
                id: typeof b.id === 'string' && b.id ? b.id : `imp_${Date.now().toString(36)}_${idx}`,
                name: typeof b.name === 'string' && b.name.trim() ? b.name.trim().slice(0, 32) : `Imported ${idx + 1}`,
                map: normalizeMap(b.map),
            }));

        if (!sanitized.length) {
            throw new Error('No valid banks found in JSON file.');
        }

        this.banks = sanitized;
        this.activeBankId = sanitized.some((b) => b.id === parsed.activeBankId)
            ? parsed.activeBankId
            : sanitized[0].id;
        this.map = this.#getActiveBank().map;
        this.save();
        return this.banks;
    }

    save() {
        const activeBank = this.#getActiveBank();
        activeBank.map = this.map;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.map));
        localStorage.setItem(
            BANKS_STORAGE_KEY,
            JSON.stringify({
                activeBankId: this.activeBankId,
                banks: this.banks,
            })
        );
    }

    reset() {
        const activeBank = this.#getActiveBank();
        activeBank.map = normalizeMap(DEFAULT_MAP);
        this.map = activeBank.map;
        this.switchValues.fill(false);
        this.save();
    }

    updateControlConfig(type, index, name, midiNumber) {
        if (type === 'knob') {
            this.map.knobNames[index] = name;
            this.map.knobs[index] = midiNumber;
        } else if (type === 'fader') {
            this.map.faderNames[index] = name;
            this.map.faders[index] = midiNumber;
        } else if (type === 'switch') {
            this.map.switchNames[index] = name;
            this.map.switches[index] = midiNumber;
        } else if (type === 'pad') {
            this.map.padNames[index] = name;
            this.map.pads[index] = midiNumber;
        } else if (type === 'xy_x') {
            this.map.xy.xName = name;
            this.map.xy.xCc = midiNumber;
        } else if (type === 'xy_y') {
            this.map.xy.yName = name;
            this.map.xy.yCc = midiNumber;
        } else if (type === 'mod') {
            this.map.mod.name = name;
            this.map.mod.cc = midiNumber;
        }
        this.save();
    }
}