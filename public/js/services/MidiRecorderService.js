import { ControllerStateModel } from '../models/ControllerStateModel.js';

export class MidiRecorderService {
    constructor({
        chordModel,
        getRecordMode,
        onRecordingStateChange,
        onTapBarStateChange,
        onTapBarFlash,
        onTakeComplete,
        onStepChordCommitted,
    } = {}) {
        this.chordModel = chordModel;
        this.getRecordMode = getRecordMode || (() => 'freetime');
        this.onRecordingStateChange = onRecordingStateChange;
        this.onTapBarStateChange = onTapBarStateChange;
        this.onTapBarFlash = onTapBarFlash;
        this.onTakeComplete = onTakeComplete;
        this.onStepChordCommitted = onStepChordCommitted;

        this.isRecording = false;
        this.activeRecordMode = 'freetime';
        this.recordedHeldNotes = new Set();
        this.recordedChordBuffer = new Set();
        this.recordCommitTimer = null;

        this.recordStartTime = 0;
        this.freeTimeStarted = false;
        this.freeTimeBarBoundaries = [];
        this.realtimeActiveNotes = new Map();
        this.realtimeRecordedEvents = [];

        this.metronomeTimerId = null;
        this.metronomeBeatIndex = 0;
        this.audioCtx = null;
        this.lastRecordedTakeSummary = null;
    }

    toggle(forceState) {
        const nextState = typeof forceState === 'boolean' ? forceState : !this.isRecording;
        this.isRecording = nextState;

        if (this.isRecording) {
            this.activeRecordMode = this.getRecordMode();

            if (this.activeRecordMode === 'realtime') {
                this.recordStartTime = performance.now();
                this.realtimeActiveNotes.clear();
                this.realtimeRecordedEvents = [];
                this.#startMetronome();
                this.onTapBarStateChange?.(false);
            } else if (this.activeRecordMode === 'freetime') {
                this.recordStartTime = 0;
                this.freeTimeStarted = false;
                this.freeTimeBarBoundaries = [];
                this.realtimeActiveNotes.clear();
                this.realtimeRecordedEvents = [];
                this.onTapBarStateChange?.(true, 0);
            } else {
                this.onTapBarStateChange?.(false);
            }
        } else {
            this.#stopMetronome();
            this.onTapBarStateChange?.(false);

            if (this.recordCommitTimer) {
                clearTimeout(this.recordCommitTimer);
                this.recordCommitTimer = null;
            }

            if (this.activeRecordMode === 'realtime') {
                this.#finalizeRealtimeRecording();
            } else if (this.activeRecordMode === 'freetime') {
                this.#finalizeFreeTimeRecording();
            } else {
                this.#commitRecordedChord();
            }

            this.freeTimeStarted = false;
            this.freeTimeBarBoundaries = [];
            this.recordedHeldNotes.clear();
            this.recordedChordBuffer.clear();
        }

        this.onRecordingStateChange?.(this.isRecording);
    }

    markFreeTimeBar() {
        if (!this.isRecording || this.activeRecordMode !== 'freetime') return;

        const now = performance.now();
        if (!this.freeTimeStarted) {
            this.recordStartTime = now;
            this.freeTimeStarted = true;
            this.freeTimeBarBoundaries = [0];
            this.onTapBarFlash?.(1);
            return;
        }

        const elapsedMs = now - this.recordStartTime;
        const lastBoundary = this.freeTimeBarBoundaries[this.freeTimeBarBoundaries.length - 1] ?? 0;

        // Guard against accidental double-taps faster than 250ms
        if (elapsedMs - lastBoundary < 250) return;

        this.freeTimeBarBoundaries.push(elapsedMs);
        this.onTapBarFlash?.(this.freeTimeBarBoundaries.length);
    }

