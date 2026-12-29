export class MidiExportService {
    static encodeVlq(value) {
        let v = Math.max(0, Math.round(value));
        const bytes = [v & 0x7f];
        v >>= 7;
        while (v > 0) {
            bytes.unshift((v & 0x7f) | 0x80);
            v >>= 7;
        }
        return bytes;
    }

    static #uint32Be(val) {
        return [(val >>> 24) & 0xff, (val >>> 16) & 0xff, (val >>> 8) & 0xff, val & 0xff];
    }

    static #uint16Be(val) {
        return [(val >>> 8) & 0xff, val & 0xff];
    }

    static #asciiBytes(str) {
        return Array.from(String(str)).map((ch) => ch.charCodeAt(0) & 0x7f);
    }

    static #tempoMetaEvent(bpm) {
        const clamped = Math.max(20, Math.min(300, Number(bpm) || 105));
        const microsPerQuarter = Math.round(60000000 / clamped);
        return [
            0xff,
            0x51,
            0x03,
            (microsPerQuarter >>> 16) & 0xff,
            (microsPerQuarter >>> 8) & 0xff,
            microsPerQuarter & 0xff,
        ];
    }

    static #timeSigMetaEvent(beatsPerBar, beatUnit) {
        const num = Math.max(1, Math.min(16, Math.round(beatsPerBar) || 4));
        const denomPower = Math.max(0, Math.min(4, Math.round(Math.log2(beatUnit || 4))));
        return [0xff, 0x58, 0x04, num, denomPower, 24, 8];
    }

    static buildMidiBytes(
        { parsedChords, bpm = 105, beatsPerBar = 4, beatUnit = 4, buildStepEvents, channel = 0 },
        title = 'MODIO Session'
    ) {
        const ppqn = 480;
        const safeCh = Math.max(0, Math.min(15, Math.round(channel) || 0));
        const rawEvents = [];

        const titleBytes = MidiExportService.#asciiBytes(title || 'MODIO Session');
        rawEvents.push({
            tick: 0,
            priority: 0,
            bytes: [0xff, 0x03, ...MidiExportService.encodeVlq(titleBytes.length), ...titleBytes],
        });
        rawEvents.push({
            tick: 0,
            priority: 1,
            bytes: MidiExportService.#timeSigMetaEvent(beatsPerBar, beatUnit),
        });

        let cursorTick = 0;
        let lastBpm = null;

        parsedChords.forEach((step, idx) => {
            const stepBpm = step.bpmOverride || bpm;
            const factor = step.durationFactor || 1;
            const quartersInStep = beatsPerBar * (4 / beatUnit) * factor;
            const stepTicks = Math.max(1, Math.round(quartersInStep * ppqn));
            const stepDurationMs = (60000 / stepBpm) * quartersInStep;

            if (lastBpm === null || Math.abs(stepBpm - lastBpm) >= 0.5) {
                rawEvents.push({
                    tick: cursorTick,
                    priority: 2,
                    bytes: MidiExportService.#tempoMetaEvent(stepBpm),
                });
                lastBpm = stepBpm;
            }

            if (step.valid && !step.isRest) {
                const nextChord = parsedChords[(idx + 1) % parsedChords.length] || null;
                const noteEvents = typeof buildStepEvents === 'function'
                    ? buildStepEvents(step, stepDurationMs, idx, nextChord)
                    : [];

                noteEvents.forEach(({ note, velocity, delayMs, durationMs }) => {
                    const safeNote = Math.max(0, Math.min(127, Math.round(note)));
                    const safeVel = Math.max(1, Math.min(127, Math.round(velocity ?? 96)));
                    const startOffsetTicks = Math.max(0, Math.round((delayMs / stepDurationMs) * stepTicks));
                    const durTicks = Math.max(15, Math.round((durationMs / stepDurationMs) * stepTicks));
                    const onTick = cursorTick + startOffsetTicks;
                    const offTick = onTick + durTicks;

                    rawEvents.push({
                        tick: onTick,
                        priority: 4,
                        bytes: [0x90 | safeCh, safeNote, safeVel],
                    });
                    rawEvents.push({
                        tick: offTick,
                        priority: 3, // Note-off before same-tick re-articulated note-on
                        bytes: [0x80 | safeCh, safeNote, 0],
                    });
                });
            }

            cursorTick += stepTicks;
        });

        rawEvents.sort((a, b) => a.tick - b.tick || a.priority - b.priority);

        const trackBytes = [];
        let prevTick = 0;
        rawEvents.forEach((ev) => {
            const delta = Math.max(0, ev.tick - prevTick);
            prevTick = ev.tick;
            trackBytes.push(...MidiExportService.encodeVlq(delta), ...ev.bytes);
        });

        // End of Track meta event
        trackBytes.push(0x00, 0xff, 0x2f, 0x00);

        const headerChunk = [
            0x4d, 0x54, 0x68, 0x64, // "MThd"
            ...MidiExportService.#uint32Be(6),
            ...MidiExportService.#uint16Be(0), // Format 0
            ...MidiExportService.#uint16Be(1), // 1 track
            ...MidiExportService.#uint16Be(ppqn),
        ];

        const trackChunk = [
            0x4d, 0x54, 0x72, 0x6b, // "MTrk"
            ...MidiExportService.#uint32Be(trackBytes.length),
            ...trackBytes,
        ];

        return new Uint8Array([...headerChunk, ...trackChunk]);
    }

    static downloadMidi(bytes, title = 'MODIO Session') {
        const blob = new Blob([bytes], { type: 'audio/midi' });
        const url = URL.createObjectURL(blob);
        const safeFilename = String(title)
            .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
            .replace(/\s+/g, '-')
            .toLowerCase() || 'modio-session';

        const link = document.createElement('a');
        link.href = url;
        link.download = `${safeFilename}.mid`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }
}
