import { ControllerStateModel } from '../models/ControllerStateModel.js';
import { GENRE_STYLES } from '../data/genreStyles.js';
import { GrandStaffRenderer } from './GrandStaffRenderer.js';

export class ChordSequencerView {
    constructor() {
        this.progressionInput = document.getElementById('chordProgressionInput');
        this.sheetFileInput = document.getElementById('sheetFileInput');
        this.exportBtn = document.getElementById('sheetExportBtn');
        this.midiExportBtn = document.getElementById('midiExportBtn');
        this.dawSyncBtn = document.getElementById('dawSyncBtn');
        this.bpmInput = document.getElementById('chordBpmInput');
        this.beatsPerBarInput = document.getElementById('timeSigNumerator');
        this.beatUnitSelect = document.getElementById('timeSigDenominator');
        this.barsPerChordSelect = document.getElementById('barsPerChordSelect');
        this.octaveSelect = document.getElementById('chordOctaveSelect');
        this.styleSelect = document.getElementById('chordStyleSelect');
        this.humanizeInput = document.getElementById('chordHumanizeInput');
        this.loopToggleBtn = document.getElementById('chordLoopBtn');
        this.playStopBtn = document.getElementById('chordPlayBtn');
        this.recordBtn = document.getElementById('chordRecordBtn');
        this.recModeSelect = document.getElementById('chordRecModeSelect');
        this.tapBarBtn = document.getElementById('tapBarBtn');
        this.tapBarFlashTimer = null;
        this.pentagramContainer = document.getElementById('pentagramContainer');
        this.cardsContainer = document.getElementById('chordCardsContainer');
        this.cardElements = [];
        this.lastRenderedChords = [];
        this.lastActiveIndex = -1;
        this.pentagramMeta = { barsPerRow: 4, systemHeight: 164 };
        this.activeMeasureEl = null;
        this.onCardSelect = null;

        this.#populateStyleOptions();
        this.#bindResponsiveResize();
    }

