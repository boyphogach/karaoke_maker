import type { LrcLine } from '@/types';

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

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
