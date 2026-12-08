import { ROOT_OFFSETS, CHORD_FORMULAS } from '../data/musicTheory.js';
import { GENRE_STYLES } from '../data/genreStyles.js';

export class SheetParserService {
    static singleNoteToMidi(token, defaultOctave = 4) {
        const m = token.trim().match(/^([A-Ga-g])([#b]?)(\d?)$/);
        if (!m) return null;
        const step = m[1].toUpperCase();
        const acc = m[2] || '';
        const oct = m[3] ? parseInt(m[3], 10) : defaultOctave;
        const semitone = ROOT_OFFSETS[`${step}${acc}`];
        if (semitone === undefined) return null;
        const midi = (oct + 1) * 12 + semitone;
        return midi >= 0 && midi <= 127 ? midi : null;
    }

    static parseGlissandoToken(token, defaultOctave = 4) {
        const glissMatch = token.match(/^([A-Ga-g][#b]?\d?)~>([A-Ga-g][#b]?\d?)$/);
        if (!glissMatch) return null;

        const startMidi = SheetParserService.singleNoteToMidi(glissMatch[1], defaultOctave);
        const endMidi = SheetParserService.singleNoteToMidi(glissMatch[2], defaultOctave);
        if (startMidi === null || endMidi === null) return null;

        return {
            symbol: `${glissMatch[1].toUpperCase()}~>${glissMatch[2].toUpperCase()}`,
            notes: [startMidi, endMidi],
            rootPitchClass: startMidi % 12,
            hasExplicitBass: true,
            isRest: false,
            isWrittenStaff: true,
            articulation: 'glissando',
            glissRange: [startMidi, endMidi],
            valid: true,
        };
    }

    static parseNoteClusterToken(token, defaultOctave = 4) {
        const clusterMatch = token.match(/^\[([A-Ga-g][#b]?\d?(?:\s*[A-Ga-g][#b]?\d?)*)\]$/);
        if (!clusterMatch) return null;

        const noteTokens = clusterMatch[1].match(/[A-Ga-g][#b]?\d?/g) || [];
        const notes = noteTokens
            .map((nt) => SheetParserService.singleNoteToMidi(nt, defaultOctave))
            .filter((n) => n !== null)
            .sort((a, b) => a - b);

        if (!notes.length) return null;

        return {
            symbol: noteTokens.join(' '),
            notes,
            rootPitchClass: notes[0] % 12,
            hasExplicitBass: true,
            isRest: false,
            isWrittenStaff: true,
            articulation: null,
            valid: true,
        };
    }

    static parseChordSymbol(symbol, octave = 4) {
        const clean = symbol.trim();
        if (!clean) {
            return {
                symbol: '',
                notes: [],
                rootPitchClass: 0,
                hasExplicitBass: false,
                isRest: false,
                isWrittenStaff: false,
                articulation: null,
                valid: false,
            };
        }

        if (/^(NC|N\.C\.|REST|-)$/i.test(clean)) {
            return {
                symbol: 'N.C.',
                notes: [],
                rootPitchClass: 0,
                hasExplicitBass: false,
                isRest: true,
                isWrittenStaff: false,
                articulation: null,
                valid: true,
            };
        }

        const match = clean.match(/^([A-Ga-g][#b]?)(.*?)(?:\/([A-Ga-g][#b]?))?$/);
        if (!match) {
            return {
                symbol: clean,
                notes: [],
                rootPitchClass: 0,
                hasExplicitBass: false,
                isRest: false,
                isWrittenStaff: false,
                articulation: null,
                valid: false,
            };
        }

        const rawRoot = match[1][0].toUpperCase() + (match[1][1] || '');
        const quality = match[2] || '';
        const rawBass = match[3] ? match[3][0].toUpperCase() + (match[3][1] || '') : null;

        const rootSemitone = ROOT_OFFSETS[rawRoot];
        const intervals = CHORD_FORMULAS[quality];

        if (rootSemitone === undefined || !intervals) {
            return {
                symbol: clean,
                notes: [],
                rootPitchClass: 0,
                hasExplicitBass: false,
                isRest: false,
                isWrittenStaff: false,
                articulation: null,
                valid: false,
            };
        }

        const baseMidi = (octave + 1) * 12 + rootSemitone;
        const notes = intervals
            .map((interval) => baseMidi + interval)
            .filter((n) => n >= 0 && n <= 127);

        let hasExplicitBass = false;
        if (rawBass && ROOT_OFFSETS[rawBass] !== undefined) {
            const bassSemitone = ROOT_OFFSETS[rawBass];
            let bassNote = octave * 12 + bassSemitone;
            while (bassNote >= baseMidi) bassNote -= 12;
            if (bassNote >= 0) {
                const existingIdx = notes.indexOf(bassNote);
                if (existingIdx !== -1) notes.splice(existingIdx, 1);
                notes.unshift(bassNote);
                hasExplicitBass = true;
            }
        }

        return {
            symbol: clean,
            notes,
            rootPitchClass: rootSemitone,
            hasExplicitBass,
            isRest: false,
            isWrittenStaff: false,
            articulation: null,
            valid: notes.length > 0,
        };
    }

    static applyVoiceLeading(chords, octave = 4) {
        const registerMin = Math.max(24, (octave + 1) * 12 - 5);
        const registerMax = Math.min(108, (octave + 2) * 12 + 4);
        let prevUpperNotes = null;

        return chords.map((chord) => {
            if (!chord.valid || chord.isRest || !chord.notes.length) return chord;

            if (chord.isWrittenStaff) {
                prevUpperNotes = chord.notes.length > 1 ? chord.notes.slice(1) : [...chord.notes];
                return chord;
            }

            const bassNote = chord.hasExplicitBass ? chord.notes[0] : null;
            const upperRaw = chord.hasExplicitBass ? chord.notes.slice(1) : [...chord.notes];

            if (!prevUpperNotes) {
                const initialUpper = upperRaw
                    .map((n) => {
                        let shifted = n;
                        while (shifted > registerMax) shifted -= 12;
                        while (shifted < registerMin) shifted += 12;
                        return shifted;
                    })
                    .sort((a, b) => a - b);

                prevUpperNotes = initialUpper;
                return {
                    ...chord,
                    notes: bassNote !== null ? [bassNote, ...initialUpper] : initialUpper,
                };
            }

            const prevAvg = prevUpperNotes.reduce((sum, n) => sum + n, 0) / prevUpperNotes.length;
            const usedNotes = new Set();

            const voicedUpper = upperRaw
                .map((rawNote) => {
                    const pitchClass = ((rawNote % 12) + 12) % 12;
                    let bestCandidate = rawNote;
                    let bestScore = Infinity;

                    for (let oct = 1; oct <= 8; oct++) {
                        const candidate = oct * 12 + pitchClass;
                        if (candidate < registerMin || candidate > registerMax) continue;
                        if (bassNote !== null && candidate <= bassNote) continue;

                        const nearestPrevDist = Math.min(
                            ...prevUpperNotes.map((prev) => Math.abs(candidate - prev))
                        );
                        const centerPull = Math.abs(candidate - prevAvg) * 0.25;
                        const duplicatePenalty = usedNotes.has(candidate) ? 24 : 0;
                        const score = nearestPrevDist + centerPull + duplicatePenalty;

                        if (score < bestScore) {
                            bestScore = score;
                            bestCandidate = candidate;
                        }
                    }

                    usedNotes.add(bestCandidate);
                    return bestCandidate;
                })
                .sort((a, b) => a - b);

            prevUpperNotes = voicedUpper;

            return {
                ...chord,
                notes: bassNote !== null ? [bassNote, ...voicedUpper] : voicedUpper,
            };
        });
    }

    static parseProgression(text, { octave = 4, barsPerChord = 1, beatsPerBar = 4 } = {}) {
        const expandedText = text.replace(/\|:([\s\S]*?):\|(?:\s*x(\d+))?/gi, (_, body, countStr) => {
            const count = Math.max(1, Math.min(8, parseInt(countStr || '2', 10) || 2));
            return Array.from({ length: count }, () => body.trim()).join(' | ');
        });

        const rawSteps = [];
        let activeSection = '';
        let activeStyleOverride = null;
        let activeBpmOverride = null;
        let lastValidChordToken = 'NC';

        const lines = expandedText.split(/\r?\n/);

        lines.forEach((rawLine) => {
            let line = rawLine.trim();
            if (!line) return;

            const sectionMatch = line.match(/^\[([^\]]+)\]$/);
            if (sectionMatch) {
                activeSection = sectionMatch[1].trim();
                return;
            }

            line = line.replace(/\{(style|bpm)\s*:\s*([^}]+)\}/gi, (_, key, val) => {
                const k = key.toLowerCase();
                const v = val.trim();
                if (k === 'style' && v in GENRE_STYLES) activeStyleOverride = v;
                if (k === 'bpm') {
                    const num = Number(v);
                    if (!Number.isNaN(num) && num >= 20 && num <= 300) activeBpmOverride = num;
                }
                return '';
            }).trim();

            if (!line) return;

            const hasBars = line.includes('|');
            const barChunks = hasBars
                ? line.split('|').map((b) => b.trim()).filter(Boolean)
                : line.split(/,+|\s{2,}/).map((b) => b.trim()).filter(Boolean);

            barChunks.forEach((chunk) => {
                const tokensInBar = chunk.match(/~v?\[[^\]]+\]|\[[^\]]+\]|\S+/g) || [];
                const barShare = hasBars ? (1 / Math.max(1, tokensInBar.length)) : 1;

                tokensInBar.forEach((rawToken) => {
                    let token = rawToken;
                    let durationFactor = barShare * barsPerChord;

                    const barMultMatch = token.match(/^(.+?)\*(\d+(?:\.\d+)?)$/);
                    const beatMultMatch = token.match(/^(.+?)\((\d+(?:\.\d+)?)b\)$/i);

                    if (barMultMatch) {
                        token = barMultMatch[1];
                        durationFactor = parseFloat(barMultMatch[2]);
                    } else if (beatMultMatch) {
                        token = beatMultMatch[1];
                        durationFactor = parseFloat(beatMultMatch[2]) / beatsPerBar;
                    }

                    if (token === '%') {
                        token = lastValidChordToken;
                    } else {
                        lastValidChordToken = token;
                    }

                    let explicitArticulation = null;
                    let cleanSymbol = token;
                    if (cleanSymbol.startsWith('~v')) {
                        explicitArticulation = 'arp_down';
                        cleanSymbol = cleanSymbol.slice(2);
                    } else if (cleanSymbol.startsWith('~') && !cleanSymbol.includes('~>')) {
                        explicitArticulation = 'arp_up';
                        cleanSymbol = cleanSymbol.slice(1);
                    }

                    const parsed =
                        SheetParserService.parseGlissandoToken(cleanSymbol, octave) ||
                        SheetParserService.parseNoteClusterToken(cleanSymbol, octave) ||
                        SheetParserService.parseChordSymbol(cleanSymbol, octave);

                    const articulation = parsed.articulation || explicitArticulation;
                    const displaySymbol = explicitArticulation === 'arp_down'
                        ? `~v${parsed.symbol}`
                        : explicitArticulation === 'arp_up'
                            ? `~${parsed.symbol}`
                            : parsed.symbol;

                    rawSteps.push({
                        ...parsed,
                        symbol: displaySymbol,
                        articulation,
                        section: activeSection,
                        durationFactor: Math.max(0.125, durationFactor),
                        styleOverride: activeStyleOverride,
                        bpmOverride: activeBpmOverride,
                    });
                });
            });
        });

        return SheetParserService.applyVoiceLeading(rawSteps, octave);
    }
}