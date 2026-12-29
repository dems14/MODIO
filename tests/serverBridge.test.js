'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('events');

const MidiHardwareModel = require('../src/models/MidiHardwareModel');
const SocketBridgeController = require('../src/controllers/SocketBridgeController');

test('MidiHardwareModel computes 120 BPM from 24-PPQN clock pulses', () => {
    const hw = new MidiHardwareModel('NO_OUT', 'NO_IN');
    const bpms = [];
    hw.on('daw:clock_bpm', (msg) => bpms.push(msg.bpm));

    // At 120 BPM, 1 quarter = 500ms -> 24 pulses = 500/24 ms per pulse
    const pulseStepMs = 500 / 24;
    for (let i = 0; i < 25; i++) {
        hw.handleIncomingClockPulse(1000 + i * pulseStepMs);
    }

    assert.equal(bpms.length, 1);
    assert.equal(bpms[0], 120);
    hw.close();
});

test('SocketBridgeController syncs peer state and enforces optional PIN', () => {
    const fakeWss = new EventEmitter();
    fakeWss.clients = new Set();
    const fakeMidi = Object.assign(new EventEmitter(), {
        getStatus: () => ({ type: 'midi_status', connected: true, availableOutputs: [], availableInputs: [] }),
        sendMidiMessage: () => {},
        selectPorts: () => true,
    });

    const controller = new SocketBridgeController(fakeWss, fakeMidi, { pin: '4242' });
    controller.initialize();

    const makeClient = (url) => {
        const c = Object.assign(new EventEmitter(), {
            readyState: 1,
            received: [],
            closedCode: null,
            send(data) { this.received.push(JSON.parse(data)); },
            close(code) { this.closedCode = code; this.readyState = 3; },
        });
        fakeWss.clients.add(c);
        fakeWss.emit('connection', c, { url, socket: { remoteAddress: '127.0.0.1' } });
        return c;
    };

    const rejected = makeClient('/?pin=0000');
    assert.equal(rejected.closedCode, 4001);

    const clientA = makeClient('/?pin=4242');
    const clientB = makeClient('/?pin=4242');
    assert.equal(clientA.closedCode, null);

    clientA.emit('message', Buffer.from(JSON.stringify({ type: 'cc', cc: 74, value: 88, channel: 0 })));
    assert.ok(clientB.received.some((m) => m.type === 'cc' && m.cc === 74 && m.value === 88));

    const clientC = makeClient('/?pin=4242');
    const snap = clientC.received.find((m) => m.type === 'state_sync');
    assert.ok(snap && snap.cc.some((e) => e.cc === 74 && e.value === 88));
});

test('SocketBridgeController releases stuck notes and sustain on disconnect & handles panic', () => {
    const fakeWss = new EventEmitter();
    fakeWss.clients = new Set();
    const sentToMidi = [];
    let panicCalls = 0;
    const fakeMidi = Object.assign(new EventEmitter(), {
        getStatus: () => ({ type: 'midi_status', connected: true, availableOutputs: [], availableInputs: [] }),
        sendMidiMessage: (p) => sentToMidi.push(p),
        sendAllNotesOff: () => { panicCalls++; },
        selectPorts: () => true,
    });

    const controller = new SocketBridgeController(fakeWss, fakeMidi);
    controller.initialize();

    const ws = Object.assign(new EventEmitter(), {
        readyState: 1,
        send() {},
        close() {},
    });
    fakeWss.clients.add(ws);
    fakeWss.emit('connection', ws, { url: '/', socket: { remoteAddress: '127.0.0.1' } });

    ws.emit('message', Buffer.from(JSON.stringify({ type: 'noteon', note: 60, velocity: 110, channel: 0 })));
    ws.emit('message', Buffer.from(JSON.stringify({ type: 'cc', cc: 64, value: 127, channel: 0 })));
    ws.emit('close');

    assert.ok(sentToMidi.some((m) => m.type === 'noteoff' && m.note === 60 && m.channel === 0));
    assert.ok(sentToMidi.some((m) => m.type === 'cc' && m.cc === 64 && m.value === 0 && m.channel === 0));

    const ws2 = Object.assign(new EventEmitter(), { readyState: 1, send() {}, close() {} });
    fakeWss.clients.add(ws2);
    fakeWss.emit('connection', ws2, { url: '/', socket: { remoteAddress: '127.0.0.1' } });
    ws2.emit('message', Buffer.from(JSON.stringify({ type: 'panic', allChannels: true, channel: 0 })));
    assert.equal(panicCalls, 1);
});
