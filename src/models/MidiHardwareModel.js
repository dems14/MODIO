'use strict';

const EventEmitter = require('events');
const easymidi = require('easymidi');

class MidiHardwareModel extends EventEmitter {
    constructor(outPortName, inPortName) {
        super();
        this.outPortName = outPortName;
        this.inPortName = inPortName || outPortName;
        this.midiOut = null;
        this.midiIn = null;
        this.isConnected = false;
        this.activeOutPort = null;
        this.activeInPort = null;
        this.lastError = null;
        this.retryTimer = null;
        this.clockTimestamps = [];
        this.lastEmittedBpm = null;
    }

    listPorts() {
        try {
            return {
                outputs: easymidi.getOutputs(),
                inputs: easymidi.getInputs(),
            };
        } catch {
            return { outputs: [], inputs: [] };
        }
    }

    getStatus() {
        const { outputs, inputs } = this.listPorts();
        return {
            type: 'midi_status',
            connected: this.isConnected,
            outPort: this.activeOutPort,
            inPort: this.activeInPort,
            availableOutputs: outputs,
            availableInputs: inputs,
            error: this.lastError,
        };
    }

    selectPorts(outPortName, inPortName) {
        this.#stopRetryLoop();
        if (this.midiOut) {
            this.midiOut.close();
            this.midiOut = null;
        }
        if (this.midiIn) {
            this.midiIn.close();
            this.midiIn = null;
        }
        this.isConnected = false;
        this.activeOutPort = null;
        this.activeInPort = null;
        this.lastError = null;

        if (outPortName) this.outPortName = String(outPortName);
        if (inPortName) this.inPortName = String(inPortName);

        const connected = this.#tryConnect();
        if (!connected) {
            this.#startRetryLoop(5000);
        }
        return connected;
    }

    initialize({ retryIntervalMs = 5000 } = {}) {
        const connected = this.#tryConnect();
        if (!connected && retryIntervalMs > 0) {
            this.#startRetryLoop(retryIntervalMs);
        }
        return connected;
    }

