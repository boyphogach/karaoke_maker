import difflib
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


def format_lrc_time(seconds: float) -> str:
    s = max(0.0, float(seconds))
    mins = int(s // 60)
    secs = s % 60
    return f"[{mins:02d}:{secs:05.2f}]"


def normalize_token(token: str) -> str:
    # Lowercase, strip punctuation, and normalize Vietnamese accents for robust fuzzy matching
    t = token.lower().strip()
    t = re.sub(r"[^\w\s]", "", t)
    t = unicodedata.normalize("NFD", t)
    t = "".join(ch for ch in t if unicodedata.category(ch) != "Mn")
    return t.replace("đ", "d")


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
                    line_start = float(chunk[0]["start"])
                    line_text = " ".join((x.get("word") or "").strip() for x in chunk)
                    lrc_lines.append(f"{format_lrc_time(line_start)}{line_text}")
                    chunk = []

            chunk.append(w)

        if chunk:
            line_start = float(chunk[0]["start"])
            line_text = " ".join((x.get("word") or "").strip() for x in chunk)
            lrc_lines.append(f"{format_lrc_time(line_start)}{line_text}")

    return lrc_lines


def align_reference_lyrics(reference_text: str, segments: list[dict]) -> list[str]:
    # Strip any accidental [mm:ss.xx] tags if user pasted an existing LRC
    raw_lines = [
        re.sub(r"^\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]\s*", "", ln).strip()
        for ln in reference_text.splitlines()
    ]
    lines = [ln for ln in raw_lines if ln]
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

    # Flatten user reference words with line index
    ref_words: list[tuple[str, int]] = []
    line_first_word_idx: dict[int, int] = {}
    for line_idx, ln in enumerate(lines):
        toks = [normalize_token(t) for t in ln.split()]
        toks = [t for t in toks if t]
        if not toks:
            continue
        line_first_word_idx[line_idx] = len(ref_words)
        for tok in toks:
            ref_words.append((tok, line_idx))

    if not ref_words:
        return words_to_karaoke_lines(segments)

    ref_seq = [x[0] for x in ref_words]
    wh_seq = [x[0] for x in whisper_words]

    matcher = difflib.SequenceMatcher(None, ref_seq, wh_seq, autojunk=False)
    word_times: dict[int, float] = {}
    for block in matcher.get_matching_blocks():
        for k in range(block.size):
            r_idx = block.a + k
            w_idx = block.b + k
            word_times[r_idx] = whisper_words[w_idx][1]

    # Determine start time for each line from matched words or interpolation
    line_times: list[float | None] = [None] * len(lines)
    for line_idx in range(len(lines)):
        start_w = line_first_word_idx.get(line_idx)
        if start_w is None:
            continue
        # Find earliest matched word in this line
        end_w = line_first_word_idx.get(line_idx + 1, len(ref_words))
        matched_in_line = [
            (w_i, word_times[w_i])
            for w_i in range(start_w, end_w)
            if w_i in word_times
        ]
        if matched_in_line:
            first_w_i, first_t = matched_in_line[0]
            # Back-estimate slightly if first matched word isn't the 1st word of line
            offset = (first_w_i - start_w) * 0.35
            line_times[line_idx] = max(0.0, first_t - offset)

    # Interpolate any unmatched lines monotonically
    total_audio_end = whisper_words[-1][2]
    total_audio_start = whisper_words[0][1]

    known_indices = [i for i, t in enumerate(line_times) if t is not None]
    if not known_indices:
        span = max(1.0, total_audio_end - total_audio_start)
        step = span / len(lines)
        return [
            f"{format_lrc_time(total_audio_start + i * step)}{ln}"
            for i, ln in enumerate(lines)
        ]

    for i in range(len(lines)):
        if line_times[i] is not None:
            continue
        prev_known = [k for k in known_indices if k < i]
        next_known = [k for k in known_indices if k > i]
        if prev_known and next_known:
            p = prev_known[-1]
            n = next_known[0]
            ratio = (i - p) / (n - p)
            line_times[i] = line_times[p] + ratio * (line_times[n] - line_times[p])  # type: ignore[operator]
        elif next_known:
            n = next_known[0]
            line_times[i] = max(0.0, line_times[n] - (n - i) * 3.0)  # type: ignore[operator]
        else:
            p = prev_known[-1]
            line_times[i] = min(total_audio_end, line_times[p] + (i - p) * 3.0)  # type: ignore[operator]

    # Ensure strictly non-decreasing timestamps
    last_t = 0.0
    result_lines: list[str] = []
    for i, ln in enumerate(lines):
        t = max(last_t, float(line_times[i] or 0.0))
        last_t = t
        result_lines.append(f"{format_lrc_time(t)}{ln}")

    return result_lines


def main() -> None:
    if len(sys.argv) < 3:
        print(
            "Usage: transcribe_lyrics.py <input_audio> <output_lrc> [language] [model_size] [lyrics_file]",
            file=sys.stderr,
        )
        sys.exit(1)

    input_audio = Path(sys.argv[1])
    output_lrc = Path(sys.argv[2])
    language = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] != "auto" else None
    model_size = sys.argv[4] if len(sys.argv) > 4 else "small"
    lyrics_file = Path(sys.argv[5]) if len(sys.argv) > 5 and sys.argv[5].strip() else None

    reference_text = ""
    if lyrics_file and lyrics_file.exists():
        reference_text = lyrics_file.read_text(encoding="utf-8").strip()

    is_multi_line_ref = "\n" in reference_text
    initial_prompt = (
        reference_text[:350]
        if reference_text
        else ("Lời bài hát tiếng Việt." if language == "vi" else None)
    )

    print(f"STATUS:Đang nạp model Whisper ({model_size})...", flush=True)
    model = whisper.load_model(model_size, device="cpu")

    print(
        "STATUS:AI đang nghe & căn chuẩn từng giây theo lời bài hát..."
        if is_multi_line_ref
        else "STATUS:AI đang nghe và nhận diện lời bài hát...",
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
        fp16=False,
        verbose=False,
    )

    segments = result.get("segments") or []
    if is_multi_line_ref:
        lrc_lines = align_reference_lyrics(reference_text, segments)
    else:
        lrc_lines = words_to_karaoke_lines(segments)

    output_lrc.parent.mkdir(parents=True, exist_ok=True)
    output_lrc.write_text("\n".join(lrc_lines) + "\n", encoding="utf-8")
    print("DONE", flush=True)


if __name__ == "__main__":
    main()
