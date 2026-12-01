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

function wrapKaraokeLine(text: string, maxChars = 44): string {
  const clean = text.replace(/\{|\}/g, '').trim();
  if (clean.length <= maxChars) return clean;
  const words = clean.split(/\s+/);
  const mid = Math.ceil(words.length / 2);
  return `${words.slice(0, mid).join(' ')}\\N${words.slice(mid).join(' ')}`;
}

function buildAssKaraokePayload(line: LrcLine, clampedEnd: number, trimStart: number): string {
  const words = line.words;
  if (!words || words.length === 0) {
    const clampedStart = Math.max(0, line.time - trimStart);
    const durCs = Math.max(10, Math.round((clampedEnd - clampedStart) * 100));
    return `{\\kf${durCs}}${wrapKaraokeLine(line.text)}`;
  }

  const totalLen = words.reduce((acc, w) => acc + w.text.length + 1, 0);
  const splitAtChar = totalLen > 44 ? Math.ceil(totalLen / 2) : Infinity;
  let runningChars = 0;
  let insertedBreak = false;

  const parts: string[] = [];
  for (let idx = 0; idx < words.length; idx++) {
    const w = words[idx];
    const nextW = words[idx + 1];
    const wStart = Math.max(0, w.time - trimStart);
    const wEnd = nextW
      ? Math.max(wStart + 0.08, nextW.time - trimStart)
      : Math.max(wStart + 0.2, clampedEnd);

    const durCs = Math.max(8, Math.round((wEnd - wStart) * 100));
    const safeWord = w.text.replace(/\{|\}/g, '');

    let suffix = idx < words.length - 1 ? ' ' : '';
    runningChars += safeWord.length + 1;
    if (!insertedBreak && runningChars >= splitAtChar && idx < words.length - 1) {
      suffix = '\\N';
      insertedBreak = true;
    }

    parts.push(`{\\kf${durCs}}${safeWord}${suffix}`);
  }

  return parts.join('');
}

export function lrcToAss(lrcContent: string, trimStart = 0, aspectRatio: '16:9' | '9:16' = '16:9'): string {
  const parsed = parseLrc(lrcContent);
  const playResX = aspectRatio === '9:16' ? 1080 : 1920;
  const playResY = aspectRatio === '9:16' ? 1920 : 1080;
  const fontSize = aspectRatio === '9:16' ? 58 : 74;
  const marginSide = aspectRatio === '9:16' ? 70 : 130;
  // Staggered 2-line Karaoke:
  // Even lines -> Top-Left (Alignment=1), Odd lines -> Bottom-Right (Alignment=3)
  // Inactive = White (&H00FFFFFF), Active sweep = Red (&H00222EEA in BGR)
  const marginVBottom = aspectRatio === '9:16' ? 230 : 90;
  const marginVTop = marginVBottom + Math.round(fontSize * 1.3);

  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${playResX}
PlayResY: ${playResY}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: KaraokeTop,Arial,${fontSize},&H00222EEA,&H00FFFFFF,&H0042101E,&H88000000,-1,0,0,0,100,100,0.4,0,1,5,3,1,${marginSide},${marginSide},${marginVTop},1
Style: KaraokeBottom,Arial,${fontSize},&H00222EEA,&H00FFFFFF,&H0042101E,&H88000000,-1,0,0,0,100,100,0.4,0,1,5,3,3,${marginSide},${marginSide},${marginVBottom},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const events: string[] = [];
  for (let i = 0; i < parsed.length; i++) {
    const curr = parsed[i];
    const prev = parsed[i - 1];
    const next = parsed[i + 1];

    const startSec = curr.time - trimStart;
    const endSec = (next ? Math.min(next.time, curr.time + 8) : curr.time + 5) - trimStart;
    if (endSec <= 0) continue;

    const style = i % 2 === 0 ? 'KaraokeTop' : 'KaraokeBottom';
    const clampedStart = Math.max(0, startSec);
    const waitStart = prev
      ? Math.max(0, prev.time - trimStart)
      : Math.max(0, clampedStart - 4);
    const plainWrapped = wrapKaraokeLine(curr.text);

    // Waiting state (pure white before this line's turn)
    if (clampedStart > waitStart + 0.05) {
      events.push(
        `Dialogue: 0,${formatAssTime(waitStart)},${formatAssTime(clampedStart)},${style},,0,0,0,,{\\k0}${plainWrapped}`
      );
    }

    // Active state (smooth word-by-word or line white -> red sweep)
    const activePayload = buildAssKaraokePayload(curr, endSec, trimStart);
    events.push(
      `Dialogue: 0,${formatAssTime(clampedStart)},${formatAssTime(endSec)},${style},,0,0,0,,${activePayload}`
    );
  }

  return header + events.join('\n') + '\n';
}
