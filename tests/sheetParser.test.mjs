import test from 'node:test';
import assert from 'node:assert/strict';
import { SheetParserService } from '../public/js/services/SheetParserService.js';

test('SheetParserService parses chords, slash bass, rests, and repeats', () => {
    const steps = SheetParserService.parseProgression('[Verse]\n|: Cmaj7 | G/B | NC :| x2', {
        octave: 4,
        barsPerChord: 1,
        beatsPerBar: 4,
    });

    assert.equal(steps.length, 6);
    assert.equal(steps[0].section, 'Verse');
    assert.equal(steps[0].valid, true);
    assert.equal(steps[1].hasExplicitBass, true);
    assert.equal(steps[2].isRest, true);
    assert.equal(steps[3].symbol, 'Cmaj7');
});

test('SheetParserService parses arpeggios, glissandos, and directives', () => {
    const steps = SheetParserService.parseProgression('{bpm:128}\n| ~[C3G3B3E4] | ~v[A2E3G3C4] | C4~>G5 |', {
        octave: 4,
    });

    assert.equal(steps.length, 3);
    assert.equal(steps[0].bpmOverride, 128);
    assert.equal(steps[0].articulation, 'arp_up');
    assert.equal(steps[1].articulation, 'arp_down');
    assert.equal(steps[2].articulation, 'glissando');
    assert.deepEqual(steps[2].glissRange, [60, 79]);
});

test('SheetParserService voice leading keeps smooth register transitions', () => {
    const steps = SheetParserService.parseProgression('| Cmaj7 | Fmaj7 | Dm7 | G7 |', { octave: 4 });
    assert.equal(steps.length, 4);
    steps.forEach((step) => {
        assert.equal(step.valid, true);
        assert.ok(step.notes.length >= 4);
        step.notes.forEach((n) => {
            assert.ok(n >= 24 && n <= 108, `Expected note ${n} within piano register`);
        });
    });
});
