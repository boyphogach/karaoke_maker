import type { LrcLine, LrcWord } from '@/types';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// Krumhansl-Schmuckler key profiles
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export function freqToMidi(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440);
}

export function midiToNoteName(midi: number): string {
  const rounded = Math.round(midi);
  const octave = Math.floor(rounded / 12) - 1;
  const note = NOTE_NAMES[((rounded % 12) + 12) % 12];
  return `${note}${octave}`;
}

export function freqToNoteName(freq: number): string {
  if (!Number.isFinite(freq) || freq <= 0) return '--';
  return midiToNoteName(freqToMidi(freq));
}

export function classifyVocalRange(centerMidi: number): string {
  if (centerMidi < 53) return 'Nam trầm (Bass / Baritone)';
  if (centerMidi < 59) return 'Nam trung / Cao (Tenor)';
  if (centerMidi < 64) return 'Nữ trầm (Alto)';
  return 'Nữ cao (Soprano)';
}

export interface DetectedKey {
  keyIndex: number; // 0 = C, 1 = C#, ... 11 = B
  mode: 'Major' | 'Minor';
  label: string;
  confidence?: number; // 0-1, only set when detected by the backend
}

/**
 * Estimates musical key from an AudioBuffer using a lightweight DFT chromagram
 * on the middle 45 seconds of the track.
 */
export function detectMusicalKeyFromBuffer(buffer: AudioBuffer): DetectedKey {
  const sampleRate = buffer.sampleRate;
  const channel = buffer.getChannelData(0);
  const startSample = Math.min(channel.length - 1, Math.floor(buffer.duration * 0.2 * sampleRate));
  const analyzeSamples = Math.min(channel.length - startSample, Math.floor(35 * sampleRate));

  const chroma = new Float64Array(12);
  const frameSize = 4096;
  const hop = frameSize * 2;

  // Precompute reference frequencies for MIDI 36 (C2) to 83 (B5)
  const minMidi = 36;
  const maxMidi = 83;

  for (let offset = startSample; offset + frameSize < startSample + analyzeSamples; offset += hop) {
    // Goertzel-like energy accumulation per semitone bin
    for (let midi = minMidi; midi <= maxMidi; midi++) {
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      const omega = (2 * Math.PI * freq) / sampleRate;
      const coeff = 2 * Math.cos(omega);
      let s0 = 0;
      let s1 = 0;
      let s2 = 0;
      // Subsample step=2 for speed
      for (let i = 0; i < frameSize; i += 2) {
        s0 = channel[offset + i] + coeff * s1 - s2;
        s2 = s1;
        s1 = s0;
      }
      const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
      if (power > 0) {
        chroma[midi % 12] += Math.sqrt(power);
      }
    }
  }

  let bestScore = -Infinity;
  let bestKey = 0;
  let bestMode: 'Major' | 'Minor' = 'Major';

  for (let shift = 0; shift < 12; shift++) {
    let majScore = 0;
    let minScore = 0;
    for (let i = 0; i < 12; i++) {
      const c = chroma[(i + shift) % 12];
      majScore += c * MAJOR_PROFILE[i];
      minScore += c * MINOR_PROFILE[i];
    }
    if (majScore > bestScore) {
      bestScore = majScore;
      bestKey = shift;
      bestMode = 'Major';
    }
    if (minScore > bestScore) {
      bestScore = minScore;
      bestKey = shift;
      bestMode = 'Minor';
    }
  }

  return {
    keyIndex: bestKey,
    mode: bestMode,
    label: `${NOTE_NAMES[bestKey]} ${bestMode}`,
  };
}

/**
 * Suggests semitone shift (-6 to +6) to align a song's key with the user's comfortable vocal center.
 */
export function suggestSemitonesForVoice(
  userCenterFreq: number,
  songKeyIndex: number
): number {
  const userMidi = Math.round(freqToMidi(userCenterFreq));
  const userPitchClass = ((userMidi % 12) + 12) % 12;
  let diff = userPitchClass - songKeyIndex;
  while (diff > 6) diff -= 12;
  while (diff < -6) diff += 12;
  return diff;
}

function parseTagSeconds(minStr: string, secStr: string, msStr = '0'): number {
  const min = Number(minStr);
  const sec = Number(secStr);
  const ms = Number(msStr.padEnd(3, '0').slice(0, 3));
  return min * 60 + sec + ms / 1000;
}

