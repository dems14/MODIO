'use strict';

const WebSocket = require('ws');
const McuProtocolService = require('../services/McuProtocolService');

class SocketBridgeController {
    constructor(wss, midiModel, { pin = null } = {}) {
        this.wss = wss;
        this.midiModel = midiModel;
        this.pin = pin ? String(pin).trim() : null;
        this.ccState = new Map();
        this.pitchState = new Map();
        this.mcuService = new McuProtocolService(midiModel);
    }

    initialize() {
        this.wss.on('connection', (ws, req) => this.#handleClientConnection(ws, req));
        this.midiModel.on('daw:cc', (message) => {
            this.mcuService.handleIncomingCc(message);
            this.#recordCc(message);
            this.#broadcastToClients(message);
        });
        this.midiModel.on('daw:note', (message) => {
            this.mcuService.handleIncomingNote(message);
            this.#broadcastToClients(message);
        });
        this.midiModel.on('daw:pitch', (message) => {
            this.mcuService.handleIncomingPitch(message);
            this.#recordPitch(message);
            this.#broadcastToClients(message);
        });
        this.midiModel.on('daw:sysex', (bytes) => {
            this.mcuService.handleIncomingSysex(bytes);
        });
        this.midiModel.on('daw:clock_bpm', (message) => this.#broadcastToClients(message));
        this.midiModel.on('daw:transport', (message) => this.#broadcastToClients(message));
        this.midiModel.on('midi:status', (status) => this.#broadcastToClients(status));

        this.mcuService.on('mcu:state', (state) => this.#broadcastToClients(state));
        this.mcuService.on('mcu:strip_update', (update) => this.#broadcastToClients(update));
        this.mcuService.on('mcu:leds', (leds) => this.#broadcastToClients(leds));
    }

    #isAuthorized(req) {
        if (!this.pin) return true;
        try {
            const parsedUrl = new URL(req.url || '/', 'http://localhost');
            return parsedUrl.searchParams.get('pin') === this.pin;
        } catch {
            return false;
        }
    }

    #handleClientConnection(ws, req) {
        const clientIp = req.socket.remoteAddress;

        if (!this.#isAuthorized(req)) {
            console.warn(`[Socket Controller] Rejected unauthorized client: ${clientIp}`);
            ws.close(4001, 'Invalid pairing PIN');
            return;
        }

        console.log(`[Socket Controller] Client connected: ${clientIp}`);
        ws._heldNotes = new Set();
        ws._heldSustainChannels = new Set();

        if (typeof this.midiModel.getStatus === 'function' && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(this.midiModel.getStatus()));
        }

        if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(this.#buildStateSnapshot()));
            ws.send(JSON.stringify(this.mcuService.getStateSnapshot()));
        }

        ws.on('message', (rawBuffer) => {
            try {
                const payload = JSON.parse(rawBuffer.toString());
                this.#handleClientPayload(ws, payload);
            } catch (err) {
                console.error(`[Socket Controller] Invalid JSON from ${clientIp}:`, err.message);
            }
        });

        ws.on('close', () => {
            console.log(`[Socket Controller] Client disconnected: ${clientIp}`);
            this.#releaseClientHeldState(ws);
        });
    }

    #releaseClientHeldState(ws) {
        if (ws._heldNotes && ws._heldNotes.size > 0) {
            ws._heldNotes.forEach((key) => {
                const [chStr, noteStr] = key.split(':');
                this.midiModel.sendMidiMessage({
                    type: 'noteoff',
                    channel: Number(chStr),
                    note: Number(noteStr),
                });
            });
            ws._heldNotes.clear();
        }

        if (ws._heldSustainChannels && ws._heldSustainChannels.size > 0) {
            ws._heldSustainChannels.forEach((ch) => {
                const sustainOff = { type: 'cc', cc: 64, value: 0, channel: ch };
                this.midiModel.sendMidiMessage(sustainOff);
                this.#recordCc(sustainOff);
                this.#broadcastToClients(sustainOff);
            });
            ws._heldSustainChannels.clear();
        }
    }

    #handleClientPayload(ws, payload) {
        if (!payload || typeof payload !== 'object') return;

        if (payload.type === 'list_ports') {
            if (ws.readyState === WebSocket.OPEN && typeof this.midiModel.getStatus === 'function') {
                ws.send(JSON.stringify(this.midiModel.getStatus()));
            }
            return;
        }

        if (payload.type === 'select_ports') {
            if (typeof this.midiModel.selectPorts === 'function') {
                this.midiModel.selectPorts(payload.outPort, payload.inPort);
            }
            return;
        }

        if (payload.type && payload.type.startsWith('mcu_')) {
            if (this.mcuService.handleClientAction(payload) && payload.type === 'mcu_fader') {
                const idx = Math.max(0, Math.min(7, Math.round(Number(payload.strip) || 0)));
                this.#broadcastToOthers(ws, {
                    type: 'mcu_strip_update',
                    strip: { ...this.mcuService.strips[idx] },
                });
            }
            return;
        }

        if (payload.type === 'panic') {
            ws._heldNotes?.clear();
            ws._heldSustainChannels?.clear();
            if (typeof this.midiModel.sendAllNotesOff === 'function') {
                this.midiModel.sendAllNotesOff(payload.allChannels ? null : payload.channel);
            } else {
                this.midiModel.sendMidiMessage(payload);
            }
            const ch = Math.max(0, Math.min(15, Math.round(Number(payload.channel) || 0)));
            const sustainOff = { type: 'cc', cc: 64, value: 0, channel: ch };
            const pitchCenter = { type: 'pitch', value: 8192, channel: ch };
            this.#recordCc(sustainOff);
            this.#recordPitch(pitchCenter);
            this.#broadcastToOthers(ws, sustainOff);
            this.#broadcastToOthers(ws, pitchCenter);
            return;
        }

        this.midiModel.sendMidiMessage(payload);

        const safeCh = Math.max(0, Math.min(15, Math.round(Number(payload.channel) || 0)));

        if (payload.type === 'noteon') {
            const note = Math.max(0, Math.min(127, Math.round(Number(payload.note) || 0)));
            const vel = Math.max(0, Math.min(127, Math.round(Number(payload.velocity ?? 120))));
            if (vel > 0) {
                ws._heldNotes?.add(`${safeCh}:${note}`);
            } else {
                ws._heldNotes?.delete(`${safeCh}:${note}`);
            }
        } else if (payload.type === 'noteoff') {
            const note = Math.max(0, Math.min(127, Math.round(Number(payload.note) || 0)));
            ws._heldNotes?.delete(`${safeCh}:${note}`);
        } else if (payload.type === 'cc') {
            const normalized = {
                type: 'cc',
                cc: Math.max(0, Math.min(127, Math.round(Number(payload.cc) || 0))),
                value: Math.max(0, Math.min(127, Math.round(Number(payload.value) || 0))),
                channel: safeCh,
            };
            if (normalized.cc === 64) {
                if (normalized.value >= 64) ws._heldSustainChannels?.add(safeCh);
                else ws._heldSustainChannels?.delete(safeCh);
            }
            this.#recordCc(normalized);
            this.#broadcastToOthers(ws, normalized);
        } else if (payload.type === 'pitch') {
            const normalized = {
                type: 'pitch',
                value: Math.max(0, Math.min(16383, Math.round(Number(payload.value ?? 8192)))),
                channel: safeCh,
            };
            this.#recordPitch(normalized);
            this.#broadcastToOthers(ws, normalized);
        }
    }

    #recordCc(msg) {
        this.ccState.set(`${msg.channel}:${msg.cc}`, {
            channel: msg.channel,
            cc: msg.cc,
            value: msg.value,
        });
    }

    #recordPitch(msg) {
        this.pitchState.set(msg.channel, {
            channel: msg.channel,
            value: msg.value,
        });
    }

    #buildStateSnapshot() {
        return {
            type: 'state_sync',
            cc: Array.from(this.ccState.values()),
            pitch: Array.from(this.pitchState.values()),
        };
    }

    #broadcastToClients(message) {
        const serialized = JSON.stringify(message);
        this.wss.clients.forEach((client) => {
            if (client.readyState === WebSocket.OPEN) {
                client.send(serialized);
            }
        });
    }

    #broadcastToOthers(sender, message) {
        const serialized = JSON.stringify(message);
        this.wss.clients.forEach((client) => {
            if (client !== sender && client.readyState === WebSocket.OPEN) {
                client.send(serialized);
            }
        });
    }
}

module.exports = SocketBridgeController;