    handleMidiMessage(msg) {
        if (!this.isRecording || this.chordModel.isPlaying) return;

        const isNoteOn = msg.type === 'noteon' && (msg.velocity ?? 127) > 0;
        const isNoteOff = msg.type === 'noteoff' || (msg.type === 'noteon' && msg.velocity === 0);
        const mode = this.activeRecordMode;

        if (mode === 'realtime' || mode === 'freetime') {
            if (mode === 'freetime' && !this.freeTimeStarted) {
                if (!isNoteOn) return;
                this.recordStartTime = performance.now();
                this.freeTimeStarted = true;
                this.freeTimeBarBoundaries = [0];
                this.onTapBarStateChange?.(true, 1);
            }

            const elapsedMs = Math.max(0, performance.now() - this.recordStartTime);

            if (isNoteOn) {
                this.realtimeActiveNotes.set(msg.note, {
                    midi: msg.note,
                    startMs: elapsedMs,
                    velocity: msg.velocity ?? 100,
                });
            } else if (isNoteOff) {
                const active = this.realtimeActiveNotes.get(msg.note);
                if (active) {
                    this.realtimeActiveNotes.delete(msg.note);
                    this.realtimeRecordedEvents.push({
                        midi: active.midi,
                        startMs: active.startMs,
                        durationMs: Math.max(45, elapsedMs - active.startMs),
                        velocity: active.velocity,
                    });
                }
            }
            return;
        }

        // Step Recording Mode
        if (isNoteOn) {
            if (this.recordCommitTimer) {
                clearTimeout(this.recordCommitTimer);
                this.recordCommitTimer = null;
            }
            this.recordedHeldNotes.add(msg.note);
            this.recordedChordBuffer.add(msg.note);
        } else if (isNoteOff) {
            this.recordedHeldNotes.delete(msg.note);

            if (this.recordedHeldNotes.size === 0 && this.recordedChordBuffer.size > 0) {
                this.recordCommitTimer = setTimeout(() => {
                    this.recordCommitTimer = null;
                    this.#commitRecordedChord();
                }, 90);
            }
        }
    }

    #playMetronomeClick(isDownbeat) {
        try {
            if (!this.audioCtx) {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                this.audioCtx = new AudioCtx();
            }
            if (this.audioCtx.state === 'suspended') {
                this.audioCtx.resume();
            }

            const now = this.audioCtx.currentTime;
            const osc = this.audioCtx.createOscillator();
            const gain = this.audioCtx.createGain();

            osc.type = 'triangle';
            osc.frequency.setValueAtTime(isDownbeat ? 1100 : 760, now);

            gain.gain.setValueAtTime(isDownbeat ? 0.22 : 0.12, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

            osc.connect(gain);
            gain.connect(this.audioCtx.destination);

            osc.start(now);
            osc.stop(now + 0.05);
        } catch {
            // Ignore if browser blocks audio before user gesture
        }
    }

    #startMetronome() {
        this.#stopMetronome();
        const quarterMs = 60000 / this.chordModel.bpm;
        const beatMs = quarterMs * (4 / this.chordModel.beatUnit);
        this.metronomeBeatIndex = 0;

        const tick = () => {
            if (!this.isRecording) return;
            const isDownbeat = this.metronomeBeatIndex % this.chordModel.beatsPerBar === 0;
            this.#playMetronomeClick(isDownbeat);
            this.metronomeBeatIndex++;
        };

