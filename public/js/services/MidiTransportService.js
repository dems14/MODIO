export class MidiTransportService {
    constructor({
        onStatusChange,
        onMessage,
        onAuthRequired,
        getChannel,
        getPin,
        reconnectDelayMs = 1500,
    } = {}) {
        this.onStatusChange = onStatusChange;
        this.onMessage = onMessage;
        this.onAuthRequired = onAuthRequired;
        this.getChannel = getChannel || (() => 0);
        this.getPin = getPin || (() => '');
        this.reconnectDelayMs = reconnectDelayMs;

        this.ws = null;
        this.reconnectTimerId = null;
        this.shouldReconnect = true;
    }

    get isConnected() {
        return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
    }

    connect() {
        this.shouldReconnect = true;
        this.#clearReconnectTimer();

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const pin = String(this.getPin?.() || '').trim();
        const query = pin ? `?pin=${encodeURIComponent(pin)}` : '';
        const url = `${protocol}//${window.location.host}${query}`;
        this.ws = new WebSocket(url);

        this.ws.onopen = () => {
            this.onStatusChange?.(true, 'Connected');
        };

        this.ws.onclose = (event) => {
            if (event?.code === 4001) {
                this.onStatusChange?.(false, 'PIN Required');
                this.onAuthRequired?.();
                return;
            }
            this.onStatusChange?.(false, this.shouldReconnect ? 'Reconnecting...' : 'Disconnected');
            if (this.shouldReconnect) {
                this.#scheduleReconnect();
            }
        };

        this.ws.onmessage = (event) => {
            try {
                const msg = JSON.parse(event.data);
                this.onMessage?.(msg);
            } catch {
                // Ignore malformed socket frames
            }
        };
    }

    disconnect() {
        this.shouldReconnect = false;
        this.#clearReconnectTimer();
        if (this.ws) {
            this.ws.close();
            this.ws = null;
        }
    }

    send(payload) {
        if (!this.isConnected) return false;

        const message = {
            ...payload,
            channel: payload.channel ?? this.getChannel(),
        };

        this.ws.send(JSON.stringify(message));
        return true;
    }

    #scheduleReconnect() {
        this.#clearReconnectTimer();
        this.reconnectTimerId = setTimeout(() => {
            this.reconnectTimerId = null;
            this.connect();
        }, this.reconnectDelayMs);
    }

    #clearReconnectTimer() {
        if (this.reconnectTimerId) {
            clearTimeout(this.reconnectTimerId);
            this.reconnectTimerId = null;
        }
    }
}