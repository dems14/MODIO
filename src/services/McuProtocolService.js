'use strict';

const EventEmitter = require('events');

const MCU_DEVICE_IDS = new Set([0x14, 0x10, 0x11, 0x15]);

const MCU_BUTTONS = Object.freeze({
    assign_track: 40,
    assign_send: 41,
    assign_pan: 42,
    assign_plugin: 43,
    assign_eq: 44,
    assign_inst: 45,
    bank_left: 46,
    bank_right: 47,
    ch_left: 48,
    ch_right: 49,
    flip: 50,
    loop: 86,
    rewind: 91,
    ff: 92,
    stop: 93,
    play: 94,
    record: 95,
});

const LED_NOTE_TO_KEY = Object.freeze({
    40: 'assign_track',
    41: 'assign_send',
    42: 'assign_pan',
    43: 'assign_plugin',
    44: 'assign_eq',
    45: 'assign_inst',
    50: 'flip',
    86: 'loop',
    91: 'rewind',
    92: 'ff',
    93: 'stop',
    94: 'play',
    95: 'record',
});

class McuProtocolService extends EventEmitter {
    constructor(midiModel) {
        super();
        this.midiModel = midiModel;
        this.lcdChars = new Array(112).fill(' ');
        this.strips = Array.from({ length: 8 }, (_, idx) => ({
            index: idx,
            name: `CH ${idx + 1}`,
            valueText: '',
            fader: 0,
            vpotLed: 6,
            mute: false,
            solo: false,
            rec: false,
            select: false,
        }));
        this.leds = {
            assign_track: false,
            assign_send: false,
            assign_pan: true,
            assign_plugin: false,
            assign_eq: false,
            assign_inst: false,
            flip: false,
            loop: false,
            rewind: false,
            ff: false,
            stop: false,
            play: false,
            record: false,
        };
    }

    getStateSnapshot() {
        return {
            type: 'mcu_state',
            strips: this.strips.map((s) => ({ ...s })),
            leds: { ...this.leds },
        };
    }

    handleIncomingSysex(bytes) {
        if (!Array.isArray(bytes) || bytes.length < 7) return false;
        // Mackie / Logic Control SysEx header: F0 00 00 66 <deviceId> <cmd> ... F7
        if (bytes[0] !== 0xf0 || bytes[1] !== 0x00 || bytes[2] !== 0x00 || bytes[3] !== 0x66) {
            return false;
        }
        const deviceId = bytes[4];
        if (!MCU_DEVICE_IDS.has(deviceId)) return false;

        const command = bytes[5];

        // Device Query (0x00) -> reply with connection confirmation for GarageBand / Logic / Cubase
        if (command === 0x00) {
            this.midiModel?.sendMidiMessage({
                type: 'sysex',
                bytes: [0xf0, 0x00, 0x00, 0x66, deviceId, 0x03, 0x4d, 0x4f, 0x44, 0x49, 0x4f, 0x30, 0x31, 0xf7],
            });
            return true;
        }

        // LCD Display Update (0x12): F0 00 00 66 <id> 12 <offset> <ascii...> F7
        if (command === 0x12 && bytes.length >= 8) {
            const offset = bytes[6];
            const endIdx = bytes[bytes.length - 1] === 0xf7 ? bytes.length - 1 : bytes.length;
            for (let i = 7; i < endIdx; i++) {
                const pos = offset + (i - 7);
                if (pos >= 0 && pos < 112) {
                    const code = bytes[i];
                    this.lcdChars[pos] = code >= 32 && code <= 126 ? String.fromCharCode(code) : ' ';
                }
            }
            this.#refreshLcdLabels();
            this.emit('mcu:state', this.getStateSnapshot());
            return true;
        }

        return false;
    }

    handleIncomingPitch(msg) {
        if (!msg || typeof msg.channel !== 'number' || msg.channel < 0 || msg.channel > 7) return false;
        const clamped = Math.max(0, Math.min(16383, Math.round(msg.value || 0)));
        if (this.strips[msg.channel].fader === clamped) return false;
        this.strips[msg.channel].fader = clamped;
        this.emit('mcu:strip_update', {
            type: 'mcu_strip_update',
            strip: { ...this.strips[msg.channel] },
        });
        return true;
    }

    handleIncomingCc(msg) {
        if (!msg || msg.channel !== 0) return false;
        // V-Pot LED Rings: CC 48..55 (0x30..0x37)
        if (msg.cc >= 48 && msg.cc <= 55) {
            const idx = msg.cc - 48;
            const ringPos = msg.value & 0x0f; // 0..11
            if (this.strips[idx].vpotLed !== ringPos) {
                this.strips[idx].vpotLed = ringPos;
                this.emit('mcu:strip_update', {
                    type: 'mcu_strip_update',
                    strip: { ...this.strips[idx] },
                });
            }
            return true;
        }
        return false;
    }

