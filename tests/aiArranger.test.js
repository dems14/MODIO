'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    AiArrangerService,
    AI_ARRANGER_RESPONSE_SCHEMA,
} = require('../src/services/AiArrangerService');

test('AiArrangerService returns 503 when GEMINI_API_KEY is missing', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
        const svc = new AiArrangerService({ apiKey: '' });
        assert.equal(svc.isConfigured(), false);
        await assert.rejects(
            () => svc.arrange({ userPrompt: 'Add a 2-5-1 turnaround' }),
            (err) => err.statusCode === 503 && /GEMINI_API_KEY/i.test(err.message)
        );
    } finally {
        if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
});

test('AiArrangerService returns 400 for empty payload or unsupported audio MIME', async () => {
    const svc = new AiArrangerService({
        clientFactory: async () => ({ models: { generateContent: async () => ({ text: '{}' }) } }),
    });

    await assert.rejects(
        () => svc.arrange({}),
        (err) => err.statusCode === 400
    );

    await assert.rejects(
        () => svc.arrange({
            audioData: { base64: 'AAAA', mimeType: 'audio/flac' },
        }),
        (err) => err.statusCode === 400 && /Unsupported audio MIME/i.test(err.message)
    );
});

test('AiArrangerService invokes gemini-helium with LOW thinking, schema, MIDI summary, and audio', async () => {
    let capturedRequest = null;
    const svc = new AiArrangerService({
        clientFactory: async () => ({
            models: {
                generateContent: async (req) => {
                    capturedRequest = req;
                    return {
                        text: JSON.stringify({
                            updatedNotation: '| ~Cmaj9@mp | 2-5-1(C) | ~~G13>@f |',
                            summary: 'Added a rolled Cmaj9 opening and gospel 2-5-1 turnaround.',
                            suggestedChanges: [
                                'Rolled opening chord (~Cmaj9@mp)',
                                'Inserted 2-5-1(C) turnaround',
                                'Added accented flourish on G13',
                            ],
                            recommendedSettings: {
                                chordRollMs: 95,
                                humanizePercent: -10,
                                dynamicsCurve: 'melody',
                            },
                        }),
                    };
                },
            },
        }),
    });

    const result = await svc.arrange({
        currentNotation: '| Cmaj7 | G7 |',
        recordedMidiSummary: {
            mode: 'freetime',
            bpm: 98,
            barCount: 2,
            eventCount: 4,
            events: [{ note: 'C4', midi: 60, startMs: 0, durationMs: 420, velocity: 92 }],
        },
        audioData: {
            base64: 'data:audio/webm;codecs=opus;base64,QUJD',
            mimeType: 'audio/webm;codecs=opus',
        },
        userPrompt: 'Make it soulful with a turnaround',
        songSettings: { bpm: 98, timeSig: '4/4', style: 'cory_henry', humanize: 70, chordRoll: 18, dynamicsCurve: 'natural' },
    });

    assert.equal(capturedRequest.model, 'gemini-helium');
    assert.deepEqual(capturedRequest.config.thinkingConfig, { thinkingLevel: 'LOW' });
    assert.equal(capturedRequest.config.responseMimeType, 'application/json');
    assert.deepEqual(capturedRequest.config.responseSchema, AI_ARRANGER_RESPONSE_SCHEMA);
    assert.ok(typeof capturedRequest.config.systemInstruction === 'string' && capturedRequest.config.systemInstruction.includes('2-5-1'));

    const parts = capturedRequest.contents[0].parts;
    assert.equal(parts.length, 2);
    assert.ok(parts[0].text.includes('Last Recorded MIDI Take Summary:'));
    assert.ok(parts[0].text.includes('Make it soulful with a turnaround'));
    assert.deepEqual(parts[1], {
        inlineData: { mimeType: 'audio/webm', data: 'QUJD' },
    });

    assert.equal(result.updatedNotation, '| ~Cmaj9@mp | 2-5-1(C) | ~~G13>@f |');
    assert.equal(result.suggestedChanges.length, 3);
    assert.deepEqual(result.recommendedSettings, {
        chordRollMs: 60,
        humanizePercent: 0,
        dynamicsCurve: 'melody',
    });
});
