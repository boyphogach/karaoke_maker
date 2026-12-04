import type { LyricStyle } from '../types/index.js';

export interface LrcWord {
  time: number; // seconds
  text: string;
}

export interface LrcLine {
  time: number; // seconds
  text: string;
  words?: LrcWord[];
}

export interface LrclibResult {
  id: number;
  trackName: string;
  artistName: string;
  duration: number;
  syncedLyrics: string | null;
  plainLyrics: string | null;
}

export async function searchSyncedLyrics(query: string): Promise<LrclibResult[]> {
  const cleanQuery = query
    .replace(/\(karaoke.*?\)|\[karaoke.*?\]|karaoke|beat|instrumental|official|mv|lyrics/gi, '')
    .replace(/[-_|]+/g, ' ')
    .trim();

  const url = `https://lrclib.net/api/search?q=${encodeURIComponent(cleanQuery || query)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'KaraokeMaker/1.0' },
  });
  if (!res.ok) {
    throw new Error(`LRCLIB error: ${res.status}`);
  }
  const data = (await res.json()) as LrclibResult[];
  return data.filter((item) => Boolean(item.syncedLyrics)).slice(0, 10);
}

function parseWordTagTime(minStr: string, secStr: string, msStr = '0'): number {
  const min = Number(minStr);
  const sec = Number(secStr);
  const ms = Number(msStr.padEnd(3, '0').slice(0, 3));
  return min * 60 + sec + ms / 1000;
}

export function parseLrc(lrcContent: string): LrcLine[] {
  const lines: LrcLine[] = [];
  const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)/;
  const wordRegex = /<(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?>([^<]*)/g;

  for (const rawLine of lrcContent.split(/\r?\n/)) {
    const match = rawLine.match(regex);
    if (!match) continue;
    const time = parseWordTagTime(match[1], match[2], match[3]);
    const body = match[4].trim();
    if (!body) continue;

    const words: LrcWord[] = [];
    let wMatch: RegExpExecArray | null;
    wordRegex.lastIndex = 0;
    while ((wMatch = wordRegex.exec(body)) !== null) {
      const wTime = parseWordTagTime(wMatch[1], wMatch[2], wMatch[3]);
      const wText = wMatch[4].trim();
      if (wText) {
        words.push({ time: wTime, text: wText });
      }
    }

    const plainText = words.length > 0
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

function formatAssTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const cs = Math.floor((s % 1) * 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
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
const MAX_LAST_WORD_SECONDS = 5;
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

function buildAssKaraokePayload(line: LrcLine, clampedEnd: number, trimStart: number): string {
  const words = line.words;
  if (!words || words.length === 0) {
    const clampedStart = Math.max(0, line.time - trimStart);
    const durCs = Math.max(10, Math.round((clampedEnd - clampedStart) * 100));
    return `{\\kf${durCs}}${line.text.replace(/\{|\}/g, '')}`;
  }

  const parts: string[] = [];
  for (let idx = 0; idx < words.length; idx++) {
    const w = words[idx];
    const nextW = words[idx + 1];
    const wStart = Math.max(0, w.time - trimStart);
    const wEnd = nextW
      ? Math.max(wStart + 0.08, nextW.time - trimStart)
      : Math.max(wStart + 0.2, Math.min(clampedEnd, wStart + MAX_LAST_WORD_SECONDS));

    const durCs = Math.max(8, Math.round((wEnd - wStart) * 100));
    const safeWord = w.text.replace(/\{|\}/g, '');
    const suffix = idx < words.length - 1 ? ' ' : '';

    parts.push(`{\\kf${durCs}}${safeWord}${suffix}`);
  }

  return parts.join('');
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

export const DEFAULT_LYRIC_STYLE: LyricStyle = {
  fontFamily: 'Arial',
  sizeScale: 1,
  baseColor: '#FFFFFF',
  activeColor: '#EA2E22',
  outlineColor: '#1E1042',
  outlineScale: 1,
  bold: true,
  italic: false,
  uppercase: false,
  shadow: true,
  layout: 'alternate',
  raise: 0,
};

// "#RRGGBB" -> ASS "&HBBGGRR" (ASS stores colors as blue-green-red)
function hexToAss(hex: string): string {
  const h = hex.replace('#', '');
  return `&H${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase();
}

// Style lines want the full &HAABBGGRR form
const styleColor = (assColor: string): string => `&H00${assColor.slice(2)}`;

export function lrcToAss(
  lrcContent: string,
  trimStart = 0,
  aspectRatio: '16:9' | '9:16' = '16:9',
  lyricStyle?: LyricStyle
): string {
  const st = { ...DEFAULT_LYRIC_STYLE, ...lyricStyle };
  const cues = scheduleKaraokeLines(
    splitKaraokeLines(parseLrc(lrcContent), KARAOKE_MAX_CHARS[aspectRatio])
  ).map((cue) =>
    st.uppercase
      ? {
          ...cue,
          text: cue.text.toUpperCase(),
          words: cue.words?.map((w) => ({ ...w, text: w.text.toUpperCase() })),
        }
      : cue
  );
  const playResX = aspectRatio === '9:16' ? 1080 : 1920;
  const playResY = aspectRatio === '9:16' ? 1920 : 1080;
  const fontSize = Math.round((aspectRatio === '9:16' ? 58 : 74) * st.sizeScale);
  const marginSide = aspectRatio === '9:16' ? 70 : 130;
  const outline = Math.round(fontSize * 0.0676 * st.outlineScale * 10) / 10;
  const shadow = st.shadow ? 3 : 0;
  const bold = st.bold ? -1 : 0;
  const italic = st.italic ? -1 : 0;
  // Primary = sung (sweep) color, Secondary = color before the sweep reaches the word
  const active = hexToAss(st.activeColor);
  const base = hexToAss(st.baseColor);
  const outlineColor = hexToAss(st.outlineColor);
  // Alignment: 1 = bottom-left, 2 = bottom-center, 3 = bottom-right
  const topAlign = st.layout === 'center' ? 2 : 1;
  const bottomAlign = st.layout === 'alternate' ? 3 : st.layout === 'center' ? 2 : 1;
  const marginVBottom =
    (aspectRatio === '9:16' ? 230 : 90) + Math.round((st.raise / 100) * playResY);
  const marginVTop = marginVBottom + Math.round(fontSize * 1.3);
  const countdownFontSize = Math.round(fontSize * 1.3);
  const marginVCountdown = marginVTop + Math.round(fontSize * 1.3);

  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${playResX}
PlayResY: ${playResY}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: KaraokeTop,${st.fontFamily},${fontSize},${styleColor(active)},${styleColor(base)},${styleColor(outlineColor)},&H88000000,${bold},${italic},0,0,100,100,0.4,0,1,${outline},${shadow},${topAlign},${marginSide},${marginSide},${marginVTop},1
Style: KaraokeBottom,${st.fontFamily},${fontSize},${styleColor(active)},${styleColor(base)},${styleColor(outlineColor)},&H88000000,${bold},${italic},0,0,100,100,0.4,0,1,${outline},${shadow},${bottomAlign},${marginSide},${marginSide},${marginVBottom},1
Style: Countdown,${st.fontFamily},${countdownFontSize},${styleColor(active)},${styleColor(active)},${styleColor(outlineColor)},&H88000000,-1,0,0,0,100,100,0,0,1,${outline},${shadow},1,${marginSide},${marginSide},${marginVCountdown},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const events: string[] = [];
  const addEvent = (start: number, end: number, style: string, payload: string) => {
    events.push(
      `Dialogue: 0,${formatAssTime(start)},${formatAssTime(end)},${style},,0,0,0,,${payload}`
    );
  };

  for (const cue of cues) {
    const endSec = cue.hideAt - trimStart;
    if (endSec <= 0) continue;

    const style = cue.slot === 'top' ? 'KaraokeTop' : 'KaraokeBottom';
    const clampedStart = Math.max(0, cue.time - trimStart);
    const waitStart = Math.max(0, cue.showAt - trimStart);

    // Waiting state (pure white before this line's turn)
    if (clampedStart > waitStart + 0.05) {
      addEvent(waitStart, clampedStart, style, `{\\1c${base}&}${cue.text.replace(/\{|\}/g, '')}`);
    }

    // One digit per second; digits that fall before the start of the video are dropped
    if (cue.countdown && cue.time > trimStart) {
      for (let n = COUNTDOWN_SECONDS; n >= 1; n--) {
        const from = cue.time - n - trimStart;
        if (from < -0.05) continue;
        addEvent(from, from + 1, 'Countdown', `{\\fscx140\\fscy140\\t(0,250,\\fscx100\\fscy100)}${n}`);
      }
    }

    // Active state (smooth word-by-word or line white -> red sweep)
    addEvent(clampedStart, endSec, style, buildAssKaraokePayload(cue, endSec, trimStart));
  }

  return header + events.join('\n') + '\n';
}
