import {
    ROOT_OFFSETS,
    NOTE_NAMES,
    MUSICXML_PITCH_MAP,
    MUSICXML_KIND_MAP,
} from '../data/musicTheory.js';

export class MusicXmlService {
    static #formatNoteLabel(midi) {
        const name = NOTE_NAMES[((midi % 12) + 12) % 12];
        const oct = Math.floor(midi / 12) - 1;
        return `${name}${oct}`;
    }

    static async extractSheetContent(file) {
        const lowerName = file.name.toLowerCase();

        if (lowerName.endsWith('.mxl')) {
            if (typeof window.JSZip === 'undefined') {
                throw new Error('JSZip library failed to load. Check internet connection or install jszip locally.');
            }

            const arrayBuffer = await file.arrayBuffer();
            const zip = await window.JSZip.loadAsync(arrayBuffer);

            let targetXmlPath = null;
            const containerFile = zip.file('META-INF/container.xml');
            if (containerFile) {
                const containerXml = await containerFile.async('string');
                const doc = new DOMParser().parseFromString(containerXml, 'application/xml');
                const rootfileEl = doc.querySelector('rootfile[full-path]');
                if (rootfileEl) {
                    targetXmlPath = rootfileEl.getAttribute('full-path');
                }
            }

            if (!targetXmlPath || !zip.file(targetXmlPath)) {
                targetXmlPath = Object.keys(zip.files).find(
                    (path) =>
                        !path.startsWith('META-INF/') &&
                        !zip.files[path].dir &&
                        (path.toLowerCase().endsWith('.musicxml') || path.toLowerCase().endsWith('.xml'))
                );
            }

            if (!targetXmlPath || !zip.file(targetXmlPath)) {
                throw new Error('No MusicXML score found inside the .mxl archive.');
            }

            const xmlString = await zip.file(targetXmlPath).async('string');
            return { content: xmlString, isXml: true };
        }

        const text = await file.text();
        const isXml =
            lowerName.endsWith('.xml') ||
            lowerName.endsWith('.musicxml') ||
            text.trimStart().startsWith('<');

        return { content: text, isXml };
    }

    static parseMusicXmlTimeline(xmlString) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(xmlString, 'application/xml');
        if (doc.querySelector('parsererror')) {
            throw new Error('Invalid MusicXML file.');
        }

        let detectedBpm = null;
        let detectedBeats = 4;
        let detectedBeatType = 4;

        const soundEl = doc.querySelector('sound[tempo]');
        if (soundEl) {
            const t = parseFloat(soundEl.getAttribute('tempo'));
            if (!Number.isNaN(t) && t >= 20 && t <= 300) detectedBpm = Math.round(t);
        }

        const timeEl = doc.querySelector('attributes > time');
        if (timeEl) {
            const b = parseInt(timeEl.querySelector('beats')?.textContent || '', 10);
            const bt = parseInt(timeEl.querySelector('beat-type')?.textContent || '', 10);
            if (!Number.isNaN(b) && b >= 1 && b <= 16) detectedBeats = b;
            if (!Number.isNaN(bt) && [2, 4, 8, 16].includes(bt)) detectedBeatType = bt;
        }

        const alterToAccidental = (alterText) => {
            const a = parseInt(alterText || '0', 10);
            if (a === 1) return '#';
            if (a === -1) return 'b';
            return '';
        };

        const pitchToMidi = (noteEl) => {
            const step = noteEl.querySelector('pitch > step')?.textContent?.trim().toUpperCase();
            if (!step || ROOT_OFFSETS[step] === undefined) return null;
            const alter = parseInt(noteEl.querySelector('pitch > alter')?.textContent || '0', 10) || 0;
            const oct = parseInt(noteEl.querySelector('pitch > octave')?.textContent || '4', 10);
            const midi = (oct + 1) * 12 + ROOT_OFFSETS[step] + alter;
            return midi >= 0 && midi <= 127 ? midi : null;
        };

        const parts = Array.from(doc.querySelectorAll('part'));
        const maxMeasures = Math.max(0, ...parts.map((p) => p.querySelectorAll(':scope > measure').length));
        const partDivisions = parts.map(() => 1);

        const timelineSteps = [];
        const lines = [];
        let currentLineBars = [];
        let activeSection = '';
        let activeMeasureBpm = detectedBpm;

        for (let mIdx = 0; mIdx < maxMeasures; mIdx++) {
            const rawMeasureNotes = [];
            let measureQuarterSpan = detectedBeats * (4 / detectedBeatType);
            let measureArticulation = null;
            let glissRange = null;
            let harmonyLabels = [];

            parts.forEach((part, pIdx) => {
                const measure = part.querySelectorAll(':scope > measure')[mIdx];
                if (!measure) return;

                if (pIdx === 0) {
                    const rehearsal = measure.querySelector('direction rehearsal')?.textContent?.trim();
                    if (rehearsal) {
                        activeSection = rehearsal;
                        if (currentLineBars.length) {
                            lines.push(`| ${currentLineBars.join(' | ')} |`);
                            currentLineBars = [];
                        }
                        lines.push(`\n[${rehearsal}]`);
                    }

                    const mSoundEl = measure.querySelector('direction sound[tempo], sound[tempo]');
                    if (mSoundEl) {
                        const mt = parseFloat(mSoundEl.getAttribute('tempo'));
                        if (!Number.isNaN(mt) && mt >= 20 && mt <= 300) {
                            activeMeasureBpm = Math.round(mt * 10) / 10;
                        }
                    }

                    const mTimeEl = measure.querySelector('attributes > time');
                    if (mTimeEl) {
                        const b = parseInt(mTimeEl.querySelector('beats')?.textContent || '', 10);
                        const bt = parseInt(mTimeEl.querySelector('beat-type')?.textContent || '', 10);
                        if (!Number.isNaN(b) && b >= 1 && b <= 16) detectedBeats = b;
                        if (!Number.isNaN(bt) && [2, 4, 8, 16].includes(bt)) detectedBeatType = bt;
                        measureQuarterSpan = detectedBeats * (4 / detectedBeatType);
                    }

                    const harmonies = Array.from(measure.querySelectorAll('harmony'));
                    if (harmonies.length > 0) {
                        harmonyLabels = harmonies.map((h) => {
                            const rootStep = h.querySelector('root > root-step')?.textContent?.trim() || 'C';
                            const rootAlt = alterToAccidental(h.querySelector('root > root-alter')?.textContent);
                            const kindRaw = h.querySelector('kind')?.textContent?.trim() || 'major';
                            const kindText = h.querySelector('kind')?.getAttribute('text');
                            const suffix = kindText !== null && kindText !== undefined
                                ? kindText
                                : (MUSICXML_KIND_MAP[kindRaw] ?? '');
                            const bassStep = h.querySelector('bass > bass-step')?.textContent?.trim();
                            const bassAlt = alterToAccidental(h.querySelector('bass > bass-alter')?.textContent);
                            return `${rootStep}${rootAlt}${suffix}${bassStep ? `/${bassStep}${bassAlt}` : ''}`;
                        });
                    }
                }

                const divEl = measure.querySelector('attributes > divisions');
                if (divEl) {
                    const d = parseFloat(divEl.textContent || '');
                    if (!Number.isNaN(d) && d > 0) partDivisions[pIdx] = d;
                }
                const divs = partDivisions[pIdx];

                let cursorQuarters = 0;
                let lastStartQuarters = 0;

                Array.from(measure.children).forEach((child) => {
                    if (child.tagName === 'backup') {
                        const dur = parseFloat(child.querySelector('duration')?.textContent || '0');
                        cursorQuarters = Math.max(0, cursorQuarters - dur / divs);
                        return;
                    }
                    if (child.tagName === 'forward') {
                        const dur = parseFloat(child.querySelector('duration')?.textContent || '0');
                        cursorQuarters += dur / divs;
                        return;
                    }
                    if (child.tagName !== 'note') return;

                    const isChord = Boolean(child.querySelector('chord'));
                    const isRest = Boolean(child.querySelector('rest'));
                    const isGrace = Boolean(child.querySelector('grace'));
                    const durDiv = parseFloat(child.querySelector('duration')?.textContent || String(divs));
                    const durQuarters = isGrace ? 0.125 : Math.max(0.0625, durDiv / divs);
                    const startQuarters = isChord ? lastStartQuarters : cursorQuarters;

                    if (!isChord && !isGrace) {
                        lastStartQuarters = startQuarters;
                        cursorQuarters += durQuarters;
                        measureQuarterSpan = Math.max(measureQuarterSpan, cursorQuarters);
                    }

                    if (isRest) return;

                    const hasTieStop = Boolean(child.querySelector('tie[type="stop"], notations > tied[type="stop"]'));
                    const hasTieStart = Boolean(child.querySelector('tie[type="start"], notations > tied[type="start"]'));
                    if (hasTieStop && !hasTieStart) return;

                    const midi = pitchToMidi(child);
                    if (midi === null) return;

                    const arpEl = child.querySelector('notations > arpeggiate');
                    const glissStartEl = child.querySelector('notations > glissando[type="start"], notations > slide[type="start"]');
                    const glissStopEl = child.querySelector('notations > glissando[type="stop"], notations > slide[type="stop"]');
                    const isStaccato = Boolean(child.querySelector('notations > articulations > staccato'));
                    const isTenuto = Boolean(child.querySelector('notations > articulations > tenuto'));
                    const isAccent = Boolean(child.querySelector('notations > articulations > accent, notations > articulations > strong-accent'));

                    const arpDir = arpEl
                        ? (arpEl.getAttribute('direction') === 'down' ? 'arp_down' : 'arp_up')
                        : null;
                    if (arpDir && !measureArticulation) measureArticulation = arpDir;
                    if (glissStartEl) {
                        measureArticulation = 'glissando';
                        glissRange = [midi, midi];
                    }
                    if (glissStopEl && glissRange) {
                        glissRange[1] = midi;
                    }

                    rawMeasureNotes.push({
                        midi,
                        startFraction: Math.min(0.98, startQuarters / Math.max(0.25, measureQuarterSpan)),
                        durationFraction: Math.min(1.0, (hasTieStart ? durQuarters * 1.8 : durQuarters) / Math.max(0.25, measureQuarterSpan)),
                        arpDir,
                        isGlissStart: Boolean(glissStartEl),
                        isGlissStop: Boolean(glissStopEl),
                        isStaccato,
                        isTenuto,
                        isAccent,
                    });
                });
            });

            const arpGroups = new Map();
            rawMeasureNotes.forEach((n) => {
                if (!n.arpDir) return;
                const key = `${n.arpDir}_${Math.round(n.startFraction * 1000)}`;
                if (!arpGroups.has(key)) arpGroups.set(key, []);
                arpGroups.get(key).push(n);
            });

            arpGroups.forEach((group) => {
                const isDown = group[0].arpDir === 'arp_down';
                group.sort((a, b) => (isDown ? b.midi - a.midi : a.midi - b.midi));
                group.forEach((n, idx) => {
                    n.arpIndex = idx;
                    n.arpCount = group.length;
                });
            });

            const uniqueNotes = Array.from(new Set(rawMeasureNotes.map((n) => n.midi))).sort((a, b) => a - b);
            const durationFactor = Math.max(0.25, measureQuarterSpan / (detectedBeats * (4 / detectedBeatType)));

            let displaySymbol;
            if (harmonyLabels.length > 0) {
                const prefix = measureArticulation === 'arp_down' ? '~v' : measureArticulation === 'arp_up' ? '~' : '';
                displaySymbol = `${prefix}${harmonyLabels.join(' ')}`;
            } else if (measureArticulation === 'glissando' && glissRange && glissRange[0] !== glissRange[1]) {
                displaySymbol = `${MusicXmlService.#formatNoteLabel(glissRange[0])}~>${MusicXmlService.#formatNoteLabel(glissRange[1])}`;
            } else if (uniqueNotes.length > 0) {
                const prefix = measureArticulation === 'arp_down' ? '~v' : measureArticulation === 'arp_up' ? '~' : '';
                const noteStr = uniqueNotes.slice(0, 5).map((m) => MusicXmlService.#formatNoteLabel(m)).join('');
                displaySymbol = `${prefix}[${noteStr}]`;
            } else {
                displaySymbol = mIdx === 0 ? 'NC' : '%';
            }

            currentLineBars.push(displaySymbol);
            if (currentLineBars.length === 4) {
                lines.push(`| ${currentLineBars.join(' | ')} |`);
                currentLineBars = [];
            }

            timelineSteps.push({
                symbol: displaySymbol,
                notes: uniqueNotes,
                rootPitchClass: uniqueNotes.length ? uniqueNotes[0] % 12 : 0,
                hasExplicitBass: true,
                isRest: rawMeasureNotes.length === 0,
                isWrittenStaff: true,
                articulation: measureArticulation,
                glissRange,
                section: activeSection,
                durationFactor,
                bpmOverride: activeMeasureBpm,
                writtenEvents: rawMeasureNotes,
                valid: true,
            });
        }

        if (currentLineBars.length) {
            lines.push(`| ${currentLineBars.join(' | ')} |`);
        }

        return {
            sheetText: lines.join('\n').trim(),
            timelineSteps,
            bpm: detectedBpm,
            beatsPerBar: detectedBeats,
            beatUnit: detectedBeatType,
        };
    }

    static exportToMusicXml({ parsedChords, bpm, beatsPerBar, beatUnit }, title = 'MODIO Session') {
        const divisions = 16;
        const quartersPerBar = beatsPerBar * (4 / beatUnit);
        const barDivisions = Math.max(1, Math.round(quartersPerBar * divisions));

        const safeTitle = String(title)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');

        const divToNoteType = (dur) => {
            if (dur >= divisions * 3.5) return 'whole';
            if (dur >= divisions * 1.5) return 'half';
            if (dur >= divisions * 0.75) return 'quarter';
            if (dur >= divisions * 0.375) return 'eighth';
            return '16th';
        };

        const buildNoteXml = ({
            midi,
            durationDiv,
            isChord = false,
            staff = 1,
            isStaccato = false,
            isTenuto = false,
            isAccent = false,
            arpDir = null,
        }) => {
            const p = MUSICXML_PITCH_MAP[((midi % 12) + 12) % 12];
            const octave = Math.floor(midi / 12) - 1;
            const safeDur = Math.max(1, Math.round(durationDiv));

            let notations = '';
            const arts = [];
            if (isStaccato) arts.push('<staccato/>');
            if (isTenuto) arts.push('<tenuto/>');
            if (isAccent) arts.push('<accent/>');
            const arpTag = arpDir
                ? `<arpeggiate direction="${arpDir === 'arp_down' ? 'down' : 'up'}"/>`
                : '';

            if (arts.length || arpTag) {
                notations = `<notations>${arts.length ? `<articulations>${arts.join('')}</articulations>` : ''}${arpTag}</notations>`;
            }

            return [
                '      <note>',
                isChord ? '        <chord/>' : '',
                '        <pitch>',
                `          <step>${p.step}</step>`,
                p.alter ? `          <alter>${p.alter}</alter>` : '',
                `          <octave>${octave}</octave>`,
                '        </pitch>',
                `        <duration>${safeDur}</duration>`,
                `        <type>${divToNoteType(safeDur)}</type>`,
                `        <staff>${staff}</staff>`,
                notations ? `        ${notations}` : '',
                '      </note>',
            ].filter(Boolean).join('\n');
        };

        let lastExportedBpm = null;

        const measuresXml = parsedChords.map((step, idx) => {
            const measureNum = idx + 1;
            const lines = [`    <measure number="${measureNum}">`];

            if (idx === 0) {
                lines.push(
                    '      <attributes>',
                    `        <divisions>${divisions}</divisions>`,
                    '        <key><fifths>0</fifths></key>',
                    `        <time><beats>${beatsPerBar}</beats><beat-type>${beatUnit}</beat-type></time>`,
                    '        <staves>2</staves>',
                    '        <clef number="1"><sign>G</sign><line>2</line></clef>',
                    '        <clef number="2"><sign>F</sign><line>4</line></clef>',
                    '      </attributes>'
                );
            }

            const measureBpm = step.bpmOverride || bpm;
            if (idx === 0 || (lastExportedBpm !== null && Math.abs(measureBpm - lastExportedBpm) >= 0.5)) {
                lines.push(
                    '      <direction placement="above">',
                    '        <direction-type>',
                    '          <metronome>',
                    '            <beat-unit>quarter</beat-unit>',
                    `            <per-minute>${Math.round(measureBpm)}</per-minute>`,
                    '          </metronome>',
                    '        </direction-type>',
                    `        <sound tempo="${measureBpm}"/>`,
                    '      </direction>'
                );
                lastExportedBpm = measureBpm;
            }

            const stepBarDivs = Math.max(1, Math.round(barDivisions * (step.durationFactor || 1)));

            if (!step.valid || step.isRest || (!step.notes.length && !step.writtenEvents?.length)) {
                lines.push(
                    '      <note>',
                    '        <rest/>',
                    `        <duration>${stepBarDivs}</duration>`,
                    `        <type>${divToNoteType(stepBarDivs)}</type>`,
                    '        <staff>1</staff>',
                    '      </note>'
                );
            } else if (Array.isArray(step.writtenEvents) && step.writtenEvents.length > 0) {
                const sorted = [...step.writtenEvents].sort((a, b) => a.startFraction - b.startFraction);
                let cursorDiv = 0;
                let lastGroupStart = -1;

                sorted.forEach((ev) => {
                    const startDiv = Math.max(0, Math.min(stepBarDivs - 1, Math.round(ev.startFraction * stepBarDivs)));
                    const durDiv = Math.max(1, Math.min(stepBarDivs - startDiv, Math.round(ev.durationFraction * stepBarDivs)));

                    if (startDiv === lastGroupStart) {
                        lines.push(buildNoteXml({
                            midi: ev.midi,
                            durationDiv: durDiv,
                            isChord: true,
                            staff: ev.midi >= 60 ? 1 : 2,
                            isStaccato: ev.isStaccato,
                            isTenuto: ev.isTenuto,
                            isAccent: ev.isAccent,
                            arpDir: ev.arpDir,
                        }));
                        return;
                    }

                    if (startDiv > cursorDiv) {
                        const gap = startDiv - cursorDiv;
                        lines.push(`      <forward><duration>${gap}</duration></forward>`);
                        cursorDiv = startDiv;
                    } else if (startDiv < cursorDiv) {
                        const back = cursorDiv - startDiv;
                        lines.push(`      <backup><duration>${back}</duration></backup>`);
                        cursorDiv = startDiv;
                    }

                    lines.push(buildNoteXml({
                        midi: ev.midi,
                        durationDiv: durDiv,
                        isChord: false,
                        staff: ev.midi >= 60 ? 1 : 2,
                        isStaccato: ev.isStaccato,
                        isTenuto: ev.isTenuto,
                        isAccent: ev.isAccent,
                        arpDir: ev.arpDir,
                    }));

                    lastGroupStart = startDiv;
                    cursorDiv += durDiv;
                });
            } else {
                step.notes.forEach((midi, nIdx) => {
                    lines.push(buildNoteXml({
                        midi,
                        durationDiv: stepBarDivs,
                        isChord: nIdx > 0,
                        staff: midi >= 60 ? 1 : 2,
                        arpDir: step.articulation === 'arp_up' || step.articulation === 'arp_down'
                            ? step.articulation
                            : null,
                    }));
                });
            }

            lines.push('    </measure>');
            return lines.join('\n');
        }).join('\n');

        return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <work>
    <work-title>${safeTitle}</work-title>
  </work>
  <part-list>
    <score-part id="P1">
      <part-name>Piano</part-name>
    </score-part>
  </part-list>
  <part id="P1">
${measuresXml}
  </part>
</score-partwise>`;
    }

    static downloadMusicXml(xmlContent, title = 'MODIO Session') {
        const blob = new Blob([xmlContent], {
            type: 'application/vnd.recordare.musicxml+xml;charset=utf-8',
        });
        const url = URL.createObjectURL(blob);

        const safeFilename = String(title)
            .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
            .replace(/\s+/g, '-')
            .toLowerCase() || 'modio-session';

        const link = document.createElement('a');
        link.href = url;
        link.download = `${safeFilename}.musicxml`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }
}