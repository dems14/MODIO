import { NOTE_NAMES } from '../data/musicTheory.js';

const DIATONIC_STEP_MAP = Object.freeze({ C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 });
const STAFF_LINE_OFFSETS = Object.freeze([36, 44, 52, 60, 68, 96, 104, 112, 120, 128]);
const SYSTEM_HEIGHT = 164;
const LEFT_MARGIN = 46;
const RIGHT_MARGIN = 10;

export class GrandStaffRenderer {
    static render(chords, { activeIndex = -1, containerWidth = 336 } = {}) {
        const width = Math.max(320, containerWidth - 16);
        const usableWidth = width - LEFT_MARGIN - RIGHT_MARGIN;

        const hasDenseWrittenScores = chords.some(
            (c) => Array.isArray(c.writtenEvents) && c.writtenEvents.length > 4
        );
        const targetMinBarWidth = hasDenseWrittenScores ? 148 : 96;
        const barsPerRow = Math.max(2, Math.min(8, Math.floor(usableWidth / targetMinBarWidth)));
        const barWidth = usableWidth / barsPerRow;

        const totalItems = Math.max(barsPerRow, chords.length);
        const rowCount = Math.ceil(totalItems / barsPerRow);
        const totalHeight = rowCount * SYSTEM_HEIGHT + 8;

        const parts = [
            `<svg viewBox="0 0 ${width} ${totalHeight}" width="100%" height="${totalHeight}" class="pentagram-svg">`,
        ];

        for (let row = 0; row < rowCount; row++) {
            parts.push(
                GrandStaffRenderer.#renderSystemBackground(row, width, barsPerRow)
            );
        }

        let lastSectionPrinted = '';
        let lastTempoPrinted = null;

        chords.forEach((chord, idx) => {
            const row = Math.floor(idx / barsPerRow);
            const col = idx % barsPerRow;
            const rowY = row * SYSTEM_HEIGHT;
            const xStart = LEFT_MARGIN + col * barWidth;
            const xCenter = xStart + barWidth / 2;
            const barEndX = xStart + barWidth;
            const isPlaying = idx === activeIndex;

            parts.push(
                `<g class="pentagram-measure${isPlaying ? ' is-playing' : ''}" data-step="${idx}">`,
                `<rect class="pentagram-playhead" x="${xStart + 2}" y="${rowY + 18}" width="${barWidth - 4}" height="126" rx="6" />`
            );

            if (chord.section && chord.section !== lastSectionPrinted) {
                lastSectionPrinted = chord.section;
                const safeSection = GrandStaffRenderer.#escapeText(chord.section);
                parts.push(
                    `<text x="${xStart + 4}" y="${rowY + 11}" fill="#fbbf24" font-size="9" font-weight="800">[${safeSection}]</text>`
                );
            }

            const roundedTempo = chord.bpmOverride ? Math.round(chord.bpmOverride) : null;
            if (roundedTempo && (lastTempoPrinted === null || Math.abs(roundedTempo - lastTempoPrinted) >= 1)) {
                lastTempoPrinted = roundedTempo;
                parts.push(
                    `<text x="${barEndX - 6}" y="${rowY + 11}" text-anchor="end" fill="#00e5ff" font-size="8.5" font-weight="700">♩=${roundedTempo}</text>`
                );
            }

            const isFinalBar = idx === chords.length - 1;
            parts.push(
                `<line x1="${barEndX}" y1="${rowY + 36}" x2="${barEndX}" y2="${rowY + 128}" stroke="#52525b" stroke-width="${isFinalBar ? 2 : 1}" />`
            );
            if (isFinalBar) {
                parts.push(
                    `<line x1="${barEndX - 4}" y1="${rowY + 36}" x2="${barEndX - 4}" y2="${rowY + 128}" stroke="#52525b" stroke-width="1" />`
                );
            }

            const maxChars = Math.max(8, Math.floor(barWidth / 6.5));
            const rawLabel = chord.symbol.length > maxChars
                ? `${chord.symbol.slice(0, maxChars - 1)}…`
                : chord.symbol;
            const safeLabel = GrandStaffRenderer.#escapeText(rawLabel);

            parts.push(
                `<text class="pentagram-label" x="${xCenter}" y="${rowY + 23}" text-anchor="middle" font-size="10.5" font-weight="700">${safeLabel}</text>`
            );

            if (chord.valid && !chord.isRest) {
                if (chord.articulation === 'glissando' && chord.notes.length >= 2) {
                    parts.push(
                        GrandStaffRenderer.#renderGlissando({ chord, xStart, xCenter, barEndX, barWidth, rowY })
                    );
                } else if (Array.isArray(chord.writtenEvents) && chord.writtenEvents.length > 0) {
                    parts.push(
                        GrandStaffRenderer.#renderWrittenEvents({ chord, xStart, barWidth, rowY })
                    );
                } else {
                    if (chord.flourish) {
                        parts.push(
                            GrandStaffRenderer.#renderFlourishMarker({ chord, xCenter, rowY })
                        );
                    } else if (chord.articulation === 'arp_up' || chord.articulation === 'arp_down') {
                        parts.push(
                            GrandStaffRenderer.#renderArpeggioWave({ chord, xCenter, rowY })
                        );
                    }

                    parts.push(
                        GrandStaffRenderer.#renderChordStack({ chord, xCenter, rowY })
                    );

                    if (Array.isArray(chord.graceNotes) && chord.graceNotes.length) {
                        parts.push(
                            GrandStaffRenderer.#renderGraceNotes({ graceNotes: chord.graceNotes, xCenter, rowY })
                        );
                    }
                }

                parts.push(
                    GrandStaffRenderer.#renderExpressionMarks({ chord, xCenter, rowY })
                );
            }

            parts.push('</g>');
        });

        parts.push('</svg>');

        return {
            svg: parts.join(''),
            barsPerRow,
            systemHeight: SYSTEM_HEIGHT,
        };
    }

