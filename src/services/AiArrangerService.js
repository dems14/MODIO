'use strict';

const ALLOWED_AUDIO_MIMES = new Set([
    'audio/webm',
    'audio/wav',
    'audio/x-wav',
    'audio/mp3',
    'audio/mpeg',
    'audio/ogg',
    'audio/mp4',
    'audio/m4a',
]);

const VALID_DYNAMICS_CURVES = new Set(['natural', 'backbeat', 'melody', 'flat']);

const AI_ARRANGER_SYSTEM_INSTRUCTION = `You are MODIO's expert studio pianist, gospel/jazz arranger, and MIDI notation specialist.
Your job is to refine, reharmonize, transcribe, or generate expressive chord and melody charts using MODIO's exact Chord Notation DSL.

MODIO Chord Notation Grammar:
- Sections: [Intro], [Verse], [Chorus], [Bridge], [Outro] on their own line.
- Measures: separated by | barlines, e.g. | Cmaj9 | Am7 | Dm9 | G13 |.
- Repeats: |: Cmaj9 | Am7 | Dm9 | G13 :| x2.
- Chord symbols: root + quality + optional /bass (e.g., Cmaj9, Dm11, G13, G7b9, G7#9, Fmaj7/A, Bm7b5, Am9, NC for rest, % for repeat previous bar).
- Explicit chord clusters: [C3G3B3E4] (sorted low to high with octave numbers).
- Standalone melody notes (octaves 0-5): C4, Eb4, G5 (for octave 6+ use single-note cluster [C6]).
- Grace notes: parenthesized note(s) immediately before target, e.g. (F#4)G4 or (B4)C5>@ff.
- Velocity & Accents: @pp, @p, @mp, @mf, @f, @ff, numeric @0-@127, and > accent (e.g., [C3G3B3E4]@mf, (B4)C5>@ff).
- Articulations & Gate:
  - . suffix = staccato (short 35% gate), e.g. G5.
  - _ suffix = legato/tenuto (105% overlap), e.g. Cmaj9_
  - ~ prefix = gentle chord roll up, ~v prefix = roll down
  - ~~ prefix = wide expressive arpeggio flourish
  - Glissando: C4~>G5
- Harmonic & Flourish Macros:
  - 2-5-1(Key) or ii-V-I(Key) (e.g. 2-5-1(C), 2-5-1(Bb), 2-5-1(Am)) expands to voice-led ii-V-I voicings.
  - Flourish directives on a chord/bar: arp:up, arp:down, arp:cascade, or flourish (e.g. | Am9 arp:cascade |).
- Optional directives: {bpm:96}, {style:cory_henry}, duration multipliers *2 or (2b).

Rules:
1. Return ONLY valid JSON matching the required responseSchema.
2. updatedNotation MUST be directly playable by MODIO's parser (clean barlines, valid symbols, musical voice-leading and dynamics).
3. Keep summary concise (1-2 sentences) and suggestedChanges to 2-5 short, clear bullet strings.
4. For recommendedSettings.dynamicsCurve, use one of: "natural", "backbeat", "melody", "flat".
   Clamp chordRollMs to 0..60 and humanizePercent to 0..100.`;

const AI_ARRANGER_RESPONSE_SCHEMA = Object.freeze({
    type: 'OBJECT',
    properties: {
        updatedNotation: { type: 'STRING' },
        summary: { type: 'STRING' },
        suggestedChanges: {
            type: 'ARRAY',
            items: { type: 'STRING' },
        },
        recommendedSettings: {
            type: 'OBJECT',
            properties: {
                chordRollMs: { type: 'NUMBER' },
                humanizePercent: { type: 'NUMBER' },
                dynamicsCurve: { type: 'STRING' },
            },
        },
    },
    required: ['updatedNotation', 'summary', 'suggestedChanges'],
});

class AiArrangerService {
    constructor({ apiKey = process.env.GEMINI_API_KEY, clientFactory = null, model = 'gemini-helium' } = {}) {
        this.apiKey = apiKey || '';
        this.clientFactory = clientFactory;
        this.model = model;
        this._cachedClient = null;
    }

    isConfigured() {
        return Boolean(this.clientFactory || this.apiKey || process.env.GEMINI_API_KEY);
    }

    async #getClient() {
        if (this._cachedClient) return this._cachedClient;
        const key = this.apiKey || process.env.GEMINI_API_KEY;

        if (this.clientFactory) {
            this._cachedClient = await this.clientFactory(key);
            return this._cachedClient;
        }

        if (!key) {
            const err = new Error('GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in your environment and restart MODIO.');
            err.statusCode = 503;
            throw err;
        }

