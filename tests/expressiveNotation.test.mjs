import test from 'node:test';
import assert from 'node:assert/strict';
import { SheetParserService } from '../public/js/services/SheetParserService.js';
import { PerformanceEngine } from '../public/js/services/PerformanceEngine.js';
import { GrandStaffRenderer } from '../public/js/views/GrandStaffRenderer.js';

const parse = (text, opts = {}) => SheetParserService.parseProgression(text, { octave: 4, ...opts });

test('2-5-1 macro expands to style-tailored voice-led ii-V-I voicings', () => {
    const major = parse('| 2-5-1(C) |', { style: 'cory_henry' });
    assert.deepEqual(major.map((s) => s.symbol), ['Dm9', 'G13', 'Cmaj9']);
    assert.deepEqual(major.map((s) => s.romanLabel), ['ii', 'V', 'I']);
    major.forEach((s) => assert.equal(s.valid, true));

    const minor = parse('| ii-V-I(Am) |', { style: 'cory_henry' });
    assert.deepEqual(minor.map((s) => s.symbol), ['Bm7b5', 'E7b9', 'Am9']);

    const flatKey = parse('2-5-1(Bb)', { style: 'molina' });
    assert.deepEqual(flatKey.map((s) => s.symbol), ['Cm11', 'F7#9', 'Bbmaj13']);
});

test('Standalone notes, grace notes, velocity and accents parse correctly', () => {
    const [grace] = parse('| (F#4)G4 |');
    assert.equal(grace.isSingleNote, true);
    assert.deepEqual(grace.notes, [67]);
    assert.deepEqual(grace.graceNotes, [66]);

    const [cluster] = parse('| [C3G3B3E4]@mf |');
    assert.equal(cluster.velocityOverride, 80);
    assert.equal(cluster.velocityTag, 'mf');

    const [accented] = parse('| (B4)C5>@ff |');
    assert.equal(accented.isAccent, true);
    assert.equal(accented.velocityOverride, 112);
    assert.deepEqual(accented.graceNotes, [71]);
    assert.deepEqual(accented.notes, [72]);

    const [numeric] = parse('| Cmaj7@100 |');
    assert.equal(numeric.velocityOverride, 100);

    // Dominant 7th chord symbols must not be mistaken for single notes
    const [dom7] = parse('| C7 |');
    assert.equal(dom7.isSingleNote, false);
    assert.equal(dom7.notes.length, 4);
});

test('Articulations and flourish directives map to playback fields', () => {
    const steps = parse('| C4. Cmaj7_ ~Cmaj9 ~~G13 | Am9 arp:cascade | arp:up Fmaj7 |');
    assert.equal(steps[0].gate, 'staccato');
    assert.equal(steps[1].gate, 'legato');
    assert.equal(steps[2].articulation, 'arp_up');
    assert.equal(steps[3].flourish, 'flourish');
    assert.equal(steps[4].flourish, 'cascade');
    assert.equal(steps[5].flourish, 'up');
    assert.equal(steps.length, 6);
    assert.ok(Math.abs(steps[0].durationFactor - 0.25) < 1e-9);
});

test('Engine: grace note lands 30-45ms before target at softer velocity', () => {
    const [step] = parse('| (B4)C5@f |');
    const events = PerformanceEngine.buildStepEvents(step, 2000, { humanize: 0, strumMs: 0, dynamicsCurve: 'flat' });
    const grace = events.find((e) => e.note === 71);
    const target = events.find((e) => e.note === 72);
    const lead = target.delayMs - grace.delayMs;
    assert.ok(lead >= 30 && lead <= 45, `grace lead ${lead}ms`);
    assert.ok(grace.velocity < target.velocity);
});

test('Engine: chord roll staggers attacks and melody boost lifts the top voice', () => {
    const [step] = parse('| [C3E3G3B3] |');
    const events = PerformanceEngine.buildStepEvents(step, 2000, {
        style: 'block',
        humanize: 0,
        strumMs: 40,
        dynamicsCurve: 'melody',
    });
    const byNote = [...events].sort((a, b) => a.note - b.note);
    for (let i = 1; i < byNote.length; i++) {
        assert.ok(byNote[i].delayMs > byNote[i - 1].delayMs, 'bass-to-treble roll');
    }
    const top = byNote[byNote.length - 1];
    const inner = byNote[1];
    assert.ok(top.velocity > inner.velocity, 'top-note melody boost');
});

test('Engine: staccato shortens gates and flourish ramps velocity upward', () => {
    const [stac] = parse('| Cmaj7. |');
    const [normal] = parse('| Cmaj7 |');
    const opts = { style: 'block', humanize: 0, strumMs: 0, dynamicsCurve: 'flat' };
    const stacMax = Math.max(...PerformanceEngine.buildStepEvents(stac, 2000, opts).map((e) => e.durationMs));
    const normMax = Math.max(...PerformanceEngine.buildStepEvents(normal, 2000, opts).map((e) => e.durationMs));
    assert.ok(stacMax < normMax * 0.5);

    const [flourish] = parse('| Cmaj9 arp:up |');
    const run = PerformanceEngine.buildStepEvents(flourish, 2000, { humanize: 0, dynamicsCurve: 'flat' })
        .sort((a, b) => a.delayMs - b.delayMs);
    assert.ok(run.length > flourish.notes.length, 'run extends beyond chord tones');
    assert.ok(run[run.length - 1].velocity > run[0].velocity, 'crescendo run');
});

test('Grand Staff renders grace notes, flourish markers, and roman labels', () => {
    const steps = parse('| (F#4)G4@mf | ~~G13 | 2-5-1(C) |');
    const { svg } = GrandStaffRenderer.render(steps, { containerWidth: 900 });
    assert.ok(svg.includes('flourish'));
    assert.ok(svg.includes('>mf<'));
    assert.ok(svg.includes('>ii<'));
    assert.ok(svg.includes('rx="3"'), 'grace notehead rendered');
});