        tick();
        this.metronomeTimerId = setInterval(tick, beatMs);
    }

    #stopMetronome() {
        if (this.metronomeTimerId) {
            clearInterval(this.metronomeTimerId);
            this.metronomeTimerId = null;
        }
    }

    #finalizeFreeTimeRecording() {
        if (!this.freeTimeStarted) return;

        const totalElapsedMs = Math.max(0, performance.now() - this.recordStartTime);
        this.realtimeActiveNotes.forEach((active) => {
            this.realtimeRecordedEvents.push({
                midi: active.midi,
                startMs: active.startMs,
                durationMs: Math.max(45, totalElapsedMs - active.startMs),
                velocity: active.velocity,
            });
        });
        this.realtimeActiveNotes.clear();

        if (!this.realtimeRecordedEvents.length) return;

        if (this.freeTimeBarBoundaries.length <= 1) {
            this.#finalizeRealtimeRecording();
            return;
        }

        const quartersPerBar = this.chordModel.beatsPerBar * (4 / this.chordModel.beatUnit);
        const sortedEvents = [...this.realtimeRecordedEvents].sort((a, b) => a.startMs - b.startMs);

        const snappedBoundaries = [0];
        for (let i = 1; i < this.freeTimeBarBoundaries.length; i++) {
            const rawTap = this.freeTimeBarBoundaries[i];
            const prevBound = snappedBoundaries[snappedBoundaries.length - 1];
            const nearbyOnsets = sortedEvents.filter(
                (e) => e.startMs >= rawTap - 55 && e.startMs <= rawTap + 25 && e.startMs > prevBound + 200
            );
            const snapped = nearbyOnsets.length ? nearbyOnsets[0].startMs : rawTap;
            if (snapped > prevBound + 200) {
                snappedBoundaries.push(snapped);
            }
        }

        const barRanges = [];
        for (let i = 0; i < snappedBoundaries.length - 1; i++) {
            barRanges.push([snappedBoundaries[i], snappedBoundaries[i + 1]]);
        }

        const lastBoundary = snappedBoundaries[snappedBoundaries.length - 1];
        const maxEndMs = Math.max(...sortedEvents.map((e) => e.startMs + e.durationMs));
        const hasEventsAfterLastTap = sortedEvents.some((e) => e.startMs >= lastBoundary);

        if (hasEventsAfterLastTap) {
            const lastBarDur = barRanges.length
                ? barRanges[barRanges.length - 1][1] - barRanges[barRanges.length - 1][0]
                : (60000 / this.chordModel.bpm) * quartersPerBar;

            let cursor = lastBoundary;
            while (cursor < maxEndMs) {
                const remaining = maxEndMs - cursor;
                const nextEnd = remaining <= lastBarDur * 1.35
                    ? cursor + Math.max(lastBarDur, remaining)
                    : cursor + lastBarDur;
                barRanges.push([cursor, nextEnd]);
                cursor = nextEnd;
            }
        }

        const timelineSteps = [];
        const lines = [];
        let currentLineBars = [];
        let lastPrintedBpm = null;

        barRanges.forEach(([barStart, barEnd], barIdx) => {
            const isLastBar = barIdx === barRanges.length - 1;
            const barDurationMs = Math.max(250, barEnd - barStart);
            const exactBpm = Math.max(
                20,
                Math.min(300, Math.round(((60000 * quartersPerBar) / barDurationMs) * 10) / 10)
            );
            const quarterMs = 60000 / exactBpm;

            const barEvents = sortedEvents
                .filter((e) => e.startMs >= barStart && (isLastBar ? e.startMs <= barEnd : e.startMs < barEnd))
                .map((e) => ({
                    midi: e.midi,
                    startFraction: Math.min(0.98, Math.max(0, (e.startMs - barStart) / barDurationMs)),
                    durationFraction: Math.min(1.0, e.durationMs / barDurationMs),
                    arpDir: null,
                    isGlissStart: false,
                    isGlissStop: false,
                    isStaccato: e.durationMs < quarterMs * 0.35,
                    isTenuto: false,
                    isAccent: e.velocity >= 112,
                }));

            const uniqueNotes = Array.from(new Set(barEvents.map((e) => e.midi))).sort((a, b) => a - b);
            const displaySymbol = uniqueNotes.length
                ? `[${uniqueNotes.slice(0, 5).map((m) => ControllerStateModel.formatNoteName(m)).join('')}]`
                : 'NC';

            const roundedBpm = Math.round(exactBpm);
            if (lastPrintedBpm === null || Math.abs(roundedBpm - lastPrintedBpm) >= 2) {
                if (currentLineBars.length) {
                    lines.push(`| ${currentLineBars.join(' | ')} |`);
                    currentLineBars = [];
                }
                lines.push(`{bpm:${roundedBpm}}`);
                lastPrintedBpm = roundedBpm;
            }

            currentLineBars.push(displaySymbol);
            if (currentLineBars.length === 4) {
                lines.push(`| ${currentLineBars.join(' | ')} |`);
                currentLineBars = [];
            }

            timelineSteps.push({
                symbol: displaySymbol,
                notes: uniqueNotes,
                rootPitchClass: uniqueNotes.length ? uniqueNotes[0] % 12 : 0,
                hasExplicitBass: true,
                isRest: barEvents.length === 0,
                isWrittenStaff: true,
                articulation: null,
                glissRange: null,
                section: barIdx === 0 ? 'Free-Time Take' : '',
                durationFactor: 1,
                bpmOverride: exactBpm,
                writtenEvents: barEvents,
                valid: true,
            });
        });

        if (currentLineBars.length) {
            lines.push(`| ${currentLineBars.join(' | ')} |`);
        }

        const initialBpm = Math.round(timelineSteps[0]?.bpmOverride || this.chordModel.bpm);
        this.chordModel.loadImportedScore({
            sheetText: `[Free-Time Take]\n${lines.join('\n')}`,
            timelineSteps,
            bpm: initialBpm,
            beatsPerBar: this.chordModel.beatsPerBar,
            beatUnit: this.chordModel.beatUnit,
        });

        this.lastRecordedTakeSummary = this.#buildTakeSummary({
            mode: 'freetime',
            bpm: initialBpm,
            barCount: timelineSteps.length,
            events: sortedEvents,
        });

        this.onTakeComplete?.(this.lastRecordedTakeSummary);
    }

    #finalizeRealtimeRecording() {
        const totalElapsedMs = Math.max(0, performance.now() - this.recordStartTime);

        this.realtimeActiveNotes.forEach((active) => {
            this.realtimeRecordedEvents.push({
                midi: active.midi,
                startMs: active.startMs,
                durationMs: Math.max(45, totalElapsedMs - active.startMs),
                velocity: active.velocity,
            });
        });
        this.realtimeActiveNotes.clear();

        if (!this.realtimeRecordedEvents.length) return;

        const quarterMs = 60000 / this.chordModel.bpm;
        const barDurationMs = quarterMs * (4 / this.chordModel.beatUnit) * this.chordModel.beatsPerBar;

        const maxEndMs = Math.max(
            ...this.realtimeRecordedEvents.map((e) => e.startMs + e.durationMs),
            barDurationMs
        );
        const totalBars = Math.max(1, Math.ceil(maxEndMs / barDurationMs));

        const timelineSteps = [];
        const lines = [];
        let currentLineBars = [];

        for (let barIdx = 0; barIdx < totalBars; barIdx++) {
            const barStart = barIdx * barDurationMs;
            const barEnd = barStart + barDurationMs;

            const barEvents = this.realtimeRecordedEvents
                .filter((e) => e.startMs >= barStart && e.startMs < barEnd)
                .sort((a, b) => a.startMs - b.startMs)
                .map((e) => ({
                    midi: e.midi,
                    startFraction: Math.min(0.98, (e.startMs - barStart) / barDurationMs),
                    durationFraction: Math.min(1.0, e.durationMs / barDurationMs),
                    arpDir: null,
                    isGlissStart: false,
                    isGlissStop: false,
                    isStaccato: e.durationMs < quarterMs * 0.35,
                    isTenuto: false,
                    isAccent: e.velocity >= 112,
                }));

            const uniqueNotes = Array.from(new Set(barEvents.map((e) => e.midi))).sort((a, b) => a - b);
            const displaySymbol = uniqueNotes.length
                ? `[${uniqueNotes.slice(0, 5).map((m) => ControllerStateModel.formatNoteName(m)).join('')}]`
                : 'NC';

            currentLineBars.push(displaySymbol);
            if (currentLineBars.length === 4) {
                lines.push(`| ${currentLineBars.join(' | ')} |`);
                currentLineBars = [];
            }

            timelineSteps.push({
                symbol: displaySymbol,
                notes: uniqueNotes,
                rootPitchClass: uniqueNotes.length ? uniqueNotes[0] % 12 : 0,
                hasExplicitBass: true,
                isRest: barEvents.length === 0,
                isWrittenStaff: true,
                articulation: null,
                glissRange: null,
                section: barIdx === 0 ? 'Recorded' : '',
                durationFactor: 1,
                writtenEvents: barEvents,
                valid: true,
            });
        }

        if (currentLineBars.length) {
            lines.push(`| ${currentLineBars.join(' | ')} |`);
        }

        this.chordModel.loadImportedScore({
            sheetText: `[Recorded]\n${lines.join('\n')}`,
            timelineSteps,
            bpm: this.chordModel.bpm,
            beatsPerBar: this.chordModel.beatsPerBar,
            beatUnit: this.chordModel.beatUnit,
        });

        const sortedEvents = [...this.realtimeRecordedEvents].sort((a, b) => a.startMs - b.startMs);
        this.lastRecordedTakeSummary = this.#buildTakeSummary({
            mode: 'realtime',
            bpm: this.chordModel.bpm,
            barCount: timelineSteps.length,
            events: sortedEvents,
        });

        this.onTakeComplete?.(this.lastRecordedTakeSummary);
    }

    #buildTakeSummary({ mode, bpm, barCount, events }) {
        return {
            mode,
            bpm,
            beatsPerBar: this.chordModel.beatsPerBar,
            beatUnit: this.chordModel.beatUnit,
            barCount,
            eventCount: events.length,
            events: events.slice(0, 240).map((e) => ({
                note: ControllerStateModel.formatNoteName(e.midi),
                midi: e.midi,
                startMs: Math.round(e.startMs),
                durationMs: Math.round(e.durationMs),
                velocity: e.velocity,
            })),
        };
    }

    #commitRecordedChord() {
        if (this.recordedChordBuffer.size === 0) return;

        const sortedNotes = Array.from(this.recordedChordBuffer).sort((a, b) => a - b);
        this.recordedChordBuffer.clear();

        const noteToken = `[${sortedNotes.map((n) => ControllerStateModel.formatNoteName(n)).join('')}]`;
        const currentText = this.chordModel.progressionText.trim();

        let nextText;
        if (!currentText) {
            nextText = `| ${noteToken} |`;
        } else if (currentText.endsWith('|')) {
            nextText = `${currentText} ${noteToken} |`;
        } else {
            nextText = `${currentText} | ${noteToken} |`;
        }

        const prevEvents =
            this.lastRecordedTakeSummary?.mode === 'step' && Array.isArray(this.lastRecordedTakeSummary.events)
                ? this.lastRecordedTakeSummary.events
                : [];
        const stepStartMs = Math.round(prevEvents.length ? (prevEvents[prevEvents.length - 1].startMs + 500) : 0);
        const newEvents = sortedNotes.map((midi) => ({
            note: ControllerStateModel.formatNoteName(midi),
            midi,
            startMs: stepStartMs,
            durationMs: 500,
            velocity: 100,
        }));
        const allEvents = [...prevEvents, ...newEvents].slice(-240);

        this.chordModel.updateSettings({ progressionText: nextText });
        this.lastRecordedTakeSummary = {
            mode: 'step',
            bpm: this.chordModel.bpm,
            beatsPerBar: this.chordModel.beatsPerBar,
            beatUnit: this.chordModel.beatUnit,
            barCount: this.chordModel.parsedChords.length,
            eventCount: allEvents.length,
            events: allEvents,
        };
        this.onStepChordCommitted?.(nextText, this.chordModel.parsedChords.length - 1, this.lastRecordedTakeSummary);
    }
}