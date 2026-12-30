import { GENRE_STYLES } from '../data/genreStyles.js';
import { SheetParserService } from '../services/SheetParserService.js';
import { MusicXmlService } from '../services/MusicXmlService.js';
import { PerformanceEngine, DYNAMICS_CURVE_OPTIONS } from '../services/PerformanceEngine.js';

const VALID_DYNAMICS = DYNAMICS_CURVE_OPTIONS.map((o) => o.value);

export { GENRE_STYLES };

const CHORD_STORAGE_KEY = 'wifi_midi_chord_sequencer_v3';

const DEFAULT_SHEET = `[Intro - Roll & Flourish]
| ~[C3G3B3E4]@mp | ~v[A2E3G3C4] | C4~>G5 | ~~G13@f |

[Verse - Gospel 2-5-1]
|: 2-5-1(C) | (B4)C5>@ff E5 G5. C5_ :| x2`;

const DEFAULT_CONFIG = Object.freeze({
    progressionText: DEFAULT_SHEET,
    bpm: 105,
    beatsPerBar: 4,
    beatUnit: 4,
    octave: 4,
    barsPerChord: 1,
    velocity: 96,
    style: 'cory_henry',
    humanize: 70,
    strumMs: 18,
    dynamicsCurve: 'natural',
    loop: true,
});

export class ChordSequencerModel {
    constructor() {
        const saved = this.#load();
        this.progressionText = saved.progressionText;
        this.bpm = saved.bpm;
        this.beatsPerBar = saved.beatsPerBar;
        this.beatUnit = saved.beatUnit;
        this.octave = saved.octave;
        this.barsPerChord = saved.barsPerChord;
        this.velocity = saved.velocity;
        this.style = saved.style in GENRE_STYLES ? saved.style : 'cory_henry';
        this.humanize = saved.humanize;
        this.strumMs = Math.max(0, Math.min(60, Number(saved.strumMs) || 0));
        this.dynamicsCurve = VALID_DYNAMICS.includes(saved.dynamicsCurve) ? saved.dynamicsCurve : 'natural';
        this.loop = saved.loop;

        this.isPlaying = false;
        this.currentStepIndex = -1;
        this.parsedChords = this.parseProgression(this.progressionText, this.octave);
    }

    static parseMusicXmlTimeline(xmlString) {
        return MusicXmlService.parseMusicXmlTimeline(xmlString);
    }

    parseProgression(text, octave = this.octave) {
        return SheetParserService.parseProgression(text, {
            octave,
            barsPerChord: this.barsPerChord,
            beatsPerBar: this.beatsPerBar,
            style: this.style,
        });
    }

    exportToMusicXml(title = 'MODIO Session') {
        return MusicXmlService.exportToMusicXml(
            {
                parsedChords: this.parsedChords,
                bpm: this.bpm,
                beatsPerBar: this.beatsPerBar,
                beatUnit: this.beatUnit,
            },
            title
        );
    }

    loadImportedScore({ sheetText, timelineSteps, bpm, beatsPerBar, beatUnit }) {
        this.progressionText = sheetText;
        if (bpm) this.bpm = Math.max(20, Math.min(300, Number(bpm)));
        if (beatsPerBar) this.beatsPerBar = Math.max(1, Math.min(16, Number(beatsPerBar)));
        if (beatUnit && [2, 4, 8, 16].includes(Number(beatUnit))) this.beatUnit = Number(beatUnit);

        this.parsedChords = Array.isArray(timelineSteps) && timelineSteps.length
            ? timelineSteps
            : this.parseProgression(this.progressionText, this.octave);

        this.#save();
    }

    updateSettings(partial) {
        if (partial.progressionText !== undefined) this.progressionText = partial.progressionText;
        if (partial.bpm !== undefined) this.bpm = Math.max(20, Math.min(300, Number(partial.bpm) || 110));
        if (partial.beatsPerBar !== undefined) this.beatsPerBar = Math.max(1, Math.min(16, Number(partial.beatsPerBar) || 4));
        if (partial.beatUnit !== undefined) this.beatUnit = [2, 4, 8, 16].includes(Number(partial.beatUnit)) ? Number(partial.beatUnit) : 4;
        if (partial.octave !== undefined) this.octave = Math.max(1, Math.min(7, Number(partial.octave) || 4));
        if (partial.barsPerChord !== undefined) this.barsPerChord = Math.max(0.25, Math.min(8, Number(partial.barsPerChord) || 1));
        if (partial.style !== undefined && partial.style in GENRE_STYLES) this.style = partial.style;
        if (partial.humanize !== undefined) this.humanize = Math.max(0, Math.min(100, Number(partial.humanize) || 0));
        if (partial.strumMs !== undefined) this.strumMs = Math.max(0, Math.min(60, Number(partial.strumMs) || 0));
        if (partial.dynamicsCurve !== undefined && VALID_DYNAMICS.includes(partial.dynamicsCurve)) {
            this.dynamicsCurve = partial.dynamicsCurve;
        }
        if (partial.loop !== undefined) this.loop = Boolean(partial.loop);

        const hasImportedTimeline = this.parsedChords.some((c) => Array.isArray(c.writtenEvents));
        const onlyLiveParamChanged =
            partial.progressionText === undefined &&
            partial.octave === undefined &&
            partial.barsPerChord === undefined;

        if (!hasImportedTimeline || !onlyLiveParamChanged) {
            this.parsedChords = this.parseProgression(this.progressionText, this.octave);
        }
        this.#save();
    }

    getStepDurationMs(stepIndex = this.currentStepIndex) {
        const step = this.parsedChords[stepIndex];
        const effectiveBpm = step?.bpmOverride || this.bpm;
        const factor = step?.durationFactor ?? this.barsPerChord;

        const quarterNoteMs = 60000 / effectiveBpm;
        const beatUnitMs = quarterNoteMs * (4 / this.beatUnit);
        return beatUnitMs * this.beatsPerBar * factor;
    }

    buildStepEvents(chord, stepDurationMs, barIndex = 0, nextChord = null) {
        const effectiveBpm = chord?.bpmOverride || this.bpm;
        const beatMs = (60000 / effectiveBpm) * (4 / this.beatUnit);
        return PerformanceEngine.buildStepEvents(chord, stepDurationMs, {
            barIndex,
            nextChord,
            style: this.style,
            humanize: this.humanize,
            velocity: this.velocity,
            strumMs: this.strumMs,
            dynamicsCurve: this.dynamicsCurve,
            beatsPerBar: this.beatsPerBar,
            beatMs,
        });
    }

    #load() {
        try {
            const raw = localStorage.getItem(CHORD_STORAGE_KEY);
            return raw ? { ...DEFAULT_CONFIG, ...JSON.parse(raw) } : { ...DEFAULT_CONFIG };
        } catch {
            return { ...DEFAULT_CONFIG };
        }
    }

    #save() {
        localStorage.setItem(
            CHORD_STORAGE_KEY,
            JSON.stringify({
                progressionText: this.progressionText,
                bpm: this.bpm,
                beatsPerBar: this.beatsPerBar,
                beatUnit: this.beatUnit,
                octave: this.octave,
                barsPerChord: this.barsPerChord,
                velocity: this.velocity,
                style: this.style,
                humanize: this.humanize,
                strumMs: this.strumMs,
                dynamicsCurve: this.dynamicsCurve,
                loop: this.loop,
            })
        );
    }
}