    #tryConnect() {
        if (this.isConnected) return true;
        try {
            if (process.platform === 'win32') {
                this.#initializeWindowsPorts();
            } else {
                this.#initializeUnixVirtualPorts();
            }
            this.#bindIncomingEvents();
            this.isConnected = true;
            this.lastError = null;
            this.#stopRetryLoop();
            this.emit('midi:status', this.getStatus());
            return true;
        } catch (err) {
            const changed = this.lastError !== err.message || this.isConnected;
            this.isConnected = false;
            this.lastError = err.message;
            if (changed) {
                console.warn(`[MIDI Model Warning] ${err.message} (will retry automatically)`);
                this.emit('midi:status', this.getStatus());
            }
            return false;
        }
    }

    #startRetryLoop(intervalMs) {
        if (this.retryTimer) return;
        this.retryTimer = setInterval(() => {
            this.#tryConnect();
        }, intervalMs);
    }

    #stopRetryLoop() {
        if (this.retryTimer) {
            clearInterval(this.retryTimer);
            this.retryTimer = null;
        }
    }

    #initializeWindowsPorts() {
        const outputs = easymidi.getOutputs();
        const inputs = easymidi.getInputs();

        const targetOut = outputs.find((name) => name.includes(this.outPortName));
        const targetIn = inputs.find((name) => name.includes(this.inPortName));

        if (!targetOut || !targetIn) {
            throw new Error(
                `Missing loopMIDI ports. Create both "${this.outPortName}" and "${this.inPortName}" in loopMIDI.`
            );
        }

        if (targetOut === targetIn) {
            console.warn(
                `[MIDI Model Warning] Out and In are mapped to the same port ("${targetOut}"). Use two separate ports to prevent feedback loops.`
            );
        }

        this.midiOut = new easymidi.Output(targetOut);
        this.midiIn = new easymidi.Input(targetIn);
        this.activeOutPort = targetOut;
        this.activeInPort = targetIn;
        console.log(`[MIDI Model] Connected Windows ports -> Out: "${targetOut}", In: "${targetIn}"`);
    }

    #initializeUnixVirtualPorts() {
        this.midiOut = new easymidi.Output(this.outPortName, true);
        this.midiIn = new easymidi.Input(this.inPortName, true);
        this.activeOutPort = this.outPortName;
        this.activeInPort = this.inPortName;
        console.log(`[MIDI Model] Created virtual ports -> Out: "${this.outPortName}", In: "${this.inPortName}"`);
    }

    #bindIncomingEvents() {
        this.midiIn.on('cc', (msg) => {
            this.emit('daw:cc', {
                type: 'cc',
                cc: msg.controller,
                value: msg.value,
                channel: msg.channel,
            });
        });

        this.midiIn.on('noteon', (msg) => {
            const isNoteOff = msg.velocity === 0;
            this.emit('daw:note', {
                type: isNoteOff ? 'noteoff' : 'noteon',
                note: msg.note,
                velocity: msg.velocity,
                channel: msg.channel,
            });
        });

        this.midiIn.on('noteoff', (msg) => {
            this.emit('daw:note', {
                type: 'noteoff',
                note: msg.note,
                velocity: 0,
                channel: msg.channel,
            });
        });

        this.midiIn.on('pitch', (msg) => {
            this.emit('daw:pitch', {
                type: 'pitch',
                value: msg.value,
                channel: msg.channel,
            });
        });

        this.midiIn.on('clock', () => {
            this.handleIncomingClockPulse(performance.now());
        });

        this.midiIn.on('start', () => {
            this.clockTimestamps = [];
            this.emit('daw:transport', { type: 'daw_transport', action: 'start' });
        });

        this.midiIn.on('continue', () => {
            this.emit('daw:transport', { type: 'daw_transport', action: 'continue' });
        });

        this.midiIn.on('stop', () => {
            this.clockTimestamps = [];
            this.emit('daw:transport', { type: 'daw_transport', action: 'stop' });
        });

        this.midiIn.on('sysex', (msg) => {
            if (Array.isArray(msg?.bytes)) {
                this.emit('daw:sysex', msg.bytes);
            }
        });
    }

    handleIncomingClockPulse(nowMs) {
        this.clockTimestamps.push(nowMs);
        if (this.clockTimestamps.length > 25) {
            this.clockTimestamps.shift();
        }
        if (this.clockTimestamps.length < 25) return;

        const spanMs = this.clockTimestamps[24] - this.clockTimestamps[0];
        if (spanMs <= 0) return;

        // 24 MIDI clock pulses = 1 quarter note
        const rawBpm = 60000 / spanMs;
        const clamped = Math.max(20, Math.min(300, Math.round(rawBpm * 2) / 2));

        if (this.lastEmittedBpm === null || Math.abs(clamped - this.lastEmittedBpm) >= 0.5) {
            this.lastEmittedBpm = clamped;
            this.emit('daw:clock_bpm', { type: 'daw_bpm', bpm: clamped });
        }
    }

    sendMidiMessage(payload) {
        if (!this.midiOut) return;

        const channel = this.#clampMidi(payload.channel ?? 0, 0, 15);

        switch (payload.type) {
            case 'cc':
                this.midiOut.send('cc', {
                    controller: this.#clampMidi(payload.cc),
                    value: this.#clampMidi(payload.value),
                    channel,
                });
                break;

            case 'noteon':
                this.midiOut.send('noteon', {
                    note: this.#clampMidi(payload.note),
                    velocity: this.#clampMidi(payload.velocity ?? 120),
                    channel,
                });
                break;

            case 'noteoff':
                this.midiOut.send('noteoff', {
                    note: this.#clampMidi(payload.note),
                    velocity: 0,
                    channel,
                });
                break;

            case 'pitch':
                this.midiOut.send('pitch', {
                    value: this.#clampMidi(payload.value ?? 8192, 0, 16383),
                    channel,
                });
                break;

            case 'panic':
                this.sendAllNotesOff(payload.allChannels ? null : channel);
                break;

            case 'sysex':
                if (Array.isArray(payload.bytes) && payload.bytes.length >= 2) {
                    this.midiOut.send('sysex', payload.bytes);
                }
                break;

            default:
                console.warn(`[MIDI Model] Ignored unsupported message type: ${payload.type}`);
        }
    }

    sendAllNotesOff(channel = null) {
        if (!this.midiOut) return;
        const channels = channel === null || channel === undefined
            ? Array.from({ length: 16 }, (_, i) => i)
            : [this.#clampMidi(channel, 0, 15)];

        channels.forEach((ch) => {
            this.midiOut.send('cc', { controller: 64, value: 0, channel: ch });
            this.midiOut.send('cc', { controller: 123, value: 0, channel: ch });
            this.midiOut.send('cc', { controller: 120, value: 0, channel: ch });
            this.midiOut.send('pitch', { value: 8192, channel: ch });
        });
    }

    #clampMidi(val, min = 0, max = 127) {
        const num = Number(val);
        if (Number.isNaN(num)) return min;
        return Math.max(min, Math.min(max, Math.round(num)));
    }

    close() {
        this.#stopRetryLoop();
        if (this.midiOut) {
            this.midiOut.close();
            this.midiOut = null;
        }
        if (this.midiIn) {
            this.midiIn.close();
            this.midiIn = null;
        }
        this.isConnected = false;
    }
}

module.exports = MidiHardwareModel;