    #populateStyleOptions() {
        if (!this.styleSelect) return;
        this.styleSelect.innerHTML = '';
        Object.entries(GENRE_STYLES).forEach(([key, cfg]) => {
            const opt = document.createElement('option');
            opt.value = key;
            opt.textContent = cfg.label;
            this.styleSelect.appendChild(opt);
        });
    }

    #bindResponsiveResize() {
        if (!this.pentagramContainer || typeof ResizeObserver === 'undefined') return;
        let resizeRaf = null;
        const observer = new ResizeObserver(() => {
            if (resizeRaf) cancelAnimationFrame(resizeRaf);
            resizeRaf = requestAnimationFrame(() => {
                if (this.lastRenderedChords.length) {
                    this.renderPentagram(this.lastRenderedChords, this.lastActiveIndex, false);
                }
            });
        });
        observer.observe(this.pentagramContainer);
    }

    #escapeHtml(text) {
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    syncFromModel(model) {
        this.progressionInput.value = model.progressionText;
        this.bpmInput.value = String(model.bpm);
        this.beatsPerBarInput.value = String(model.beatsPerBar);
        this.beatUnitSelect.value = String(model.beatUnit);
        this.barsPerChordSelect.value = String(model.barsPerChord);
        this.octaveSelect.value = String(model.octave);
        if (this.styleSelect) this.styleSelect.value = model.style;
        if (this.humanizeInput) this.humanizeInput.value = String(model.humanize);
        this.setLoopState(model.loop);
        this.setPlaybackState(model.isPlaying);
        this.renderChordCards(model.parsedChords, model.currentStepIndex);
    }

    renderChordCards(chords, activeIndex = -1) {
        this.lastRenderedChords = chords;
        this.lastActiveIndex = activeIndex;
        this.renderPentagram(chords, activeIndex, true);

        this.cardsContainer.innerHTML = '';
        this.cardElements = [];

        if (!chords.length) {
            this.cardsContainer.innerHTML =
                '<span class="chord-empty-hint">Type chords (Cmaj7), arpeggios (~Cmaj9), glissandos (C4~&gt;G5), record MIDI, or import .mxl/.musicxml</span>';
            return;
        }

        let lastRenderedSection = '';

        chords.forEach((chord, idx) => {
            if (chord.section && chord.section !== lastRenderedSection) {
                lastRenderedSection = chord.section;
                const badge = document.createElement('div');
                badge.className = 'sheet-section-badge';
                badge.textContent = chord.section;
                this.cardsContainer.appendChild(badge);
            }

            const card = document.createElement('div');
            card.className = 'chord-card';
            if (!chord.valid) card.classList.add('invalid');
            if (chord.isRest) card.classList.add('is-rest');
            if (idx === activeIndex) card.classList.add('playing');

            const noteLabels = !chord.valid
                ? 'Unknown'
                : chord.isRest
                    ? 'Tacet / Rest'
                    : chord.notes.slice(0, 5).map((n) => ControllerStateModel.formatNoteName(n)).join(' ');

            const artLabel = chord.articulation === 'glissando'
                ? '<span class="chord-art-badge">GLISS</span>'
                : chord.articulation === 'arp_up'
                    ? '<span class="chord-art-badge">ARP ▲</span>'
                    : chord.articulation === 'arp_down'
                        ? '<span class="chord-art-badge">ARP ▼</span>'
                        : '';

            const durBadge = chord.durationFactor !== 1
                ? `<span class="chord-dur-tag">${chord.durationFactor}x</span>`
                : '';

            const safeSymbol = this.#escapeHtml(chord.symbol);
            const safeNotes = this.#escapeHtml(noteLabels);

            card.innerHTML = `
                <div class="chord-card-header">
                    <span class="chord-bar-num">m.${idx + 1}</span>
                    ${artLabel || durBadge}
                </div>
                <span class="chord-symbol" title="${safeSymbol}">${safeSymbol}</span>
                <span class="chord-notes" title="${safeNotes}">${safeNotes}</span>
            `;

            card.addEventListener('click', () => {
                if (typeof this.onCardSelect === 'function') {
                    this.onCardSelect(idx);
                }
            });

            this.cardElements.push(card);
            this.cardsContainer.appendChild(card);
        });
    }

    renderPentagram(chords, activeIndex = -1, autoScroll = true) {
        if (!this.pentagramContainer) return;

        const { svg, barsPerRow, systemHeight } = GrandStaffRenderer.render(chords, {
            activeIndex,
            containerWidth: this.pentagramContainer.clientWidth,
        });

        this.pentagramMeta = { barsPerRow, systemHeight };
        this.pentagramContainer.innerHTML = svg;
        this.activeMeasureEl = activeIndex >= 0
            ? this.pentagramContainer.querySelector(`.pentagram-measure[data-step="${activeIndex}"]`)
            : null;

        if (autoScroll && activeIndex >= 0) {
            this.#scrollPentagramToStep(activeIndex);
        }
    }

    #scrollPentagramToStep(activeIndex) {
        if (!this.pentagramContainer || activeIndex < 0) return;
        const { barsPerRow, systemHeight } = this.pentagramMeta;
        const activeRow = Math.floor(activeIndex / Math.max(1, barsPerRow));
        const targetTop = Math.max(
            0,
            activeRow * systemHeight - this.pentagramContainer.clientHeight / 2 + systemHeight / 2
        );
        this.pentagramContainer.scrollTo({ top: targetTop, behavior: 'smooth' });
    }

    highlightStep(activeIndex) {
        this.lastActiveIndex = activeIndex;

        if (this.activeMeasureEl) {
            this.activeMeasureEl.classList.remove('is-playing');
            this.activeMeasureEl = null;
        }
        if (this.pentagramContainer && activeIndex >= 0) {
            const nextMeasure = this.pentagramContainer.querySelector(
                `.pentagram-measure[data-step="${activeIndex}"]`
            );
            if (nextMeasure) {
                nextMeasure.classList.add('is-playing');
                this.activeMeasureEl = nextMeasure;
            }
            this.#scrollPentagramToStep(activeIndex);
        }

        let activeCardEl = null;
        this.cardElements.forEach((el, idx) => {
            const isCurrent = idx === activeIndex;
            el.classList.toggle('playing', isCurrent);
            if (isCurrent) activeCardEl = el;
        });

        if (activeCardEl && this.cardsContainer) {
            const container = this.cardsContainer;
            const isVerticalGrid = container.scrollHeight > container.clientHeight + 4;

            if (isVerticalGrid) {
                const targetTop = Math.max(
                    0,
                    activeCardEl.offsetTop - container.offsetTop - container.clientHeight / 2 + activeCardEl.offsetHeight / 2
                );
                container.scrollTo({ top: targetTop, behavior: 'smooth' });
            } else {
                const targetLeft = Math.max(
                    0,
                    activeCardEl.offsetLeft - container.offsetLeft - container.clientWidth / 2 + activeCardEl.offsetWidth / 2
                );
                container.scrollTo({ left: targetLeft, behavior: 'smooth' });
            }
        }
    }

    setPlaybackState(isPlaying) {
        this.playStopBtn.classList.toggle('playing', isPlaying);
        this.playStopBtn.textContent = isPlaying ? '■ Stop' : '▶ Play Song';
    }

    setRecordingState(isRecording) {
        if (!this.recordBtn) return;
        this.recordBtn.classList.toggle('recording', isRecording);
        this.recordBtn.textContent = isRecording ? '■ Rec ON' : '● Record';
    }

    setTapBarState(isArmed, barCount = 0) {
        if (!this.tapBarBtn) return;
        this.tapBarBtn.disabled = !isArmed;
        this.tapBarBtn.classList.toggle('armed', isArmed);
        if (!isArmed) {
            this.tapBarBtn.classList.remove('flash');
            this.tapBarBtn.textContent = '| Tap Bar (Space)';
        } else {
            this.tapBarBtn.textContent = barCount > 0 ? `| Bar ${barCount} (Space)` : '| Tap Bar (Space)';
        }
    }

    flashTapBar(barCount) {
        if (!this.tapBarBtn) return;
        this.tapBarBtn.textContent = `| Bar ${barCount} (Space)`;
        this.tapBarBtn.classList.add('flash');
        if (this.tapBarFlashTimer) clearTimeout(this.tapBarFlashTimer);
        this.tapBarFlashTimer = setTimeout(() => {
            this.tapBarBtn.classList.remove('flash');
            this.tapBarFlashTimer = null;
        }, 120);
    }

    setLoopState(isLooping) {
        this.loopToggleBtn.classList.toggle('active', isLooping);
        this.loopToggleBtn.textContent = isLooping ? 'Loop: ON' : 'Loop: OFF';
    }

    setDawSyncState(isSynced) {
        if (!this.dawSyncBtn) return;
        this.dawSyncBtn.classList.toggle('active', isSynced);
        this.dawSyncBtn.textContent = isSynced ? 'DAW Sync: ON' : 'DAW Sync: OFF';
    }
}