    static #escapeText(text) {
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    static #midiToStaffPos(midi) {
        const name = NOTE_NAMES[((midi % 12) + 12) % 12];
        const octave = Math.floor(midi / 12) - 1;
        const isSharp = name.includes('#');
        const diatonicStep = octave * 7 + DIATONIC_STEP_MAP[name[0]];
        return { diatonicStep, isSharp };
    }

    static #stepToLocalY(step) {
        if (step >= 28) {
            return 68 - (step - 30) * 4;
        }
        return 96 + (26 - step) * 4;
    }

    static #renderLedgerLines(diatonicStep, noteX, rowOffsetY) {
        let linesSvg = '';
        if (diatonicStep === 28) {
            const ly = rowOffsetY + 76;
            linesSvg += `<line x1="${noteX - 8}" y1="${ly}" x2="${noteX + 8}" y2="${ly}" stroke="#a1a1aa" stroke-width="1.2" />`;
        } else if (diatonicStep >= 42) {
            for (let s = 42; s <= diatonicStep; s += 2) {
                const ly = rowOffsetY + GrandStaffRenderer.#stepToLocalY(s);
                linesSvg += `<line x1="${noteX - 8}" y1="${ly}" x2="${noteX + 8}" y2="${ly}" stroke="#a1a1aa" stroke-width="1.2" />`;
            }
        } else if (diatonicStep <= 16) {
            for (let s = 16; s >= diatonicStep; s -= 2) {
                const ly = rowOffsetY + GrandStaffRenderer.#stepToLocalY(s);
                linesSvg += `<line x1="${noteX - 8}" y1="${ly}" x2="${noteX + 8}" y2="${ly}" stroke="#a1a1aa" stroke-width="1.2" />`;
            }
        }
        return linesSvg;
    }

    static #renderSystemBackground(row, width, barsPerRow) {
        const rowY = row * SYSTEM_HEIGHT;
        const rowRightX = width - RIGHT_MARGIN;
        const svg = [];

        STAFF_LINE_OFFSETS.forEach((localY) => {
            const y = rowY + localY;
            svg.push(`<line x1="10" y1="${y}" x2="${rowRightX}" y2="${y}" stroke="#3f3f46" stroke-width="1" />`);
        });

        svg.push(`<line x1="10" y1="${rowY + 36}" x2="10" y2="${rowY + 128}" stroke="#71717a" stroke-width="2" />`);
        svg.push(`<text x="14" y="${rowY + 64}" fill="#00e5ff" font-size="34" font-family="serif">𝄞</text>`);
        svg.push(`<text x="14" y="${rowY + 120}" fill="#00e5ff" font-size="28" font-family="serif">𝄢</text>`);
        svg.push(`<text x="12" y="${rowY + 26}" fill="#71717a" font-size="9" font-weight="700">m.${row * barsPerRow + 1}</text>`);

        return svg.join('');
    }

    static #renderGlissando({ chord, xStart, xCenter, barEndX, barWidth, rowY }) {
        const startPos = GrandStaffRenderer.#midiToStaffPos(chord.notes[0]);
        const endPos = GrandStaffRenderer.#midiToStaffPos(chord.notes[chord.notes.length - 1]);
        const y1 = rowY + GrandStaffRenderer.#stepToLocalY(startPos.diatonicStep);
        const y2 = rowY + GrandStaffRenderer.#stepToLocalY(endPos.diatonicStep);
        const x1 = xStart + Math.min(18, barWidth * 0.2);
        const x2 = barEndX - Math.min(18, barWidth * 0.2);

        const svg = [
            GrandStaffRenderer.#renderLedgerLines(startPos.diatonicStep, x1, rowY),
            GrandStaffRenderer.#renderLedgerLines(endPos.diatonicStep, x2, rowY),
        ];

        if (startPos.isSharp) {
            svg.push(`<text x="${x1 - 11}" y="${y1 + 4}" fill="#fbbf24" font-size="10" font-weight="700">♯</text>`);
        }
        if (endPos.isSharp) {
            svg.push(`<text x="${x2 - 11}" y="${y2 + 4}" fill="#fbbf24" font-size="10" font-weight="700">♯</text>`);
        }

        svg.push(
            `<ellipse class="pentagram-note-fill" cx="${x1}" cy="${y1}" rx="4.6" ry="3.4" transform="rotate(-18 ${x1} ${y1})" />`,
            `<line x1="${x1 + 5}" y1="${y1}" x2="${x2 - 5}" y2="${y2}" stroke="#fbbf24" stroke-width="1.5" stroke-dasharray="3,2" />`,
            `<text x="${xCenter}" y="${(y1 + y2) / 2 - 4}" text-anchor="middle" fill="#fbbf24" font-size="8.5" font-style="italic">gliss.</text>`,
            `<ellipse class="pentagram-note-fill" cx="${x2}" cy="${y2}" rx="4.6" ry="3.4" transform="rotate(-18 ${x2} ${y2})" />`
        );

        return svg.join('');
    }

    static #renderWrittenEvents({ chord, xStart, barWidth, rowY }) {
        const innerPad = 12;
        const drawableSpan = Math.max(24, barWidth - innerPad * 2);
        const seenKeys = new Set();
        const svg = [];

        chord.writtenEvents.forEach((wn) => {
            const bucket = Math.round(wn.startFraction * 32);
            const key = `${wn.midi}_${bucket}`;
            if (seenKeys.has(key)) return;
            seenKeys.add(key);

            const { diatonicStep, isSharp } = GrandStaffRenderer.#midiToStaffPos(wn.midi);
            const y = rowY + GrandStaffRenderer.#stepToLocalY(diatonicStep);
            const noteX = xStart + innerPad + wn.startFraction * drawableSpan;

            svg.push(GrandStaffRenderer.#renderLedgerLines(diatonicStep, noteX, rowY));

            if (isSharp) {
                svg.push(`<text x="${noteX - 10}" y="${y + 3.5}" fill="#fbbf24" font-size="9.5" font-weight="700">♯</text>`);
            }

            if (wn.durationFraction < 0.85) {
                const stemUp = diatonicStep < 34;
                const stemX = stemUp ? noteX + 3.8 : noteX - 3.8;
                const stemY2 = stemUp ? y - 18 : y + 18;
                svg.push(
                    `<line class="pentagram-stem" x1="${stemX}" y1="${y}" x2="${stemX}" y2="${stemY2}" stroke-width="1" opacity="0.85" />`
                );
            }

            const isHollow = wn.durationFraction >= 0.45;
            svg.push(
                `<ellipse class="${isHollow ? 'pentagram-note-hollow' : 'pentagram-note-fill'}" cx="${noteX}" cy="${y}" rx="4.3" ry="3.1" transform="rotate(-18 ${noteX} ${y})" stroke-width="1.3" />`
            );

            if (wn.isStaccato) {
                const dotY = diatonicStep < 34 ? y + 7 : y - 7;
                svg.push(`<circle cx="${noteX}" cy="${dotY}" r="1.4" fill="#fbbf24" />`);
            }
        });

        return svg.join('');
    }

    static #renderArpeggioWave({ chord, xCenter, rowY }) {
        return GrandStaffRenderer.#renderWave({
            notes: chord.notes,
            x: xCenter - 14,
            rowY,
            isDown: chord.articulation === 'arp_down',
            color: '#fbbf24',
        });
    }

    static #renderWave({ notes, x, rowY, isDown, color }) {
        const ys = notes.map(
            (m) => rowY + GrandStaffRenderer.#stepToLocalY(GrandStaffRenderer.#midiToStaffPos(m).diatonicStep)
        );
        const topY = Math.min(...ys) - 4;
        const botY = Math.max(...ys) + 4;

        let wavePath = `M ${x} ${topY}`;
        for (let y = topY; y < botY; y += 4) {
            const nextY = Math.min(botY, y + 4);
            const ctrlX = ((y - topY) / 4) % 2 === 0 ? x - 2.5 : x + 2.5;
            wavePath += ` Q ${ctrlX} ${(y + nextY) / 2}, ${x} ${nextY}`;
        }

        const arrowY = isDown ? botY + 6 : topY - 2;
        const arrowChar = isDown ? '▼' : '▲';

        return [
            `<path d="${wavePath}" fill="none" stroke="${color}" stroke-width="1.5" />`,
            `<text x="${x - 3.5}" y="${arrowY}" fill="${color}" font-size="7">${arrowChar}</text>`,
        ].join('');
    }

    static #renderFlourishMarker({ chord, xCenter, rowY }) {
        const isDown = chord.flourish === 'down' || chord.flourish === 'cascade';
        const labels = { up: 'arp ↑', down: 'arp ↓', cascade: 'cascade', flourish: 'flourish' };
        const color = '#22d3ee';
        return [
            GrandStaffRenderer.#renderWave({ notes: chord.notes, x: xCenter - 16, rowY, isDown, color }),
            GrandStaffRenderer.#renderWave({ notes: chord.notes, x: xCenter - 11, rowY, isDown, color }),
            `<text x="${xCenter}" y="${rowY + 32}" text-anchor="middle" fill="${color}" font-size="7.5" font-style="italic" font-weight="700">${labels[chord.flourish] || 'arp'}</text>`,
        ].join('');
    }

    static #renderGraceNotes({ graceNotes, xCenter, rowY }) {
        const svg = [];
        const count = graceNotes.length;
        graceNotes.forEach((midi, i) => {
            const { diatonicStep, isSharp } = GrandStaffRenderer.#midiToStaffPos(midi);
            const y = rowY + GrandStaffRenderer.#stepToLocalY(diatonicStep);
            const noteX = xCenter - 24 - (count - 1 - i) * 8;

            svg.push(GrandStaffRenderer.#renderLedgerLines(diatonicStep, noteX, rowY));
            if (isSharp) {
                svg.push(`<text x="${noteX - 8}" y="${y + 3}" fill="#fbbf24" font-size="7.5" font-weight="700">♯</text>`);
            }
            svg.push(
                `<ellipse class="pentagram-note-fill" cx="${noteX}" cy="${y}" rx="3" ry="2.2" transform="rotate(-18 ${noteX} ${y})" />`,
                `<line class="pentagram-stem" x1="${noteX + 2.6}" y1="${y}" x2="${noteX + 2.6}" y2="${y - 12}" stroke-width="0.9" />`,
                `<line class="pentagram-stem" x1="${noteX - 1.5}" y1="${y - 4}" x2="${noteX + 6}" y2="${y - 10}" stroke-width="0.9" />`
            );
        });
        return svg.join('');
    }

    static #renderExpressionMarks({ chord, xCenter, rowY }) {
        if (!Array.isArray(chord.notes) || !chord.notes.length) return '';
        const svg = [];
        const ys = chord.notes.map(
            (m) => rowY + GrandStaffRenderer.#stepToLocalY(GrandStaffRenderer.#midiToStaffPos(m).diatonicStep)
        );
        const topY = Math.min(...ys);
        let markY = topY - 8;

        if (chord.gate === 'staccato') {
            svg.push(`<circle cx="${xCenter}" cy="${markY}" r="1.6" fill="#fbbf24" />`);
            markY -= 6;
        } else if (chord.gate === 'legato') {
            svg.push(`<line x1="${xCenter - 5}" y1="${markY}" x2="${xCenter + 5}" y2="${markY}" stroke="#fbbf24" stroke-width="1.6" stroke-linecap="round" />`);
            markY -= 6;
        }

        if (chord.isAccent) {
            svg.push(`<text x="${xCenter}" y="${markY}" text-anchor="middle" fill="#fbbf24" font-size="10" font-weight="800">&gt;</text>`);
        }

        if (chord.velocityTag) {
            const safeTag = GrandStaffRenderer.#escapeText(chord.velocityTag);
            svg.push(
                `<text x="${xCenter - 10}" y="${rowY + 152}" text-anchor="middle" fill="#fbbf24" font-size="10" font-weight="800" font-style="italic" font-family="serif">${safeTag}</text>`
            );
        }

        if (chord.romanLabel) {
            const safeRoman = GrandStaffRenderer.#escapeText(chord.romanLabel);
            svg.push(
                `<text x="${xCenter + 12}" y="${rowY + 152}" text-anchor="middle" fill="#a1a1aa" font-size="9" font-weight="800" font-family="serif">${safeRoman}</text>`
            );
        }

        return svg.join('');
    }

    static #renderChordStack({ chord, xCenter, rowY }) {
        const svg = [];

        chord.notes.forEach((midi, nIdx) => {
            const { diatonicStep, isSharp } = GrandStaffRenderer.#midiToStaffPos(midi);
            const y = rowY + GrandStaffRenderer.#stepToLocalY(diatonicStep);
            const noteX = xCenter + (nIdx % 2 === 1 ? 4.5 : -3);

            svg.push(GrandStaffRenderer.#renderLedgerLines(diatonicStep, noteX, rowY));

            if (isSharp) {
                svg.push(`<text x="${noteX - 12}" y="${y + 4}" fill="#fbbf24" font-size="10.5" font-weight="700">♯</text>`);
            }

            svg.push(
                `<ellipse class="pentagram-note-fill" cx="${noteX}" cy="${y}" rx="4.8" ry="3.5" transform="rotate(-18 ${noteX} ${y})" />`
            );
        });

        return svg.join('');
    }
}