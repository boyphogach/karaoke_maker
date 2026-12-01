export interface LrcLine {
  time: number; // seconds
  text: string;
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

export function parseLrc(lrcContent: string): LrcLine[] {
  const lines: LrcLine[] = [];
  const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)/;

  for (const rawLine of lrcContent.split(/\r?\n/)) {
    const match = rawLine.match(regex);
    if (!match) continue;
    const min = Number(match[1]);
    const sec = Number(match[2]);
    const msStr = (match[3] || '0').padEnd(3, '0').slice(0, 3);
    const ms = Number(msStr);
    const time = min * 60 + sec + ms / 1000;
    const text = match[4].trim();
    if (text) {
      lines.push({ time, text });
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

export function lrcToAss(lrcContent: string, trimStart = 0, aspectRatio: '16:9' | '9:16' = '16:9'): string {
  const parsed = parseLrc(lrcContent);
  const playResX = aspectRatio === '9:16' ? 1080 : 1920;
  const playResY = aspectRatio === '9:16' ? 1920 : 1080;
  const fontSize = aspectRatio === '9:16' ? 60 : 74;
  const marginV = aspectRatio === '9:16' ? 300 : 105;

  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${playResX}
PlayResY: ${playResY}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Karaoke,Tahoma,${fontSize},&H0000D7FF,&H00FFFFFF,&H00381006,&H90000000,-1,0,0,0,100,100,0.5,0,1,4.5,2.5,2,60,60,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const events: string[] = [];
  for (let i = 0; i < parsed.length; i++) {
    const curr = parsed[i];
    const next = parsed[i + 1];
    const startSec = curr.time - trimStart;
    const endSec = (next ? Math.min(next.time, curr.time + 8) : curr.time + 5) - trimStart;
    if (endSec <= 0) continue;

    const clampedStart = Math.max(0, startSec);
    const durCs = Math.max(10, Math.round((endSec - clampedStart) * 100));
    const safeText = curr.text.replace(/\{|\}/g, '');
    events.push(
      `Dialogue: 0,${formatAssTime(clampedStart)},${formatAssTime(endSec)},Karaoke,,0,0,0,,{\\kf${durCs}}${safeText}`
    );
  }

  return header + events.join('\n') + '\n';
}
