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


def align_reference_lyrics(reference_text: str, segments: list[dict]) -> list[str]:
    # Strip any existing [mm:ss.xx] or <mm:ss.xx> tags
    raw_lines = []
    for ln in reference_text.splitlines():
        cleaned = re.sub(r"^\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]\s*", "", ln)
        cleaned = re.sub(r"<\d{1,2}:\d{2}(?:\.\d{1,3})?>", "", cleaned).strip()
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

    matcher = difflib.SequenceMatcher(None, ref_seq, wh_seq, autojunk=False)
    word_times: list[float | None] = [None] * len(ref_words)
    for block in matcher.get_matching_blocks():
        for k in range(block.size):
            r_idx = block.a + k
            w_idx = block.b + k
            word_times[r_idx] = whisper_words[w_idx][1]

    # Interpolate unmatched words monotonically across the whole song
    known_word_indices = [i for i, t in enumerate(word_times) if t is not None]
    total_audio_start = whisper_words[0][1]
    total_audio_end = whisper_words[-1][2]

    if not known_word_indices:
        span = max(1.0, total_audio_end - total_audio_start)
        step = span / len(ref_words)
        for i in range(len(ref_words)):
            word_times[i] = total_audio_start + i * step
    else:
        for i in range(len(ref_words)):
            if word_times[i] is not None:
                continue
            prev_k = [k for k in known_word_indices if k < i]
            next_k = [k for k in known_word_indices if k > i]
            if prev_k and next_k:
                p = prev_k[-1]
                n = next_k[0]
                ratio = (i - p) / (n - p)
                word_times[i] = word_times[p] + ratio * (word_times[n] - word_times[p])  # type: ignore[operator]
            elif next_k:
                n = next_k[0]
                word_times[i] = max(0.0, word_times[n] - (n - i) * 0.4)  # type: ignore[operator]
            else:
                p = prev_k[-1]
                word_times[i] = min(total_audio_end, word_times[p] + (i - p) * 0.4)  # type: ignore[operator]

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

    device = "cuda" if torch.cuda.is_available() else "cpu"
    use_fp16 = device == "cuda"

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
