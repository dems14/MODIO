import { GENRE_STYLES } from '../data/genreStyles.js';

export class PerformanceEngine {
    static buildStepEvents(
        chord,
        stepDurationMs,
        {
            barIndex = 0,
            nextChord = null,
            style = 'cory_henry',
            humanize = 70,
            velocity: baseVelocity = 96,
        } = {}
    ) {
        if (!chord || !chord.valid || chord.isRest || !chord.notes.length) return [];

        const humanRatio = humanize / 100;

        if (Array.isArray(chord.writtenEvents) && chord.writtenEvents.length > 0) {
            return PerformanceEngine.#buildWrittenTimelineEvents(
                chord,
                stepDurationMs,
                humanRatio,
                baseVelocity
            );
        }

        if (chord.articulation === 'glissando' && Array.isArray(chord.glissRange)) {
            return PerformanceEngine.#buildGlissandoEvents(
                chord.glissRange[0],
                chord.glissRange[1],
                stepDurationMs,
                humanRatio,
                baseVelocity
            );
        }

        if (chord.articulation === 'arp_up' || chord.articulation === 'arp_down') {
            return PerformanceEngine.#buildArpeggiateRollEvents(
                chord.notes,
                chord.articulation === 'arp_down',
                stepDurationMs,
                humanRatio,
                baseVelocity
            );
        }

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

        const phrasePosition = barIndex % 4;
        const phraseMultipliers = [0.92, 0.98, 1.03, 1.08];
        const phraseGain = 1 + (phraseMultipliers[phrasePosition] - 1) * humanRatio;

        const slideProbability = preset.artistProfile === 'cory' ? 0.55 : 0.25;
        const useChromaticSlide =
            !preset.isArpeggio &&
            humanRatio > 0.3 &&
            (barIndex > 0 || preset.artistProfile === 'cory') &&
            Math.random() < slideProbability * humanRatio;

        if (useChromaticSlide) {
            if (preset.artistProfile === 'cory' && upperNotes.length > 0) {
                const targetGrace = upperNotes[0];
                events.push({
                    note: Math.max(0, targetGrace - 1),
                    velocity: Math.max(35, Math.round(baseVelocity * 0.72)),
                    delayMs: 4,
                    durationMs: 48,
                });
            } else {
                const slideDir = Math.random() < 0.65 ? -1 : 1;
                const slideDuration = Math.round(50 + Math.random() * 30);
                upperNotes.forEach((note) => {
                    events.push({
                        note: Math.max(0, Math.min(127, note + slideDir)),
                        velocity: Math.max(25, Math.round(baseVelocity * 0.56)),
                        delayMs: 0,
                        durationMs: slideDuration,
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
            const effectiveStrumMs = isRolledArpPart ? Math.max(38, preset.strumMs * 1.4) : preset.strumMs;

            const reverseStrum = hitIdx % 2 === 1 && humanRatio > 0.45 && Math.random() < 0.35;
            const orderedFingers = reverseStrum ? [...targetNotes].reverse() : targetNotes;

            orderedFingers.forEach((note, fingerIdx) => {
                const isTopMelodyNote = note >= topNote;
                const isBass = note <= bassRoot;

                let fingerBalance = 0.88;
                if (isTopMelodyNote) fingerBalance = 1.14;
                else if (isBass) fingerBalance = 1.03;

                const strumOffset = fingerIdx * effectiveStrumMs * (0.55 + 0.5 * humanRatio);
                const timingJitter = (Math.random() * 2 - 1) * 11 * humanRatio;
                const delayMs = Math.max(0, Math.round(baseStartMs + strumOffset + timingJitter));

                const velJitter = (Math.random() * 2 - 1) * 12 * humanRatio;
                const rawVel = baseVelocity * hit.vel * phraseGain * fingerBalance + velJitter;
                const velocity = Math.max(24, Math.min(127, Math.round(rawVel)));

                const releaseJitter = (Math.random() * 2 - 1) * 20 * humanRatio;
                const durationMs = Math.max(40, Math.round(baseDurationMs + releaseJitter));

                events.push({ note, velocity, delayMs, durationMs });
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

    static #buildWrittenTimelineEvents(chord, stepDurationMs, humanRatio, baseVelocity) {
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

        chord.writtenEvents.forEach((wn) => {
            if ((wn.isGlissStart || wn.isGlissStop) && chord.articulation === 'glissando') {
                return;
            }

            const baseStartMs = wn.startFraction * stepDurationMs;
            const arpOffsetMs = wn.arpDir
                ? (wn.arpIndex || 0) * (26 + 14 * humanRatio)
                : 0;
            const timingJitter = (Math.random() * 2 - 1) * 9 * humanRatio;
            const delayMs = Math.max(0, Math.round(baseStartMs + arpOffsetMs + timingJitter));

            let gateRatio = 0.9;
            if (wn.isStaccato) gateRatio = 0.45;
            else if (wn.isTenuto) gateRatio = 0.98;

            const rawDurMs = wn.durationFraction * stepDurationMs * gateRatio;
            const releaseJitter = (Math.random() * 2 - 1) * 14 * humanRatio;
            const durationMs = Math.max(45, Math.round(rawDurMs + releaseJitter));

            const isDownbeat = wn.startFraction < 0.03;
            const isMelodyRegister = wn.midi >= 60;
            const balance = (isDownbeat ? 1.06 : 0.94) * (isMelodyRegister ? 1.06 : 0.92);
            const accentBoost = wn.isAccent ? 16 : 0;
            const velJitter = (Math.random() * 2 - 1) * 9 * humanRatio;

            const velocity = Math.max(
                24,
                Math.min(127, Math.round(baseVelocity * balance + accentBoost + velJitter))
            );

            events.push({
                note: wn.midi,
                velocity,
                delayMs,
                durationMs,
            });
        });

        return events;
    }

    static #buildArpeggiateRollEvents(notes, isDown, stepDurationMs, humanRatio, baseVelocity) {
        const ordered = [...notes].sort((a, b) => (isDown ? b - a : a - b));
        const spreadWindowMs = Math.min(stepDurationMs * 0.45, ordered.length * 65);
        const stepMs = ordered.length > 1 ? spreadWindowMs / (ordered.length - 1) : 0;

        return ordered.map((note, idx) => {
            const jitter = (Math.random() * 2 - 1) * 8 * humanRatio;
            const delayMs = Math.max(0, Math.round(idx * stepMs + jitter));
            const durationMs = Math.max(80, Math.round(stepDurationMs * 0.94 - delayMs));
            const accent = idx === ordered.length - 1 ? 1.12 : 0.88 + (idx / ordered.length) * 0.14;
            const velocity = Math.max(30, Math.min(127, Math.round(baseVelocity * accent)));

            return { note, velocity, delayMs, durationMs };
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
            const delayMs = Math.max(0, Math.round(idx * intervalMs));

            const durationMs = isTargetNote
                ? Math.max(120, Math.round(stepDurationMs * 0.92 - delayMs))
                : Math.max(45, Math.round(intervalMs * 2.2));

            const velCurve = isTargetNote ? 1.14 : (0.68 + progress * 0.32);
            const velJitter = (Math.random() * 2 - 1) * 8 * humanRatio;
            const velocity = Math.max(28, Math.min(127, Math.round(baseVelocity * velCurve + velJitter)));

            return { note, velocity, delayMs, durationMs };
        });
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
                const runNote = Math.max(36, Math.min(108, nextTop + semitoneOffset));
                const velCurve = 0.72 + idx * 0.08;
                events.push({
                    note: runNote,
                    velocity: Math.max(30, Math.min(127, Math.round(baseVelocity * velCurve))),
                    delayMs: Math.round(runStartMs + idx * noteStepMs),
                    durationMs: Math.max(45, Math.round(noteStepMs * 1.15)),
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
                    velocity: Math.max(35, Math.round(baseVelocity * (0.78 - idx * 0.05))),
                    delayMs: Math.round(startMs + idx * stepMs),
                    durationMs: Math.round(stepMs * 1.4),
                });
            });
            return;
        }

        if (transitionType < 0.72) {
            const approachDir = Math.random() < 0.65 ? -1 : 1;
            const passingStartMs = Math.round(stepDurationMs * 0.82);
            const passingDurMs = Math.max(60, Math.round(stepDurationMs * 0.16));

            nextNotes.forEach((targetNote, idx) => {
                const passingNote = Math.max(24, Math.min(108, targetNote + approachDir));
                events.push({
                    note: passingNote,
                    velocity: Math.max(28, Math.round(baseVelocity * 0.74)),
                    delayMs: passingStartMs + idx * 12,
                    durationMs: passingDurMs,
                });
            });
            return;
        }

        const walkSteps = nextBass > currentNotes[0] ? [-2, -1] : [2, 1];
        const walkStartMs = stepDurationMs * 0.75;
        const walkStepMs = stepDurationMs * 0.12;

        walkSteps.forEach((offset, idx) => {
            const bassWalkNote = Math.max(24, Math.min(96, nextBass + offset));
            events.push({
                note: bassWalkNote,
                velocity: Math.max(35, Math.round(baseVelocity * (0.82 + idx * 0.08))),
                delayMs: Math.round(walkStartMs + idx * walkStepMs),
                durationMs: Math.max(50, Math.round(walkStepMs * 0.95)),
            });
        });
    }
}