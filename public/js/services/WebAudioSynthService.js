export class WebAudioSynthService {
    constructor() {
        this.enabled = false;
        this.sustainOn = false;
        this.audioCtx = null;
        this.masterGain = null;
        this.activeVoices = new Map();
        this.sustainedNotes = new Set();
    }

    setEnabled(isEnabled) {
        this.enabled = Boolean(isEnabled);
        if (!this.enabled) {
            this.allNotesOff();
        } else {
            this.#ensureContext();
        }
    }

    setSustain(isOn) {
        this.sustainOn = Boolean(isOn);
        if (!this.sustainOn) {
            const toRelease = Array.from(this.sustainedNotes);
            this.sustainedNotes.clear();
            toRelease.forEach((note) => this.#releaseVoice(note));
        }
    }

    noteOn(midi, velocity = 100) {
        if (!this.enabled) return;
        const ctx = this.#ensureContext();
        if (!ctx) return;

        const safeMidi = Math.max(0, Math.min(127, Math.round(midi)));
        const normVel = Math.max(0.08, Math.min(1, (velocity || 100) / 127));
        this.sustainedNotes.delete(safeMidi);

        if (this.activeVoices.has(safeMidi)) {
            this.#releaseVoice(safeMidi, 0.02);
        }

        const now = ctx.currentTime;
        const freq = 440 * Math.pow(2, (safeMidi - 69) / 12);

        const carrier = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const overtoneGain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        const env = ctx.createGain();

        // Warm electric-piano voice: sine fundamental + soft 2nd harmonic
        carrier.type = 'sine';
        carrier.frequency.setValueAtTime(freq, now);

        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(freq * 2, now);
        overtoneGain.gain.setValueAtTime(0.16 * normVel, now);
        overtoneGain.gain.exponentialRampToValueAtTime(0.015, now + 0.45);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.min(5200, freq * (2.5 + normVel * 4.5)), now);
        filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.8), now + 0.9);

        const peak = 0.22 * normVel;
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(peak, now + 0.008);
        env.gain.exponentialRampToValueAtTime(Math.max(0.001, peak * 0.42), now + 0.55);
        env.gain.exponentialRampToValueAtTime(0.0008, now + 3.2);

        carrier.connect(filter);
        overtone.connect(overtoneGain);
        overtoneGain.connect(filter);
        filter.connect(env);
        env.connect(this.masterGain);

        carrier.start(now);
        overtone.start(now);

        this.activeVoices.set(safeMidi, { carrier, overtone, env, released: false });
    }

    noteOff(midi) {
        if (!this.enabled) return;
        const safeMidi = Math.max(0, Math.min(127, Math.round(midi)));
        if (this.sustainOn) {
            if (this.activeVoices.has(safeMidi)) {
                this.sustainedNotes.add(safeMidi);
            }
            return;
        }
        this.#releaseVoice(safeMidi);
    }

    allNotesOff() {
        this.sustainedNotes.clear();
        Array.from(this.activeVoices.keys()).forEach((midi) => this.#releaseVoice(midi, 0.04));
    }

    #releaseVoice(midi, releaseSec = 0.14) {
        const voice = this.activeVoices.get(midi);
        if (!voice || !this.audioCtx) return;
        this.activeVoices.delete(midi);
        if (voice.released) return;
        voice.released = true;

        try {
            const now = this.audioCtx.currentTime;
            voice.env.gain.cancelScheduledValues(now);
            voice.env.gain.setValueAtTime(Math.max(0.0001, voice.env.gain.value), now);
            voice.env.gain.exponentialRampToValueAtTime(0.0001, now + releaseSec);
            voice.carrier.stop(now + releaseSec + 0.02);
            voice.overtone.stop(now + releaseSec + 0.02);
        } catch {
            // Ignore already-stopped oscillators
        }
    }

    #ensureContext() {
        try {
            if (!this.audioCtx) {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return null;
                this.audioCtx = new AudioCtx();
                const compressor = this.audioCtx.createDynamicsCompressor();
                compressor.threshold.value = -14;
                compressor.ratio.value = 4;
                this.masterGain = this.audioCtx.createGain();
                this.masterGain.gain.value = 0.72;
                this.masterGain.connect(compressor);
                compressor.connect(this.audioCtx.destination);
            }
            if (this.audioCtx.state === 'suspended') {
                this.audioCtx.resume();
            }
            return this.audioCtx;
        } catch {
            return null;
        }
    }
}