export function parseLrcLines(lrcContent: string): LrcLine[] {
  const lines: LrcLine[] = [];
  const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)/;
  const wordRegex = /<(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?>([^<]*)/g;

  for (const raw of lrcContent.split(/\r?\n/)) {
    const m = raw.match(regex);
    if (!m) continue;
    const time = parseTagSeconds(m[1], m[2], m[3]);
    const body = m[4].trim();
    if (!body) continue;

    const words: { time: number; text: string }[] = [];
    let wm: RegExpExecArray | null;
    wordRegex.lastIndex = 0;
    while ((wm = wordRegex.exec(body)) !== null) {
      const wt = parseTagSeconds(wm[1], wm[2], wm[3]);
      const wText = wm[4].trim();
      if (wText) words.push({ time: wt, text: wText });
    }

    const plainText =
      words.length > 0
        ? words.map((w) => w.text).join(' ')
        : body.replace(/<\d{1,2}:\d{2}(?:\.\d{1,3})?>/g, '').trim();

    if (plainText) {
      lines.push({
        time,
        text: plainText,
        words: words.length > 0 ? words : undefined,
      });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

// Longest lyric row that still fits on a single line in each frame shape
export const KARAOKE_MAX_CHARS = { '16:9': 36, '9:16': 28 } as const;

export function getKaraokeLineEnd(line: LrcLine, next?: LrcLine): number {
  // A line with a long held phrase must stay on screen until its last word has been sung
  const lastWord = line.words?.[line.words.length - 1];
  const hold = Math.max(line.time + (next ? 8 : 5), lastWord ? lastWord.time + 3 : 0);
  return next ? Math.min(next.time, hold) : hold;
}

// Where to cut a long row: punctuation first, then a breath pause, then the most even halves
function findBreakIndex(tokens: string[], times?: number[]): number {
  const total = tokens.join(' ').length;
  let best = 1;
  let bestCost = Infinity;
  for (let i = 1; i < tokens.length; i++) {
    const leftLen = tokens.slice(0, i).join(' ').length;
    let cost = Math.abs(total - 1 - 2 * leftLen) / total;
    if (/[,.;:!?…]$/.test(tokens[i - 1])) cost -= 0.5;
    if (times && times[i] - times[i - 1] > 0.9) cost -= 0.25;
    if (i === 1 || i === tokens.length - 1) cost += 0.4;
    if (cost < bestCost) {
      bestCost = cost;
      best = i;
    }
  }
  return best;
}

// The sweep of a line's final word never lasts longer than this
export const MAX_LAST_WORD_SECONDS = 5;
// A hole this long between two words means the line's timing is broken
const MAX_WORD_GAP_SECONDS = 8;

// Cuts a line at such holes, so no row stays frozen on screen waiting for its next word
function splitAtHoles(line: LrcLine): LrcLine[] {
  const { words } = line;
  if (!words) return [line];

  const groups: LrcWord[][] = [];
  words.forEach((word, i) => {
    if (i === 0 || word.time - words[i - 1].time > MAX_WORD_GAP_SECONDS) groups.push([]);
    groups[groups.length - 1].push(word);
  });
  if (groups.length < 2) return [line];

  return groups.map((group, i) => ({
    time: i === 0 ? line.time : group[0].time,
    text: group.map((w) => w.text).join(' '),
    words: group,
  }));
}

/** Turns every long lyric line into consecutive single-row lines, keeping word timings. */
export function splitKaraokeLines(lines: LrcLine[], maxChars: number): LrcLine[] {
  return lines.flatMap(splitAtHoles).flatMap((line, idx, whole) => {
    if (line.text.length <= maxChars) return [line];

    const { words } = line;
    if (words && words.length > 0) {
      const splitWords = (part: LrcWord[], time: number): LrcLine[] => {
        const tokens = part.map((w) => w.text);
        const text = tokens.join(' ');
        if (text.length <= maxChars || part.length < 2) return [{ time, text, words: part }];
        const at = findBreakIndex(tokens, part.map((w) => w.time));
        return [...splitWords(part.slice(0, at), time), ...splitWords(part.slice(at), part[at].time)];
      };
      return splitWords(words, line.time);
    }

    // Without word timings, share the line's duration in proportion to text length
    const duration = getKaraokeLineEnd(line, whole[idx + 1]) - line.time;
    const splitText = (tokens: string[]): string[] => {
      const text = tokens.join(' ');
      if (text.length <= maxChars || tokens.length < 2) return [text];
      const at = findBreakIndex(tokens);
      return [...splitText(tokens.slice(0, at)), ...splitText(tokens.slice(at))];
    };
    const parts = splitText(line.text.trim().split(/\s+/));
    const totalChars = parts.reduce((acc, p) => acc + p.length, 0);
    let before = 0;
    return parts.map((text) => {
      const time = line.time + (duration * before) / totalChars;
      before += text.length;
      return { time, text };
    });
  });
}

export const COUNTDOWN_SECONDS = 3;
// A silent stretch this long counts as an interlude, so the singer gets a new countdown
const INTERLUDE_SECONDS = 8;
// How long before its first word a countdown line appears on screen
const CUE_LEAD_SECONDS = 4;

export interface KaraokeCue extends LrcLine {
  slot: 'top' | 'bottom';
  showAt: number;
  hideAt: number;
  countdown: boolean;
}

// LRC stores no end times, so estimate when the singing of a line stops
function estimateSungEnd(line: LrcLine): number {
  const lastWord = line.words?.[line.words.length - 1];
  if (lastWord) return lastWord.time + 1;
  return line.time + Math.max(3, line.text.split(/\s+/).length * 0.5);
}

/**
 * Decides when and where each line is on screen. Lines alternate between the two rows;
 * the first line and every line after an interlude restart on the top row with a countdown.
 */
export function scheduleKaraokeLines(lines: LrcLine[]): KaraokeCue[] {
  const needsCountdown = lines.map(
    (line, i) => i === 0 || line.time - estimateSungEnd(lines[i - 1]) >= INTERLUDE_SECONDS
  );
  const cues: KaraokeCue[] = [];

  lines.forEach((line, i) => {
    const prev = cues[i - 1];
    const next = lines[i + 1];
    const countdown = needsCountdown[i];

    let showAt: number;
    if (countdown) showAt = Math.max(0, line.time - CUE_LEAD_SECONDS);
    // The line following a countdown line appears together with it
    else showAt = prev.countdown ? prev.showAt : prev.time;

    let hideAt = getKaraokeLineEnd(line, next);
    // Clear the screen before the next countdown starts
    if (next && needsCountdown[i + 1]) hideAt = Math.min(hideAt, next.time - CUE_LEAD_SECONDS);

    const slot = countdown || prev.slot === 'bottom' ? 'top' : 'bottom';
    cues.push({ ...line, slot, showAt, hideAt, countdown });
  });

  return cues;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
