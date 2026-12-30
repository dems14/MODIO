import { ROOT_OFFSETS, CHORD_FORMULAS } from '../data/musicTheory.js';
import { GENRE_STYLES } from '../data/genreStyles.js';

export const DYNAMIC_VELOCITIES = Object.freeze({
    ppp: 20,
    pp: 33,
    p: 49,
    mp: 64,
    mf: 80,
    f: 96,
    ff: 112,
    fff: 124,
});

const SHARP_NAMES = Object.freeze(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']);
const FLAT_NAMES = Object.freeze(['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']);

// ii-V-I voicing families tailored to each Artist / Style
const TWO_FIVE_ONE_VOICINGS = Object.freeze({
    gospel: { major: ['m9', '13', 'maj9'], minor: ['m7b5', '7b9', 'm9'] },
    fusion: { major: ['m11', '7#9', 'maj13'], minor: ['m7b5', '7#9', 'm11'] },
    neosoul: { major: ['m11', '13', 'maj9'], minor: ['m7b5', '7b9', 'm11'] },
    romantic: { major: ['m7', '9', 'maj7'], minor: ['m7b5', '7b9', 'm7'] },
    latin: { major: ['m9', '7b9', 'maj9'], minor: ['m7b5', '7b9', 'm9'] },
    default: { major: ['m9', '13', 'maj9'], minor: ['m7b5', '7b9', 'm9'] },
});

const MACRO_RE =
    /(~~|~v|~)?(?:2-5-1|ii-V-I|ii-v-i|II-V-I)\(\s*([A-Ga-g])([#b]?)\s*(m|min|-)?\s*\)((?:\.|_|>|@(?:ppp|pp|p|mp|mf|fff|ff|f|\d{1,3}))*)/g;

const SUFFIX_RE =
    /(\.|_|>|@(?:ppp|pp|p|mp|mf|fff|ff|f|\d{1,3})|\^(?:iii|ii|iv|IV|vi|V|I|i)|\*\d+(?:\.\d+)?|\(\d+(?:\.\d+)?b\))$/i;

const GRACE_RE = /^\(([A-Ga-g][#b]?\d?(?:\s*[A-Ga-g][#b]?\d?)*)\)/;
const SINGLE_NOTE_RE = /^[A-Ga-g][#b]?[0-5]$/;
const MODIFIER_RE = /^(?:arp:(up|down|cascade|flourish)|(flourish))$/i;
const REST_RE = /^(NC|N\.C\.|REST|-)$/i;
const NOTE_LIST_RE = /^[A-Ga-g][#b]?\d?(?:\s*[A-Ga-g][#b]?\d?)*$/;

function voicingFamilyForStyle(styleKey = '') {
    const key = String(styleKey);
    const profile = GENRE_STYLES[key]?.artistProfile;
    if (profile === 'cory' || key === 'cory_henry') return 'gospel';
    if (profile === 'molina' || key === 'molina') return 'fusion';
    if (profile === 'clayderman' || key === 'bolero') return 'romantic';
    if (key.startsWith('neosoul') || key.startsWith('lofi')) return 'neosoul';
    if (key.startsWith('bossa') || ['salsa_montuno', 'latin_tumbao', 'cumbia', 'merengue'].includes(key)) return 'latin';
    return 'default';
}

function baseStep(overrides = {}) {
    return {
        symbol: '',
        notes: [],
        rootPitchClass: 0,
        hasExplicitBass: false,
        isRest: false,
        isWrittenStaff: false,
        isSingleNote: false,
        articulation: null,
        graceNotes: [],
        velocityOverride: null,
        velocityTag: null,
        isAccent: false,
        gate: null,
        flourish: null,
        romanLabel: null,
        valid: false,
        ...overrides,
    };
}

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

    static expandHarmonicMacros(text, style = 'cory_henry') {
        const family = TWO_FIVE_ONE_VOICINGS[voicingFamilyForStyle(style)] || TWO_FIVE_ONE_VOICINGS.default;

        return String(text).replace(MACRO_RE, (match, prefix = '', letter, acc = '', minorFlag, suffix = '') => {
            const keyName = letter.toUpperCase() + acc;
            const keyPc = ROOT_OFFSETS[keyName];
            if (keyPc === undefined) return match;

            const isMinor = Boolean(minorFlag);
            const useFlats =
                acc === 'b' ||
                keyName === 'F' ||
                (isMinor && ['C', 'D', 'G', 'F'].includes(keyName));
            const names = useFlats ? FLAT_NAMES : SHARP_NAMES;
            const qualities = isMinor ? family.minor : family.major;
            const romans = isMinor ? ['ii', 'V', 'i'] : ['ii', 'V', 'I'];
            const roots = [(keyPc + 2) % 12, (keyPc + 7) % 12, keyPc];

            return roots
                .map((pc, i) => `${prefix || ''}${names[pc]}${qualities[i]}^${romans[i]}${suffix || ''}`)
                .join(' | ');
        });
    }

    static parseGlissandoToken(token, defaultOctave = 4) {
        const glissMatch = token.match(/^([A-Ga-g][#b]?\d?)~>([A-Ga-g][#b]?\d?)$/);
        if (!glissMatch) return null;

        const startMidi = SheetParserService.singleNoteToMidi(glissMatch[1], defaultOctave);
        const endMidi = SheetParserService.singleNoteToMidi(glissMatch[2], defaultOctave);
        if (startMidi === null || endMidi === null) return null;

        return baseStep({
            symbol: `${glissMatch[1].toUpperCase()}~>${glissMatch[2].toUpperCase()}`,
            notes: [startMidi, endMidi],
            rootPitchClass: startMidi % 12,
            hasExplicitBass: true,
            isWrittenStaff: true,
            articulation: 'glissando',
            glissRange: [startMidi, endMidi],
            valid: true,
        });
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

        return baseStep({
            symbol: `[${noteTokens.join('')}]`,
            notes,
            rootPitchClass: notes[0] % 12,
            hasExplicitBass: true,
            isWrittenStaff: true,
            isSingleNote: notes.length === 1,
            valid: true,
        });
    }

    static parseSingleNoteToken(token, defaultOctave = 4) {
        if (!SINGLE_NOTE_RE.test(token)) return null;
        const midi = SheetParserService.singleNoteToMidi(token, defaultOctave);
        if (midi === null) return null;
        const display = token[0].toUpperCase() + token.slice(1);
        return baseStep({
            symbol: display,
            notes: [midi],
            rootPitchClass: midi % 12,
            hasExplicitBass: true,
            isWrittenStaff: true,
            isSingleNote: true,
            valid: true,
        });
    }

    static parseChordSymbol(symbol, octave = 4) {
        const clean = symbol.trim();
        if (!clean) return baseStep();

        if (REST_RE.test(clean)) {
            return baseStep({ symbol: 'N.C.', isRest: true, valid: true });
        }

        const match = clean.match(/^([A-Ga-g][#b]?)(.*?)(?:\/([A-Ga-g][#b]?))?$/);
        if (!match) return baseStep({ symbol: clean });

        const rawRoot = match[1][0].toUpperCase() + (match[1][1] || '');
        const quality = match[2] || '';
        const rawBass = match[3] ? match[3][0].toUpperCase() + (match[3][1] || '') : null;

        const rootSemitone = ROOT_OFFSETS[rawRoot];
        const intervals = CHORD_FORMULAS[quality];

        if (rootSemitone === undefined || !intervals) {
            return baseStep({ symbol: clean });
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

        return baseStep({
            symbol: clean,
            notes,
            rootPitchClass: rootSemitone,
            hasExplicitBass,
            valid: notes.length > 0,
        });
    }

    /**
     * Parses a single expressive token, e.g.:
     *   (F#4)G4   [C3G3B3E4]@mf   (B4)C5>@ff   C4.   Cmaj7_   ~Cmaj9   ~~G13   Dm9^ii   Am*2   Em(2b)
     */
    static parseExpressiveToken(rawToken, { octave = 4, defaultDurationFactor = 1, beatsPerBar = 4 } = {}) {
        let token = String(rawToken).trim();
        if (!token) return null;

        if (REST_RE.test(token)) {
            return { core: 'NC', step: baseStep({ symbol: 'N.C.', isRest: true, valid: true, durationFactor: defaultDurationFactor }) };
        }

        let durationFactor = defaultDurationFactor;
        let gate = null;
        let isAccent = false;
        let velocityOverride = null;
        let velocityTag = null;
        let romanLabel = null;

        // 1. Strip suffix modifiers from the end (order independent)
        let m;
        while ((m = token.match(SUFFIX_RE)) && m.index > 0) {
            const suffix = m[0];
            token = token.slice(0, m.index);

            if (suffix === '.') {
                gate = gate || 'staccato';
            } else if (suffix === '_') {
                gate = gate || 'legato';
            } else if (suffix === '>') {
                isAccent = true;
            } else if (suffix.startsWith('@')) {
                if (velocityOverride === null) {
                    const tag = suffix.slice(1).toLowerCase();
                    if (/^\d+$/.test(tag)) {
                        velocityOverride = Math.max(1, Math.min(127, parseInt(tag, 10)));
                        velocityTag = String(velocityOverride);
                    } else if (DYNAMIC_VELOCITIES[tag] !== undefined) {
                        velocityOverride = DYNAMIC_VELOCITIES[tag];
                        velocityTag = tag;
                    }
                }
            } else if (suffix.startsWith('^')) {
                romanLabel = romanLabel || suffix.slice(1);
            } else if (suffix.startsWith('*')) {
                durationFactor = parseFloat(suffix.slice(1)) || durationFactor;
            } else if (suffix.startsWith('(')) {
                const beats = parseFloat(suffix.slice(1));
                if (beats > 0) durationFactor = beats / Math.max(1, beatsPerBar);
            }
        }

        // 2. Prefix articulations & grace notes (either order)
        let explicitArticulation = null;
        let flourish = null;
        let graceNotes = [];
        let graceText = '';

        const consumePrefix = () => {
            if (token.startsWith('~~')) {
                flourish = flourish || 'flourish';
                token = token.slice(2);
                return true;
            }
            if (token.startsWith('~v')) {
                explicitArticulation = explicitArticulation || 'arp_down';
                token = token.slice(2);
                return true;
            }
            if (token.startsWith('~') && !token.startsWith('~>')) {
                explicitArticulation = explicitArticulation || 'arp_up';
                token = token.slice(1);
                return true;
            }
            const graceMatch = token.match(GRACE_RE);
            if (graceMatch && graceMatch[0].length < token.length) {
                const graceTokens = graceMatch[1].match(/[A-Ga-g][#b]?\d?/g) || [];
                graceNotes = graceTokens
                    .map((g) => SheetParserService.singleNoteToMidi(g, octave + 1))
                    .filter((n) => n !== null);
                graceText = graceTokens.map((g) => g[0].toUpperCase() + g.slice(1)).join('');
                token = token.slice(graceMatch[0].length);
                return true;
            }
            return false;
        };

        let guard = 0;
        while (guard++ < 4 && consumePrefix()) {
            // keep consuming stacked prefixes
        }

        const core = token;

        // 3. Core parse
        const parsed =
            SheetParserService.parseGlissandoToken(core, octave) ||
            SheetParserService.parseNoteClusterToken(core, octave) ||
            SheetParserService.parseSingleNoteToken(core, octave) ||
            SheetParserService.parseChordSymbol(core, octave);

        const articulation = parsed.articulation || explicitArticulation;
        let displaySymbol = parsed.symbol;
        if (flourish) displaySymbol = `~~${displaySymbol}`;
        else if (explicitArticulation === 'arp_down') displaySymbol = `~v${displaySymbol}`;
        else if (explicitArticulation === 'arp_up') displaySymbol = `~${displaySymbol}`;
        if (graceNotes.length) {
            displaySymbol = `(${graceText})${displaySymbol}`;
        }

        return {
            core,
            step: {
                ...parsed,
                symbol: displaySymbol,
                articulation,
                graceNotes,
                velocityOverride,
                velocityTag,
                isAccent,
                gate,
                flourish,
                romanLabel,
                durationFactor: Math.max(0.125, durationFactor),
            },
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

    static parseProgression(text, { octave = 4, barsPerChord = 1, beatsPerBar = 4, style = 'cory_henry' } = {}) {
        const withMacros = SheetParserService.expandHarmonicMacros(text, style);

        const expandedText = withMacros.replace(/\|:([\s\S]*?):\|(?:\s*x(\d+))?/gi, (_, body, countStr) => {
            const count = Math.max(1, Math.min(8, parseInt(countStr || '2', 10) || 2));
            return Array.from({ length: count }, () => body.trim()).join(' | ');
        });

        const rawSteps = [];
        let activeSection = '';
        let activeStyleOverride = null;
        let activeBpmOverride = null;
        let lastParsedStep = null;

        const lines = expandedText.split(/\r?\n/);

        lines.forEach((rawLine) => {
            let line = rawLine.trim();
            if (!line) return;

            const sectionMatch = line.match(/^\[([^\]]+)\]$/);
            if (sectionMatch && !NOTE_LIST_RE.test(sectionMatch[1].trim())) {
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
                const rawTokens =
                    chunk.match(/(?:~~|~v|~)?(?:\([^)\s]*\))?(?:~~|~v|~)?\[[^\]]+\][^\s|]*|\S+/g) || [];

                // Separate flourish modifier words (arp:up, arp:cascade, flourish) from playable tokens
                const playable = [];
                let pendingModifier = null;
                rawTokens.forEach((tok) => {
                    const modMatch = tok.match(MODIFIER_RE);
                    if (modMatch) {
                        const mode = (modMatch[1] || modMatch[2] || 'flourish').toLowerCase();
                        if (playable.length) {
                            playable[playable.length - 1].modifier = mode;
                        } else {
                            pendingModifier = mode;
                        }
                        return;
                    }
                    playable.push({ token: tok, modifier: pendingModifier });
                    pendingModifier = null;
                });

                if (!playable.length) return;
                const barShare = hasBars ? 1 / playable.length : 1;

                playable.forEach(({ token, modifier }) => {
                    const result = SheetParserService.parseExpressiveToken(token, {
                        octave,
                        defaultDurationFactor: barShare * barsPerChord,
                        beatsPerBar,
                    });
                    if (!result) return;

                    let step = result.step;
                    if (result.core === '%') {
                        step = lastParsedStep
                            ? { ...lastParsedStep, durationFactor: step.durationFactor }
                            : baseStep({ symbol: 'N.C.', isRest: true, valid: true, durationFactor: step.durationFactor });
                    } else if (step.valid && !step.isRest) {
                        lastParsedStep = step;
                    }

                    if (modifier) {
                        step = { ...step, flourish: modifier === 'flourish' ? 'flourish' : modifier };
                    }

                    rawSteps.push({
                        ...step,
                        section: activeSection,
                        styleOverride: activeStyleOverride,
                        bpmOverride: activeBpmOverride,
                    });
                });
            });
        });

        return SheetParserService.applyVoiceLeading(rawSteps, octave);
    }
}
