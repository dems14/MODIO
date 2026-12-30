'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const McuProtocolService = require('../src/services/McuProtocolService');

function ascii(str) {
    return Array.from(str).map((c) => c.charCodeAt(0));
}

test('McuProtocolService decodes Mackie (0x14) and Logic/GarageBand (0x10) LCD SysEx', () => {
    const sent = [];
    const mcu = new McuProtocolService({ sendMidiMessage: (m) => sent.push(m) });

    // Top row strip 0 = "Cutoff ", strip 1 = "Reso   " (device ID 0x14)
    const topSysEx = [0xf0, 0x00, 0x00, 0x66, 0x14, 0x12, 0x00, ...ascii('Cutoff Reso   '), 0xf7];
    assert.equal(mcu.handleIncomingSysex(topSysEx), true);
    assert.equal(mcu.strips[0].name, 'Cutoff');
    assert.equal(mcu.strips[1].name, 'Reso');

    // Bottom row strip 0 = "1.4kHz " (device ID 0x10 for GarageBand/Logic)
    const botSysEx = [0xf0, 0x00, 0x00, 0x66, 0x10, 0x12, 56, ...ascii('1.4kHz '), 0xf7];
    assert.equal(mcu.handleIncomingSysex(botSysEx), true);
    assert.equal(mcu.strips[0].valueText, '1.4kHz');

    // Device query handshake replies with SysEx confirmation
    assert.equal(mcu.handleIncomingSysex([0xf0, 0x00, 0x00, 0x66, 0x10, 0x00, 0xf7]), true);
    assert.equal(sent[0].type, 'sysex');
    assert.equal(sent[0].bytes[4], 0x10);
    assert.equal(sent[0].bytes[5], 0x03);
});

test('McuProtocolService encodes V-Pot relative ticks, 14-bit faders, and Plug-In mode buttons', () => {
    const sent = [];
    const mcu = new McuProtocolService({ sendMidiMessage: (m) => sent.push(m) });

    mcu.handleClientAction({ type: 'mcu_vpot', strip: 2, delta: 3 });
    mcu.handleClientAction({ type: 'mcu_vpot', strip: 2, delta: -4 });
    mcu.handleClientAction({ type: 'mcu_fader_touch', strip: 0, touched: true });
    mcu.handleClientAction({ type: 'mcu_fader', strip: 0, value: 12000 });
    mcu.handleClientAction({ type: 'mcu_button', button: 'assign_plugin' });

    assert.deepEqual(sent[0], { type: 'cc', channel: 0, cc: 18, value: 3 });
    assert.deepEqual(sent[1], { type: 'cc', channel: 0, cc: 18, value: 68 });
    assert.deepEqual(sent[2], { type: 'noteon', channel: 0, note: 104, velocity: 127 });
    assert.deepEqual(sent[3], { type: 'pitch', channel: 0, value: 12000 });
    assert.deepEqual(sent[4], { type: 'noteon', channel: 0, note: 43, velocity: 127 });
    assert.deepEqual(sent[5], { type: 'noteon', channel: 0, note: 43, velocity: 0 });
});

test('McuProtocolService updates strip LEDs, V-Pot rings, and faders from DAW feedback', () => {
    const mcu = new McuProtocolService({ sendMidiMessage: () => {} });

    mcu.handleIncomingPitch({ channel: 3, value: 9500 });
    mcu.handleIncomingCc({ channel: 0, cc: 51, value: 0x28 }); // strip 3, ring pos 8
    mcu.handleIncomingNote({ channel: 0, type: 'noteon', note: 19, velocity: 127 }); // mute strip 3
    mcu.handleIncomingNote({ channel: 0, type: 'noteon', note: 43, velocity: 127 }); // Plug-In LED ON

    assert.equal(mcu.strips[3].fader, 9500);
    assert.equal(mcu.strips[3].vpotLed, 8);
    assert.equal(mcu.strips[3].mute, true);
    assert.equal(mcu.leds.assign_plugin, true);
});
