import os
import re
import sys
import unicodedata
from pathlib import Path

os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

import torch
import whisper

# Avoid Windows CPU Access Violation (0xC0000005) in PyTorch MultiheadAttention fastpath & Whisper SDPA
if hasattr(torch.backends, "mha"):
    torch.backends.mha.set_fastpath_enabled(False)
if hasattr(whisper.model, "MultiHeadAttention"):
    whisper.model.MultiHeadAttention.use_sdpa = False


def format_lrc_time(seconds: float, word_tag: bool = False) -> str:
    s = max(0.0, float(seconds))
    mins = int(s // 60)
    secs = s % 60
    if word_tag:
        return f"<{mins:02d}:{secs:05.2f}>"
    return f"[{mins:02d}:{secs:05.2f}]"


def normalize_token(token: str) -> str:
    t = token.lower().strip()
    t = re.sub(r"[^\w\s]", "", t)
    t = unicodedata.normalize("NFD", t)
    t = "".join(ch for ch in t if unicodedata.category(ch) != "Mn")
    return t.replace("đ", "d")


def strip_time_tags(line: str) -> str:
    """Removes any [mm:ss.xx] or <mm:ss.xx> tags from a lyric line."""
    line = re.sub(r"^\s*\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]\s*", "", line)
    return re.sub(r"<\d{1,2}:\d{2}(?:\.\d{1,3})?>", "", line).strip()


# Phrases Whisper learned from YouTube subtitles and "hears" in silence or music
HALLUCINATION_PHRASES = [
    'subscribe cho kenh',
    'dang ky kenh',
    'ghien mi go',
    'khong bo lo nhung video',
    'cam on cac ban da xem',
    'hen gap lai cac ban',
    'like va subscribe',
    'amara org',
]


def is_known_hallucination(text: str) -> bool:
    norm = ' '.join(normalize_token(w) for w in text.split())
    return any(p in norm for p in HALLUCINATION_PHRASES)


def drop_hallucinations(segments: list[dict]) -> list[dict]:
    """Removes text Whisper invents over instrumental parts.

    It shows up as a loop (very high compression ratio) or as more words than
    anyone could sing in that time. Left in, it can be matched to real lyrics.
    """
    kept = []
    for seg in segments:
        count = len((seg.get("text") or "").split())
        too_fast = count >= 3 and float(seg["end"]) - float(seg["start"]) < count * 0.12
        if is_known_hallucination(seg.get("text") or "") or float(seg.get("compression_ratio") or 0) > 2.4 or too_fast:
            continue
        kept.append(seg)
    return kept


def drop_off_script_segments(segments: list[dict], reference_text: str) -> list[dict]:
    """With the real lyrics known, a heard line that shares almost no words with them is invented."""
    vocab = {normalize_token(w) for w in reference_text.split()} - {''}
    kept = []
    for seg in segments:
        heard = [normalize_token(w) for w in (seg.get('text') or '').split()]
        heard = [w for w in heard if w]
        if heard and sum(w in vocab for w in heard) / len(heard) < 0.35:
            continue
        kept.append(seg)
    return kept


def format_elrc_line(words_with_time: list[tuple[float, str]]) -> str:
    if not words_with_time:
        return ""
    line_start = words_with_time[0][0]
    parts = [f"{format_lrc_time(t, word_tag=True)}{txt}" for t, txt in words_with_time]
    return f"{format_lrc_time(line_start)}{' '.join(parts)}"


def words_to_karaoke_lines(
    segments: list[dict], max_words: int = 8, pause_sec: float = 0.55
) -> list[str]:
    lrc_lines: list[str] = []

    for seg in segments:
        words = seg.get("words") or []
        if not words:
            text = (seg.get("text") or "").strip()
            if text:
                lrc_lines.append(f"{format_lrc_time(seg['start'])}{text}")
            continue

        chunk: list[dict] = []
        for w in words:
            word_text = (w.get("word") or "").strip()
            if not word_text:
                continue

            if chunk:
                prev_end = float(chunk[-1].get("end", chunk[-1]["start"]))
                curr_start = float(w["start"])
                if len(chunk) >= max_words or (curr_start - prev_end) > pause_sec:
                    elrc = format_elrc_line(
                        [(float(x["start"]), (x.get("word") or "").strip()) for x in chunk]
                    )
                    if elrc:
                        lrc_lines.append(elrc)
                    chunk = []

            chunk.append(w)

        if chunk:
            elrc = format_elrc_line(
                [(float(x["start"]), (x.get("word") or "").strip()) for x in chunk]
            )
            if elrc:
                lrc_lines.append(elrc)

    return lrc_lines


# Whisper stamps a sung word when the voice is already well into it, so every time is moved
# earlier by this much (never before the previous recognised word has finished)
START_LEAD_SEC = 0.0

# Typical sung pace, used where Whisper gave no timing for the words
SECONDS_PER_WORD = 0.45


def match_words(ref_seq: list[str], wh_seq: list[str]) -> list[tuple[int, int]]:
    """Whole-song alignment that keeps matches in long unbroken runs.

    Songs repeat their chorus word for word. Picking the longest matching block first
    (difflib) can pair one chorus with a later one and strand everything in between,
    so score the full sequence: +2 per matched word, -1 each time a gap is opened.
    """
    n, m = len(ref_seq), len(wh_seq)
    never = -10**9
    # hit[i][j]: best score ending in a match of ref i-1 with heard j-1; gap: ending in a skip
    hit = [[never] * (m + 1) for _ in range(n + 1)]
    gap = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            if ref_seq[i - 1] == wh_seq[j - 1]:
                hit[i][j] = max(hit[i - 1][j - 1], gap[i - 1][j - 1]) + 2
            gap[i][j] = max(gap[i - 1][j], gap[i][j - 1], hit[i - 1][j] - 1, hit[i][j - 1] - 1)

    pairs: list[tuple[int, int]] = []
    i, j = n, m
    in_hit = hit[n][m] > gap[n][m]
    while i > 0 and j > 0:
        if in_hit:
            pairs.append((i - 1, j - 1))
            in_hit = hit[i - 1][j - 1] >= gap[i - 1][j - 1]
            i, j = i - 1, j - 1
        elif gap[i][j] == gap[i - 1][j]:
            i -= 1
        elif gap[i][j] == gap[i][j - 1]:
            j -= 1
        elif gap[i][j] == hit[i - 1][j] - 1:
            i, in_hit = i - 1, True
        else:
            j, in_hit = j - 1, True
    return pairs[::-1]


def find_voiced_regions(audio, sr: int = 16000) -> list[tuple[float, float]]:
    """Time spans where the (separated) vocal track is clearly loud, i.e. someone is singing.

    Whisper sometimes hears nothing in a sung intro and writes a "subscribe" line instead; the
    loudness still shows where the singing is, so unheard words can be placed on it.
    """
    import numpy as np

    hop = int(sr * 0.1)
    n = len(audio) // hop
    if n < 20:
        return []
    frames = audio[: n * hop].reshape(n, hop)
    db = 20 * np.log10(np.sqrt((frames**2).mean(axis=1)) + 1e-6)
    loud = db > np.percentile(db, 90) - 14  # well above the music left in the stem
    spans: list[list[float]] = []
    for i, on in enumerate(loud):
        if not on:
            continue
        t = i * 0.1
        if spans and t - spans[-1][1] <= 1.0:  # bridge short dips between words
            spans[-1][1] = t + 0.1
        else:
            spans.append([t, t + 0.1])
    return [(a, b) for a, b in spans if b - a >= 3.0]


def spread_on_voiced(
    start_t: float, end_t: float, count: int, voiced: list[tuple[float, float]]
) -> list[float] | None:
    """Evenly spaces count words over the singing inside [start_t, end_t]; None if too little."""
    spans = [(max(a, start_t), min(b, end_t)) for a, b in voiced if b > start_t and a < end_t]
    spans = [(a, b) for a, b in spans if b - a > 0.05]
    total = sum(b - a for a, b in spans)
    if total < count * 0.2:
        return None
    times = []
    for k in range(count):
        pos = total * k / count
        for a, b in spans:
            if pos <= b - a:
                times.append(a + pos)
                break
            pos -= b - a
    return times


def fill_missing_times(
    word_times: list[float | None],
    line_of: list[int],
    audio_start: float,
    audio_end: float,
    voiced: list[tuple[float, float]] | None = None,
) -> None:
    """Gives every unmatched word a time, working on one unmatched run at a time."""
    total = len(word_times)
    i = 0
    while i < total:
        if word_times[i] is not None:
            i += 1
            continue
        end = i
        while end < total and word_times[end] is None:
            end += 1
        prev, nxt = i - 1, end if end < total else None

        placed = None
        if voiced and nxt is not None:
            end_t = float(word_times[nxt])  # type: ignore[arg-type]
            if prev < 0:
                placed = spread_on_voiced(0.0, end_t, end - i, voiced)
            else:
                start_t = float(word_times[prev]) + 0.3  # type: ignore[arg-type]
                if end_t - start_t > (nxt - prev) * SECONDS_PER_WORD * 2:  # a long unheard stretch
                    placed = spread_on_voiced(start_t, end_t, end - i, voiced)
        if placed:
            for k, t in zip(range(i, end), placed):
                word_times[k] = t
            i = end
            continue

        if prev < 0 and nxt is None:
            step = max(1.0, audio_end - audio_start) / total
            for k in range(i, end):
                word_times[k] = audio_start + k * step
        elif prev < 0:
            for k in range(i, end):
                word_times[k] = max(0.0, word_times[nxt] - (nxt - k) * SECONDS_PER_WORD)  # type: ignore[operator]
        elif nxt is None:
            for k in range(i, end):
                word_times[k] = word_times[prev] + (k - prev) * SECONDS_PER_WORD  # type: ignore[operator]
        else:
            start_t, end_t = float(word_times[prev]), float(word_times[nxt])  # type: ignore[arg-type]
            span = end_t - start_t
            if span <= (nxt - prev) * SECONDS_PER_WORD * 2:
                for k in range(i, end):
                    word_times[k] = start_t + (k - prev) / (nxt - prev) * span
            else:
                # Far more time than words (a solo or an unheard part): never stretch a line
                # across it. The rest of the previous line follows on; all later words lead
                # straight into the next recognised one.
                for k in range(i, end):
                    if line_of[k] == line_of[prev]:
                        word_times[k] = start_t + (k - prev) * SECONDS_PER_WORD
                    else:
                        word_times[k] = end_t - (nxt - k) * SECONDS_PER_WORD
        i = end


def align_reference_lyrics(
    reference_text: str, segments: list[dict], voiced: list[tuple[float, float]] | None = None
) -> list[str]:
    # Strip any existing [mm:ss.xx] or <mm:ss.xx> tags
    raw_lines = []
    for ln in reference_text.splitlines():
        cleaned = strip_time_tags(ln)
        if cleaned:
            raw_lines.append(cleaned)

    lines = raw_lines
    if not lines:
        return words_to_karaoke_lines(segments)

    # Flatten whisper words
    whisper_words: list[tuple[str, float, float]] = []
    for seg in segments:
        words = seg.get("words") or []
        if words:
            for w in words:
                norm = normalize_token(w.get("word") or "")
                if norm:
                    whisper_words.append((norm, float(w["start"]), float(w.get("end", w["start"]))))
        else:
            tokens = [normalize_token(t) for t in (seg.get("text") or "").split()]
            tokens = [t for t in tokens if t]
            if tokens:
                dur = max(0.2, float(seg["end"]) - float(seg["start"]))
                step = dur / len(tokens)
                for idx, tok in enumerate(tokens):
                    s = float(seg["start"]) + idx * step
                    whisper_words.append((tok, s, s + step))

    if not whisper_words:
        return [f"{format_lrc_time(i * 4.0)}{ln}" for i, ln in enumerate(lines)]

    # Flatten user reference words: (normalized, line_idx, original_word)
    ref_words: list[tuple[str, int, str]] = []
    line_word_ranges: dict[int, tuple[int, int]] = {}
    for line_idx, ln in enumerate(lines):
        orig_tokens = [t for t in ln.split() if t.strip()]
        start_idx = len(ref_words)
        for tok in orig_tokens:
            norm = normalize_token(tok)
            if norm:
                ref_words.append((norm, line_idx, tok))
            elif ref_words:
                # Attach punctuation-only token to previous word
                prev_n, prev_l, prev_o = ref_words[-1]
                ref_words[-1] = (prev_n, prev_l, prev_o + tok)
        if len(ref_words) > start_idx:
            line_word_ranges[line_idx] = (start_idx, len(ref_words))

    if not ref_words:
        return words_to_karaoke_lines(segments)

    ref_seq = [x[0] for x in ref_words]
    wh_seq = [x[0] for x in whisper_words]

    word_times: list[float | None] = [None] * len(ref_words)
    prev_end = 0.0
    for r_idx, w_idx in match_words(ref_seq, wh_seq):
        start = whisper_words[w_idx][1]
        word_times[r_idx] = min(start, max(0.0, start - START_LEAD_SEC, prev_end))
        prev_end = max(prev_end, whisper_words[w_idx][2])

    fill_missing_times(
        word_times, [x[1] for x in ref_words], whisper_words[0][1], whisper_words[-1][2], voiced
    )

    # Enforce strictly non-decreasing word timestamps and format ELRC lines
    last_t = 0.0
    for i in range(len(word_times)):
        t = max(last_t, float(word_times[i] or 0.0))
        word_times[i] = t
        last_t = t

    result_lines: list[str] = []
    for line_idx, ln in enumerate(lines):
        rng = line_word_ranges.get(line_idx)
        if not rng:
            result_lines.append(f"{format_lrc_time(last_t)}{ln}")
            continue
        s_i, e_i = rng
        pairs = [(float(word_times[idx] or 0.0), ref_words[idx][2]) for idx in range(s_i, e_i)]
        result_lines.append(format_elrc_line(pairs))

    return result_lines


def main() -> None:
    if len(sys.argv) < 3:
        print(
            "Usage: transcribe_lyrics.py <input_audio> <output_lrc> [language] [model_size] [lyrics_file] [vocals_file]",
            file=sys.stderr,
        )
        sys.exit(1)

    input_audio = Path(sys.argv[1])
    output_lrc = Path(sys.argv[2])
    language = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] != "auto" else None
    model_size = sys.argv[4] if len(sys.argv) > 4 else "small"
    lyrics_file = Path(sys.argv[5]) if len(sys.argv) > 5 and sys.argv[5].strip() else None
    # Separated vocal track before loudness normalising, used to see where singing really is
    vocals_file = Path(sys.argv[6]) if len(sys.argv) > 6 and sys.argv[6].strip() else None

    reference_text = ""
    if lyrics_file and lyrics_file.exists():
        reference_text = lyrics_file.read_text(encoding="utf-8").strip()

    is_multi_line_ref = "\n" in reference_text
    prompt_text = "\n".join(strip_time_tags(ln) for ln in reference_text.splitlines()).strip()
    initial_prompt = (
        prompt_text[:350]
        if prompt_text
        else ("Lời bài hát tiếng Việt." if language == "vi" else None)
    )

    device = "cuda" if torch.cuda.is_available() else "cpu"
    # GTX 16xx cards produce NaN logits in FP16, so run them in FP32
    use_fp16 = device == "cuda" and "GTX 16" not in torch.cuda.get_device_name(0)

    print(f"STATUS:Đang nạp model Whisper ({model_size} • {device.upper()})...", flush=True)
    model = whisper.load_model(model_size, device=device)

    print(
        "STATUS:AI đang nghe & căn chuẩn từng từ theo lời bài hát..."
        if is_multi_line_ref
        else "STATUS:AI đang nghe và nhận diện từng từ...",
        flush=True,
    )
    result = model.transcribe(
        str(input_audio),
        language=language,
        task="transcribe",
        initial_prompt=initial_prompt,
        word_timestamps=True,
        condition_on_previous_text=False,
        no_speech_threshold=0.85,
        logprob_threshold=-1.5,
        compression_ratio_threshold=2.6,
        temperature=(0.0, 0.2, 0.4),
        fp16=use_fp16,
        verbose=False,
    )

    segments = drop_hallucinations(result.get("segments") or [])
    if is_multi_line_ref:
        segments = drop_off_script_segments(segments, reference_text)
        voiced = find_voiced_regions(whisper.load_audio(str(vocals_file))) if vocals_file else None
        lrc_lines = align_reference_lyrics(reference_text, segments, voiced)
    else:
        lrc_lines = words_to_karaoke_lines(segments)

    output_lrc.parent.mkdir(parents=True, exist_ok=True)
    output_lrc.write_text("\n".join(lrc_lines) + "\n", encoding="utf-8")
    print("DONE", flush=True)


if __name__ == "__main__":
    main()
