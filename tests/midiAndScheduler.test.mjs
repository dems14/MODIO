import test from 'node:test';
import assert from 'node:assert/strict';
import { MidiExportService } from '../public/js/services/MidiExportService.js';
import { PerformanceEngine } from '../public/js/services/PerformanceEngine.js';
import { SheetParserService } from '../public/js/services/SheetParserService.js';
import { GrandStaffRenderer } from '../public/js/views/GrandStaffRenderer.js';
import { PlaybackScheduler } from '../public/js/services/PlaybackScheduler.js';

test('MidiExportService encodes VLQ values per SMF spec', () => {
    assert.deepEqual(MidiExportService.encodeVlq(0), [0x00]);
    assert.deepEqual(MidiExportService.encodeVlq(127), [0x7f]);
    assert.deepEqual(MidiExportService.encodeVlq(128), [0x81, 0x00]);
    assert.deepEqual(MidiExportService.encodeVlq(480), [0x83, 0x60]);
});

test('MidiExportService builds valid Standard MIDI File bytes', () => {
    const parsedChords = SheetParserService.parseProgression('| Cmaj7 | Am7 |', { octave: 4 });
    const bytes = MidiExportService.buildMidiBytes(
        {
            parsedChords,
            bpm: 120,
            beatsPerBar: 4,
            beatUnit: 4,
            channel: 0,
            buildStepEvents: (chord, durMs, idx, next) =>
                PerformanceEngine.buildStepEvents(chord, durMs, {
                    barIndex: idx,
                    nextChord: next,
                    style: 'block',
                    humanize: 0,
                }),
        },
        'Test Song'
    );

    assert.ok(bytes instanceof Uint8Array);
    // Header "MThd"
    assert.equal(String.fromCharCode(...bytes.slice(0, 4)), 'MThd');
    // Track "MTrk" starts at offset 14
    assert.equal(String.fromCharCode(...bytes.slice(14, 18)), 'MTrk');
    // Ends with Meta End-of-Track: 0xFF 0x2F 0x00
    assert.deepEqual(Array.from(bytes.slice(-3)), [0xff, 0x2f, 0x00]);
    assert.ok(bytes.length > 40);
});

test('GrandStaffRenderer emits measure groups for incremental highlighting', () => {
    const { svg } = GrandStaffRenderer.render(
        [
            { symbol: 'Cmaj7', notes: [60, 64, 67, 71], valid: true, isRest: false },
            { symbol: 'NC', notes: [], valid: true, isRest: true },
        ],
        { activeIndex: 0, containerWidth: 420 }
    );
    assert.ok(svg.includes('class="pentagram-measure is-playing" data-step="0"'));
    assert.ok(svg.includes('class="pentagram-measure" data-step="1"'));
    assert.ok(svg.includes('pentagram-playhead'));
});

test('PlaybackScheduler reference-counts overlapping same-pitch notes', async () => {
    const sent = [];
    const fakeModel = {
        isPlaying: false,
        currentStepIndex: -1,
        loop: false,
        parsedChords: [{ symbol: 'C', notes: [60], valid: true }],
        getStepDurationMs: () => 500,
        buildStepEvents: () => [
            { note: 60, velocity: 100, delayMs: 0, durationMs: 60 },
            { note: 60, velocity: 110, delayMs: 25, durationMs: 80 },
        ],
    };

    const sched = new PlaybackScheduler({
        chordModel: fakeModel,
        sendMidi: (msg) => sent.push(msg.type),
    });

    sched.start(0);
    await new Promise((r) => setTimeout(r, 170));
    sched.stop();

    assert.deepEqual(sent, ['noteon', 'noteoff', 'noteon', 'noteoff']);
});
