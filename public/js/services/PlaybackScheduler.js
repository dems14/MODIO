export class PlaybackScheduler {
    constructor({ chordModel, sendMidi, onStepChange, onPlaybackStateChange } = {}) {
        this.chordModel = chordModel;
        this.sendMidi = sendMidi;
        this.onStepChange = onStepChange;
        this.onPlaybackStateChange = onPlaybackStateChange;

        this.timerId = null;
        this.scheduledNoteTimers = new Set();
        this.activeNotes = new Set();
        this.nextStepDeadline = 0;
        this.totalBarsPlayed = 0;
    }

    get isPlaying() {
        return Boolean(this.chordModel?.isPlaying);
    }

    start(startIndex = 0) {
        if (!this.chordModel.parsedChords.length) return;

        const maxIdx = this.chordModel.parsedChords.length - 1;
        const safeStart = Math.max(0, Math.min(maxIdx, startIndex));

        this.chordModel.isPlaying = true;
        this.chordModel.currentStepIndex = safeStart;
        this.totalBarsPlayed = safeStart;
        this.onPlaybackStateChange?.(true);

        this.#triggerStep(safeStart);
        this.nextStepDeadline = performance.now() + this.chordModel.getStepDurationMs(safeStart);

        if (this.timerId) clearInterval(this.timerId);

        this.timerId = setInterval(() => {
            if (!this.chordModel.isPlaying) return;

            const now = performance.now();
            if (now >= this.nextStepDeadline) {
                const total = this.chordModel.parsedChords.length;
                let nextIdx = this.chordModel.currentStepIndex + 1;

                if (nextIdx >= total) {
                    if (this.chordModel.loop) {
                        nextIdx = 0;
                    } else {
                        this.stop();
                        return;
                    }
                }

                this.chordModel.currentStepIndex = nextIdx;
                this.#triggerStep(nextIdx);
                this.nextStepDeadline += this.chordModel.getStepDurationMs(nextIdx);
            }
        }, 15);
    }

    jumpToStep(index) {
        if (this.isPlaying) {
            this.chordModel.currentStepIndex = index;
            this.#triggerStep(index);
            this.nextStepDeadline = performance.now() + this.chordModel.getStepDurationMs(index);
        } else {
            this.start(index);
        }
    }

    stop() {
        this.chordModel.isPlaying = false;
        this.chordModel.currentStepIndex = -1;
        this.totalBarsPlayed = 0;

        if (this.timerId) {
            clearInterval(this.timerId);
            this.timerId = null;
        }

        this.releaseActiveNotes();
        this.onPlaybackStateChange?.(false);
        this.onStepChange?.(-1);
    }

    releaseActiveNotes() {
        this.scheduledNoteTimers.forEach((id) => clearTimeout(id));
        this.scheduledNoteTimers.clear();

        this.activeNotes.forEach((note) => {
            this.sendMidi?.({ type: 'noteoff', note });
        });
        this.activeNotes.clear();
    }

    #triggerStep(index) {
        this.releaseActiveNotes();
        this.onStepChange?.(index);

        const chords = this.chordModel.parsedChords;
        const chord = chords[index];
        if (!chord || !chord.valid) return;

        const nextIndex = (index + 1) % chords.length;
        const nextChord = chords[nextIndex] || null;

        const stepDurationMs = this.chordModel.getStepDurationMs(index);
        const events = this.chordModel.buildStepEvents(
            chord,
            stepDurationMs,
            this.totalBarsPlayed++,
            nextChord
        );

        events.forEach(({ note, velocity, delayMs, durationMs }) => {
            const onTimer = setTimeout(() => {
                this.scheduledNoteTimers.delete(onTimer);
                if (!this.chordModel.isPlaying) return;

                this.sendMidi?.({ type: 'noteon', note, velocity });
                this.activeNotes.add(note);

                const offTimer = setTimeout(() => {
                    this.scheduledNoteTimers.delete(offTimer);
                    this.sendMidi?.({ type: 'noteoff', note });
                    this.activeNotes.delete(note);
                }, durationMs);

                this.scheduledNoteTimers.add(offTimer);
            }, delayMs);

            this.scheduledNoteTimers.add(onTimer);
        });
    }
}