    handleIncomingNote(msg) {
        if (!msg || msg.channel !== 0) return false;
        const note = msg.note;
        const isOn = msg.type === 'noteon' && (msg.velocity ?? 0) > 0;

        if (note >= 0 && note <= 7) {
            this.strips[note].rec = isOn;
            this.emit('mcu:strip_update', { type: 'mcu_strip_update', strip: { ...this.strips[note] } });
            return true;
        }
        if (note >= 8 && note <= 15) {
            const idx = note - 8;
            this.strips[idx].solo = isOn;
            this.emit('mcu:strip_update', { type: 'mcu_strip_update', strip: { ...this.strips[idx] } });
            return true;
        }
        if (note >= 16 && note <= 23) {
            const idx = note - 16;
            this.strips[idx].mute = isOn;
            this.emit('mcu:strip_update', { type: 'mcu_strip_update', strip: { ...this.strips[idx] } });
            return true;
        }
        if (note >= 24 && note <= 31) {
            const idx = note - 24;
            this.strips[idx].select = isOn;
            this.emit('mcu:strip_update', { type: 'mcu_strip_update', strip: { ...this.strips[idx] } });
            return true;
        }

        const ledKey = LED_NOTE_TO_KEY[note];
        if (ledKey) {
            this.leds[ledKey] = isOn;
            this.emit('mcu:leds', { type: 'mcu_leds', leds: { ...this.leds } });
            return true;
        }
        return false;
    }

    handleClientAction(payload) {
        if (!payload || typeof payload !== 'object') return false;

        switch (payload.type) {
            case 'mcu_fader': {
                const idx = Math.max(0, Math.min(7, Math.round(Number(payload.strip) || 0)));
                const value = Math.max(0, Math.min(16383, Math.round(Number(payload.value) || 0)));
                this.strips[idx].fader = value;
                this.midiModel?.sendMidiMessage({ type: 'pitch', channel: idx, value });
                return true;
            }

            case 'mcu_fader_touch': {
                const idx = Math.max(0, Math.min(7, Math.round(Number(payload.strip) || 0)));
                const touched = Boolean(payload.touched);
                this.midiModel?.sendMidiMessage({
                    type: 'noteon',
                    channel: 0,
                    note: 104 + idx,
                    velocity: touched ? 127 : 0,
                });
                return true;
            }

            case 'mcu_vpot': {
                const idx = Math.max(0, Math.min(7, Math.round(Number(payload.strip) || 0)));
                const rawDelta = Math.round(Number(payload.delta) || 0);
                if (rawDelta === 0) return true;
                const steps = Math.max(1, Math.min(15, Math.abs(rawDelta)));
                const ccVal = rawDelta > 0 ? steps : 64 + steps;
                this.midiModel?.sendMidiMessage({
                    type: 'cc',
                    channel: 0,
                    cc: 16 + idx,
                    value: ccVal,
                });
                return true;
            }

            case 'mcu_strip_btn': {
                const idx = Math.max(0, Math.min(7, Math.round(Number(payload.strip) || 0)));
                const baseMap = { rec: 0, solo: 8, mute: 16, select: 24, vpot_push: 32 };
                const base = baseMap[payload.control];
                if (base === undefined) return false;
                const note = base + idx;
                this.midiModel?.sendMidiMessage({ type: 'noteon', channel: 0, note, velocity: 127 });
                this.midiModel?.sendMidiMessage({ type: 'noteon', channel: 0, note, velocity: 0 });
                return true;
            }

            case 'mcu_button': {
                const note = MCU_BUTTONS[payload.button];
                if (note === undefined) return false;
                this.midiModel?.sendMidiMessage({ type: 'noteon', channel: 0, note, velocity: 127 });
                this.midiModel?.sendMidiMessage({ type: 'noteon', channel: 0, note, velocity: 0 });
                return true;
            }

            default:
                return false;
        }
    }

    #refreshLcdLabels() {
        for (let i = 0; i < 8; i++) {
            const top = this.lcdChars.slice(i * 7, i * 7 + 7).join('').trim();
            const bottom = this.lcdChars.slice(56 + i * 7, 56 + i * 7 + 7).join('').trim();
            this.strips[i].name = top || `CH ${i + 1}`;
            this.strips[i].valueText = bottom;
        }
    }
}

module.exports = McuProtocolService;