        const { GoogleGenAI } = await import('@google/genai');
        this._cachedClient = new GoogleGenAI({ apiKey: key });
        return this._cachedClient;
    }

    buildPromptParts({ currentNotation, recordedMidiSummary, audioData, userPrompt, songSettings } = {}) {
        const sections = [];

        if (songSettings && typeof songSettings === 'object') {
            sections.push(`Current Song Settings:\n${JSON.stringify(songSettings)}`);
        }

        if (currentNotation && String(currentNotation).trim()) {
            sections.push(`Current Chord Notation:\n${String(currentNotation).trim()}`);
        }

        if (recordedMidiSummary && typeof recordedMidiSummary === 'object') {
            sections.push(`Last Recorded MIDI Take Summary:\n${JSON.stringify(recordedMidiSummary)}`);
        }

        if (userPrompt && String(userPrompt).trim()) {
            sections.push(`User Request:\n${String(userPrompt).trim()}`);
        } else {
            sections.push(
                'User Request:\nRefine this musical idea into an expressive, idiomatic MODIO arrangement with natural dynamics, chord rolls, and tasteful voicings.'
            );
        }

        const parts = [{ text: sections.join('\n\n') }];

        if (audioData && audioData.base64 && audioData.mimeType) {
            const cleanMime = String(audioData.mimeType).split(';')[0].trim().toLowerCase();
            if (!ALLOWED_AUDIO_MIMES.has(cleanMime)) {
                const err = new Error(`Unsupported audio MIME type: ${cleanMime}`);
                err.statusCode = 400;
                throw err;
            }
            const cleanBase64 = String(audioData.base64).replace(/^data:.*?;base64,/i, '').trim();
            if (cleanBase64.length > 0) {
                parts.push({
                    inlineData: {
                        mimeType: cleanMime,
                        data: cleanBase64,
                    },
                });
            }
        }

        return parts;
    }

    async arrange(payload = {}) {
        const hasContext = Boolean(
            (payload.currentNotation && String(payload.currentNotation).trim()) ||
            payload.recordedMidiSummary ||
            (payload.audioData && payload.audioData.base64) ||
            (payload.userPrompt && String(payload.userPrompt).trim())
        );

        if (!hasContext) {
            const err = new Error('Provide at least one input: notation, recorded MIDI take, audio clip, or prompt.');
            err.statusCode = 400;
            throw err;
        }

        const client = await this.#getClient();
        const parts = this.buildPromptParts(payload);

        const response = await client.models.generateContent({
            model: this.model,
            contents: [{ role: 'user', parts }],
            config: {
                thinkingConfig: { thinkingLevel: 'LOW' },
                systemInstruction: AI_ARRANGER_SYSTEM_INSTRUCTION,
                responseMimeType: 'application/json',
                responseSchema: AI_ARRANGER_RESPONSE_SCHEMA,
            },
        });

        const rawText = typeof response?.text === 'function' ? response.text() : response?.text;
        if (!rawText || typeof rawText !== 'string') {
            const err = new Error('AI Arranger returned an empty response.');
            err.statusCode = 502;
            throw err;
        }

        let parsed;
        try {
            parsed = JSON.parse(rawText);
        } catch {
            const err = new Error('AI Arranger returned invalid JSON.');
            err.statusCode = 502;
            throw err;
        }

        return this.#normalizeResult(parsed);
    }

    #normalizeResult(parsed) {
        const updatedNotation = typeof parsed.updatedNotation === 'string' ? parsed.updatedNotation.trim() : '';
        const summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : 'Updated arrangement ready.';
        const suggestedChanges = Array.isArray(parsed.suggestedChanges)
            ? parsed.suggestedChanges.map((item) => String(item).trim()).filter(Boolean)
            : [];

        let recommendedSettings = null;
        if (parsed.recommendedSettings && typeof parsed.recommendedSettings === 'object') {
            const rec = {};
            if (Number.isFinite(Number(parsed.recommendedSettings.chordRollMs))) {
                rec.chordRollMs = Math.max(0, Math.min(60, Math.round(Number(parsed.recommendedSettings.chordRollMs))));
            }
            if (Number.isFinite(Number(parsed.recommendedSettings.humanizePercent))) {
                rec.humanizePercent = Math.max(0, Math.min(100, Math.round(Number(parsed.recommendedSettings.humanizePercent))));
            }
            const rawCurve = String(parsed.recommendedSettings.dynamicsCurve || '').trim().toLowerCase();
            if (VALID_DYNAMICS_CURVES.has(rawCurve)) {
                rec.dynamicsCurve = rawCurve;
            }
            if (Object.keys(rec).length > 0) {
                recommendedSettings = rec;
            }
        }

        return {
            updatedNotation,
            summary,
            suggestedChanges,
            ...(recommendedSettings ? { recommendedSettings } : {}),
        };
    }
}

module.exports = {
    AiArrangerService,
    AI_ARRANGER_RESPONSE_SCHEMA,
    AI_ARRANGER_SYSTEM_INSTRUCTION,
};
