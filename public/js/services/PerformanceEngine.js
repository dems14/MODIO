import { GENRE_STYLES } from '../data/genreStyles.js';

export const DYNAMICS_CURVE_OPTIONS = Object.freeze([
    { value: 'natural', label: 'Natural Swell' },
    { value: 'backbeat', label: 'Backbeat Accent (2 & 4)' },
    { value: 'melody', label: 'Top-Note Melody Boost' },
    { value: 'flat', label: 'Flat' },
]);

const VALID_CURVES = Object.freeze(DYNAMICS_CURVE_OPTIONS.map((o) => o.value));

// Voice-role velocity balance per dynamics curve (top voice = melody)
const ROLE_GAIN = Object.freeze({
    natural: { top: 1.1, bass: 1.03, inner: 0.92, grace: 1 },
    melody: { top: 1.22, bass: 1.0, inner: 0.82, grace: 1 },
    backbeat: { top: 1.05, bass: 1.0, inner: 0.95, grace: 1 },
    flat: { top: 1, bass: 1, inner: 1, grace: 1 },
});

const PHRASE_SWELL = Object.freeze([0.93, 0.98, 1.03, 1.08]);

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const jitter = (amount) => (Math.random() * 2 - 1) * amount;

export class PerformanceEngine {
    static buildStepEvents(
        chord,
        stepDurationMs,
        {
            barIndex = 0,
            nextChord = null,
            style = 'cory_henry',
            humanize = 70,
            velocity = 96,
            strumMs = 18,
            dynamicsCurve = 'natural',
            beatsPerBar = 4,
            beatMs = null,
        } = {}
    ) {
        if (!chord || !chord.valid || chord.isRest || !chord.notes.length) return [];

        const humanRatio = clamp((Number(humanize) || 0) / 100, 0, 1);
        const curve = VALID_CURVES.includes(dynamicsCurve) ? dynamicsCurve : 'natural';
        const strum = clamp(Number(strumMs) || 0, 0, 60);
        const effectiveBeatMs = beatMs || stepDurationMs / Math.max(1, beatsPerBar);

        let baseVelocity = Number.isFinite(chord.velocityOverride) ? chord.velocityOverride : velocity;
        if (chord.isAccent) baseVelocity = Math.min(127, baseVelocity * 1.15 + 6);

        let events;
        if (Array.isArray(chord.writtenEvents) && chord.writtenEvents.length > 0) {
            events = PerformanceEngine.#buildWrittenTimelineEvents(chord, stepDurationMs, humanRatio, baseVelocity, strum);
        } else if (chord.flourish) {
            events = PerformanceEngine.#buildFlourishEvents(chord.notes, chord.flourish, stepDurationMs, humanRatio, baseVelocity);
        } else if (chord.articulation === 'glissando' && Array.isArray(chord.glissRange)) {
            events = PerformanceEngine.#buildGlissandoEvents(
                chord.glissRange[0],
                chord.glissRange[1],
                stepDurationMs,
                humanRatio,
                baseVelocity
            );
        } else if (chord.articulation === 'arp_up' || chord.articulation === 'arp_down') {
            events = PerformanceEngine.#buildRollEvents(
                chord.notes,
                chord.articulation === 'arp_down',
                stepDurationMs,
                humanRatio,
                baseVelocity,
                strum
            );
        } else if (chord.isSingleNote || chord.notes.length === 1) {
            events = PerformanceEngine.#buildSingleNoteEvents(chord.notes[0], stepDurationMs, humanRatio, baseVelocity);
        } else {
            events = PerformanceEngine.#buildStylePatternEvents(chord, stepDurationMs, {
                barIndex,
                nextChord,
                style,
                humanRatio,
                baseVelocity,
                strum,
            });
        }

        events = PerformanceEngine.#applyGate(events, chord.gate, stepDurationMs);
        events = PerformanceEngine.#applyDynamicsCurve(events, {
            curve,
            beatMs: effectiveBeatMs,
            barIndex,
            humanRatio,
        });
        events = PerformanceEngine.#prependGraceNotes(events, chord.graceNotes, baseVelocity, humanRatio);

        return events.map(({ note, velocity: vel, delayMs, durationMs }) => ({
            note: clamp(Math.round(note), 0, 127),
            velocity: clamp(Math.round(vel), 1, 127),
            delayMs: Math.max(0, Math.round(delayMs)),
            durationMs: Math.max(30, Math.round(durationMs)),
        }));
    }

    static #roleFor(note, lowest, highest) {
        if (note >= highest) return 'top';
        if (note <= lowest) return 'bass';
        return 'inner';
    }

    static #buildStylePatternEvents(chord, stepDurationMs, { barIndex, nextChord, style, humanRatio, baseVelocity, strum }) {
        const effectiveStyleKey = chord.styleOverride || style;
        const preset = GENRE_STYLES[effectiveStyleKey] || GENRE_STYLES.block;
        const events = [];

        let voicedNotes = [...chord.notes].sort((a, b) => a - b);
        if (!chord.isWrittenStaff && voicedNotes.length >= 4 && humanRatio > 0.35 && barIndex % 2 === 1) {
            const dropIdx = voicedNotes.length - 2;
            const dropped = voicedNotes[dropIdx] - 12;
            if (dropped >= 36 && !voicedNotes.includes(dropped)) {
                voicedNotes[dropIdx] = dropped;
                voicedNotes.sort((a, b) => a - b);
            }
        }

        const bassRoot = voicedNotes[0];
        const topNote = voicedNotes[voicedNotes.length - 1];
        const bassNotes = preset.artistProfile === 'clayderman' && bassRoot >= 36
            ? [bassRoot - 12, bassRoot]
            : [bassRoot];
        const upperNotes = voicedNotes.length > 1 ? voicedNotes.slice(1) : voicedNotes;
        const upperOctaveNotes = topNote + 12 <= 108 ? [...upperNotes, topNote + 12] : upperNotes;

        const slideProbability = preset.artistProfile === 'cory' ? 0.55 : 0.25;
        const useChromaticSlide =
            !preset.isArpeggio &&
            humanRatio > 0.3 &&
            (barIndex > 0 || preset.artistProfile === 'cory') &&
            Math.random() < slideProbability * humanRatio;

        if (useChromaticSlide) {
            if (preset.artistProfile === 'cory' && upperNotes.length > 0) {
                events.push({
                    note: Math.max(0, upperNotes[0] - 1),
                    velocity: Math.max(35, baseVelocity * 0.72),
                    delayMs: 4,
                    durationMs: 48,
                    role: 'grace',
                });
            } else {
                const slideDir = Math.random() < 0.65 ? -1 : 1;
                const slideDuration = 50 + Math.random() * 30;
                upperNotes.forEach((note) => {
                    events.push({
                        note: clamp(note + slideDir, 0, 127),
                        velocity: Math.max(25, baseVelocity * 0.56),
                        delayMs: 0,
                        durationMs: slideDuration,
                        role: 'grace',
                    });
                });
            }
        }

        const slideOffsetMs = useChromaticSlide ? 55 : 0;

        preset.hits.forEach((hit, hitIdx) => {
            const isSecondaryHit = hitIdx > 0 && hit.vel < 0.85;
            if (isSecondaryHit && Math.random() < 0.16 * humanRatio) return;

            let targetNotes;
            if (preset.isArpeggio) {
                targetNotes = [voicedNotes[hit.noteIdx % voicedNotes.length]];
            } else if (hit.part === 'bass') {
                targetNotes = bassNotes;
            } else if (hit.part === 'upper') {
                targetNotes = upperNotes;
            } else if (hit.part === 'upper_octave') {
                targetNotes = upperOctaveNotes;
            } else if (hit.part === 'arp_low') {
                targetNotes = voicedNotes.slice(0, Math.min(3, voicedNotes.length));
            } else if (hit.part === 'arp_high') {
                targetNotes = voicedNotes.slice(-Math.min(3, voicedNotes.length));
            } else {
                targetNotes = voicedNotes;
            }

            const isOffbeat = Math.round(hit.at * 16) % 2 === 1;
            const swingShift = isOffbeat ? preset.swing * humanRatio : 0;
            const baseStartMs = (hit.at + swingShift) * stepDurationMs + (hitIdx === 0 ? slideOffsetMs : 0);
            const baseDurationMs = Math.max(45, hit.len * stepDurationMs);

            const isRolledArpPart = hit.part === 'arp_low' || hit.part === 'arp_high';
            const perNoteStrum = isRolledArpPart ? Math.max(strum * 1.4, 30) : strum;

            // Alternate strum direction on secondary hits (down / up hand motion)
            const reverseStrum = !preset.isArpeggio && hitIdx % 2 === 1;
            const orderedFingers = reverseStrum ? [...targetNotes].reverse() : targetNotes;

            orderedFingers.forEach((note, fingerIdx) => {
                const strumOffset = fingerIdx * perNoteStrum * (1 + jitter(0.25 * humanRatio));
                const delayMs = baseStartMs + strumOffset + jitter(11 * humanRatio);
                const velocity = baseVelocity * hit.vel + jitter(12 * humanRatio);
                const durationMs = Math.max(40, baseDurationMs + jitter(20 * humanRatio));

                events.push({
                    note,
                    velocity,
                    delayMs,
                    durationMs,
                    role: PerformanceEngine.#roleFor(note, bassRoot, topNote),
                });
            });
        });

        if (humanRatio > 0.25 && nextChord && nextChord.valid && !nextChord.isRest && nextChord.notes.length) {
            PerformanceEngine.#appendOrganicTransitions({
                events,
                currentNotes: voicedNotes,
                nextNotes: [...nextChord.notes].sort((a, b) => a - b),
                stepDurationMs,
                humanRatio,
                baseVelocity,
                artistProfile: preset.artistProfile,
            });
        }

        return events;
    }

    static #buildSingleNoteEvents(note, stepDurationMs, humanRatio, baseVelocity) {
        return [{
            note,
            velocity: baseVelocity + jitter(8 * humanRatio),
            delayMs: Math.max(0, jitter(8 * humanRatio)),
            durationMs: stepDurationMs * 0.92 + jitter(14 * humanRatio),
            role: 'top',
        }];
    }

    static #buildWrittenTimelineEvents(chord, stepDurationMs, humanRatio, baseVelocity, strum) {
        const events = [];

        if (
            chord.articulation === 'glissando' &&
            Array.isArray(chord.glissRange) &&
            chord.glissRange[0] !== chord.glissRange[1]
        ) {
            events.push(
                ...PerformanceEngine.#buildGlissandoEvents(
                    chord.glissRange[0],
                    chord.glissRange[1],
                    stepDurationMs,
                    humanRatio,
                    baseVelocity
                )
            );
        }

        // Group simultaneous onsets to apply a gentle hand roll & voice roles
        const buckets = new Map();
        chord.writtenEvents.forEach((wn) => {
            if ((wn.isGlissStart || wn.isGlissStop) && chord.articulation === 'glissando') return;
            const key = Math.round(wn.startFraction * 64);
            if (!buckets.has(key)) buckets.set(key, []);
            buckets.get(key).push(wn);
        });

        buckets.forEach((group) => {
            const sorted = [...group].sort((a, b) => a.midi - b.midi);
            const lowest = sorted[0].midi;
            const highest = sorted[sorted.length - 1].midi;
            const rollPerNote = sorted.length > 1 ? strum * 0.6 : 0;

            sorted.forEach((wn, idxInGroup) => {
                const baseStartMs = wn.startFraction * stepDurationMs;
                const arpOffsetMs = wn.arpDir
                    ? (wn.arpIndex || 0) * (26 + 14 * humanRatio)
                    : idxInGroup * rollPerNote;
                const delayMs = baseStartMs + arpOffsetMs + jitter(9 * humanRatio);

                let gateRatio = 0.9;
                if (wn.isStaccato) gateRatio = 0.45;
                else if (wn.isTenuto) gateRatio = 0.98;

                const durationMs = Math.max(45, wn.durationFraction * stepDurationMs * gateRatio + jitter(14 * humanRatio));
                const isDownbeat = wn.startFraction < 0.03;
                const accentBoost = wn.isAccent ? 16 : 0;
                const velocity = baseVelocity * (isDownbeat ? 1.04 : 0.96) + accentBoost + jitter(9 * humanRatio);

                events.push({
                    note: wn.midi,
                    velocity,
                    delayMs,
                    durationMs,
                    role: sorted.length > 1 ? PerformanceEngine.#roleFor(wn.midi, lowest, highest) : 'top',
                });
            });
        });

        return events;
    }

    // "~" / "~v" gentle chord roll (bass → treble or treble → bass)
    static #buildRollEvents(notes, isDown, stepDurationMs, humanRatio, baseVelocity, strum) {
        const ordered = [...notes].sort((a, b) => (isDown ? b - a : a - b));
        const lowest = Math.min(...ordered);
        const highest = Math.max(...ordered);

        let perNoteMs = clamp(Math.max(strum * 1.5, 22), 22, 70);
        const maxSpread = stepDurationMs * 0.35;
        if (ordered.length > 1 && perNoteMs * (ordered.length - 1) > maxSpread) {
            perNoteMs = maxSpread / (ordered.length - 1);
        }

        return ordered.map((note, idx) => {
            const delayMs = Math.max(0, idx * perNoteMs + jitter(6 * humanRatio));
            const progress = ordered.length > 1 ? idx / (ordered.length - 1) : 1;
            return {
                note,
                velocity: baseVelocity * (0.9 + progress * 0.1) + jitter(6 * humanRatio),
                delayMs,
                durationMs: Math.max(80, stepDurationMs * 0.94 - delayMs),
                role: PerformanceEngine.#roleFor(note, lowest, highest),
            };
        });
    }

    // "~~" / arp:up / arp:down / arp:cascade / flourish → wide velocity-ramped run with rubato
    static #buildFlourishEvents(notes, mode, stepDurationMs, humanRatio, baseVelocity) {
        const chordTones = [...new Set(notes)].sort((a, b) => a - b);
        const pool = [...chordTones];
        chordTones.forEach((n) => {
            if (n + 12 <= 108 && !pool.includes(n + 12)) pool.push(n + 12);
        });
        pool.sort((a, b) => a - b);
        const trimmedPool = pool.slice(0, 10);

        const lowest = trimmedPool[0];
        const peak = trimmedPool[trimmedPool.length - 1];

        let sequence;
        let peakIdx;
        if (mode === 'down' || mode === 'cascade') {
            sequence = [...trimmedPool].reverse();
            peakIdx = 0;
        } else if (mode === 'flourish') {
            const fall = trimmedPool
                .slice(0, -1)
                .reverse()
                .slice(0, Math.max(2, Math.ceil(trimmedPool.length / 2)));
            sequence = [...trimmedPool, ...fall];
            peakIdx = trimmedPool.length - 1;
        } else {
            sequence = trimmedPool;
            peakIdx = trimmedPool.length - 1;
        }

        const count = sequence.length;
        const spanMs = stepDurationMs * (mode === 'flourish' ? 0.72 : 0.6);
        const accel = (x) => 1 - Math.pow(1 - x, 1.5); // notes rush toward the peak
        const rit = (x) => Math.pow(x, 1.6); // notes relax / slow down

        return sequence.map((note, i) => {
            const x = count > 1 ? i / (count - 1) : 1;
            let timeFrac;
            let velCurve;

            if (mode === 'cascade') {
                timeFrac = rit(x);
                velCurve = 1.1 - 0.42 * x;
            } else if (mode === 'down') {
                timeFrac = Math.pow(x, 1.15);
                velCurve = 1.04 - 0.3 * x;
            } else if (mode === 'flourish') {
                const peakFrac = count > 1 ? peakIdx / (count - 1) : 1;
                if (i <= peakIdx) {
                    const local = peakIdx > 0 ? i / peakIdx : 1;
                    timeFrac = peakFrac * accel(local);
                    velCurve = 0.66 + 0.46 * local;
                } else {
                    const local = (i - peakIdx) / Math.max(1, count - 1 - peakIdx);
                    timeFrac = peakFrac + (1 - peakFrac) * rit(local);
                    velCurve = 1.12 - 0.42 * local;
                }
            } else {
                timeFrac = accel(x);
                velCurve = 0.62 + 0.48 * x;
            }

            const delayMs = Math.max(0, timeFrac * spanMs + jitter(6 * humanRatio));
            return {
                note,
                velocity: baseVelocity * velCurve + jitter(6 * humanRatio),
                delayMs,
                durationMs: Math.max(90, stepDurationMs * 0.96 - delayMs),
                role: note === peak ? 'top' : note === lowest ? 'bass' : 'inner',
            };
        });
    }

    static #buildGlissandoEvents(startMidi, endMidi, stepDurationMs, humanRatio, baseVelocity) {
        const direction = endMidi >= startMidi ? 1 : -1;
        const whiteKeyPitchClasses = new Set([0, 2, 4, 5, 7, 9, 11]);
        const sweepNotes = [];

        for (let n = startMidi; direction > 0 ? n <= endMidi : n >= endMidi; n += direction) {
            if (n === startMidi || n === endMidi || whiteKeyPitchClasses.has(n % 12)) {
                sweepNotes.push(n);
            }
        }

        const sweepDurationMs = stepDurationMs * 0.65;
        const intervalMs = sweepNotes.length > 1 ? sweepDurationMs / (sweepNotes.length - 1) : 0;

        return sweepNotes.map((note, idx) => {
            const isTargetNote = idx === sweepNotes.length - 1;
            const progress = sweepNotes.length > 1 ? idx / (sweepNotes.length - 1) : 1;
            const delayMs = idx * intervalMs;

            return {
                note,
                velocity: baseVelocity * (isTargetNote ? 1.14 : 0.68 + progress * 0.32) + jitter(8 * humanRatio),
                delayMs,
                durationMs: isTargetNote
                    ? Math.max(120, stepDurationMs * 0.92 - delayMs)
                    : Math.max(45, intervalMs * 2.2),
                role: isTargetNote ? 'top' : 'inner',
            };
        });
    }

    static #applyGate(events, gate, stepDurationMs) {
        if (gate === 'staccato') {
            return events.map((e) => ({ ...e, durationMs: Math.max(40, e.durationMs * 0.35) }));
        }
        if (gate === 'legato') {
            return events.map((e) => ({
                ...e,
                durationMs: Math.max(e.durationMs * 1.05, (stepDurationMs - e.delayMs) * 1.05),
            }));
        }
        return events;
    }

    static #applyDynamicsCurve(events, { curve, beatMs, barIndex, humanRatio }) {
        const roleGain = ROLE_GAIN[curve] || ROLE_GAIN.natural;
        let phraseGain = 1;
        if (curve === 'natural') {
            const swell = PHRASE_SWELL[barIndex % PHRASE_SWELL.length];
            phraseGain = 1 + (swell - 1) * (0.5 + 0.5 * humanRatio);
        }

        return events.map((e) => {
            let gain = phraseGain * (roleGain[e.role] ?? 1);

            if (curve === 'backbeat' && beatMs > 0) {
                const shifted = e.delayMs + beatMs * 0.12;
                const beatIdx = Math.floor(shifted / beatMs);
                const frac = (shifted % beatMs) / beatMs;
                const nearBeat = frac < 0.3;
                if (nearBeat && beatIdx % 2 === 1) gain *= 1.16;
                else if (!nearBeat) gain *= 0.9;
            }

            return { ...e, velocity: e.velocity * gain };
        });
    }

    static #prependGraceNotes(events, graceNotes, baseVelocity, humanRatio) {
        if (!Array.isArray(graceNotes) || !graceNotes.length || !events.length) return events;

        const leadPerNoteMs = 30 + Math.round(Math.random() * 15); // 30–45ms before target
        const totalLeadMs = leadPerNoteMs * graceNotes.length;
        const firstOnset = Math.min(...events.map((e) => e.delayMs));
        const shiftMs = Math.max(0, totalLeadMs - firstOnset);
        const targetOnset = firstOnset + shiftMs;

        const shifted = events.map((e) => ({ ...e, delayMs: e.delayMs + shiftMs }));

        graceNotes.forEach((graceNote, i) => {
            shifted.push({
                note: graceNote,
                velocity: baseVelocity * 0.62 + jitter(5 * humanRatio),
                delayMs: targetOnset - (graceNotes.length - i) * leadPerNoteMs,
                durationMs: leadPerNoteMs + 18,
                role: 'grace',
            });
        });

        return shifted;
    }

    static #appendOrganicTransitions({
        events,
        currentNotes,
        nextNotes,
        stepDurationMs,
        humanRatio,
        baseVelocity,
        artistProfile,
    }) {
        const roll = Math.random();
        const triggerThreshold = artistProfile ? 0.82 * humanRatio : 0.65 * humanRatio;
        if (roll > triggerThreshold) return;

        const nextBass = nextNotes[0];
        const nextTop = nextNotes[nextNotes.length - 1];
        const transitionType = Math.random();

        if (artistProfile === 'molina' || (transitionType < 0.34 && humanRatio > 0.45)) {
            const runOffsets = artistProfile === 'molina' ? [-5, -3, -2, -1] : [-3, -2, -1];
            const noteStepMs = (stepDurationMs * 0.22) / runOffsets.length;
            const runStartMs = stepDurationMs * 0.76;

            runOffsets.forEach((semitoneOffset, idx) => {
                events.push({
                    note: clamp(nextTop + semitoneOffset, 36, 108),
                    velocity: baseVelocity * (0.72 + idx * 0.08),
                    delayMs: runStartMs + idx * noteStepMs,
                    durationMs: Math.max(45, noteStepMs * 1.15),
                    role: 'inner',
                });
            });
            return;
        }

        if (artistProfile === 'clayderman') {
            const bellNotes = [
                currentNotes[currentNotes.length - 1] + 12,
                currentNotes[Math.max(0, currentNotes.length - 2)] + 12,
                nextTop + 12,
            ].filter((n) => n <= 108);

            const startMs = stepDurationMs * 0.78;
            const stepMs = (stepDurationMs * 0.2) / Math.max(1, bellNotes.length);

            bellNotes.forEach((n, idx) => {
                events.push({
                    note: n,
                    velocity: Math.max(35, baseVelocity * (0.78 - idx * 0.05)),
                    delayMs: startMs + idx * stepMs,
                    durationMs: stepMs * 1.4,
                    role: 'inner',
                });
            });
            return;
        }

        if (transitionType < 0.72) {
            const approachDir = Math.random() < 0.65 ? -1 : 1;
            const passingStartMs = stepDurationMs * 0.82;
            const passingDurMs = Math.max(60, stepDurationMs * 0.16);

            nextNotes.forEach((targetNote, idx) => {
                events.push({
                    note: clamp(targetNote + approachDir, 24, 108),
                    velocity: Math.max(28, baseVelocity * 0.74),
                    delayMs: passingStartMs + idx * 12,
                    durationMs: passingDurMs,
                    role: 'inner',
                });
            });
            return;
        }

        const walkSteps = nextBass > currentNotes[0] ? [-2, -1] : [2, 1];
        const walkStartMs = stepDurationMs * 0.75;
        const walkStepMs = stepDurationMs * 0.12;

        walkSteps.forEach((offset, idx) => {
            events.push({
                note: clamp(nextBass + offset, 24, 96),
                velocity: Math.max(35, baseVelocity * (0.82 + idx * 0.08)),
                delayMs: walkStartMs + idx * walkStepMs,
                durationMs: Math.max(50, walkStepMs * 0.95),
                role: 'bass',
            });
        });
    }
}
