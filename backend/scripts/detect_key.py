"""Detect the musical key of an audio file with librosa.

Usage: python detect_key.py <audio_path>
Prints one JSON line on stdout:
  {"keyIndex": 0-11, "mode": "Major"|"Minor", "label": "C Major",
   "confidence": 0-1, "alternatives": [{"label": ..., "score": ...}, ...]}
"""
import json
import sys
import warnings

import librosa
import numpy as np

warnings.filterwarnings("ignore")

NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

# Krumhansl-Kessler and Temperley profiles, averaged for robustness on pop music.
KK_MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
KK_MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])
TP_MAJOR = np.array([5.0, 2.0, 3.5, 2.0, 4.5, 4.0, 2.0, 4.5, 2.0, 3.5, 1.5, 4.0])
TP_MINOR = np.array([5.0, 2.0, 3.5, 4.5, 2.0, 4.0, 2.0, 4.5, 3.5, 2.0, 1.5, 4.0])

SR = 22050
MAX_SECONDS = 240  # analyse up to 4 minutes from the start of the song


def corr_scores(chroma_mean: np.ndarray) -> np.ndarray:
    """Return 24 Pearson correlations: 0-11 major (tonic C..B), 12-23 minor."""
    scores = np.zeros(24)
    for shift in range(12):
        rolled = np.roll(chroma_mean, -shift)
        for idx, (kk, tp) in enumerate(((KK_MAJOR, TP_MAJOR), (KK_MINOR, TP_MINOR))):
            c = (np.corrcoef(rolled, kk)[0, 1] + np.corrcoef(rolled, tp)[0, 1]) / 2
            scores[idx * 12 + shift] = c
    return scores


def label_of(i: int) -> str:
    return f"{NOTE_NAMES[i % 12]} {'Major' if i < 12 else 'Minor'}"


def main() -> None:
    path = sys.argv[1]
    y, sr = librosa.load(path, sr=SR, mono=True, duration=MAX_SECONDS)
    if y.size < sr * 5:
        raise RuntimeError("Audio quá ngắn để dò tone")

    # Keep harmonic content only (drops drums), and correct for off-440Hz tuning.
    y_harm = librosa.effects.harmonic(y, margin=4.0)
    tuning = float(librosa.estimate_tuning(y=y_harm, sr=sr))

    chroma = librosa.feature.chroma_cqt(
        y=y_harm, sr=sr, hop_length=2048, tuning=tuning, n_chroma=12, bins_per_octave=36
    )
    # Weight each frame by its loudness so silent parts do not vote.
    weights = np.sqrt(np.sum(chroma, axis=0))
    weights = weights / (weights.sum() + 1e-9)
    chroma_mean = (chroma * weights).sum(axis=1)

    scores = corr_scores(chroma_mean)
    order = np.argsort(scores)[::-1]
    best, second = int(order[0]), int(order[1])

    # Segment votes: how often the best key also wins on separate parts of the song.
    n_seg = 4
    seg_len = chroma.shape[1] // n_seg
    votes = 0
    if seg_len >= 20:
        for s in range(n_seg):
            seg = chroma[:, s * seg_len : (s + 1) * seg_len]
            seg_scores = corr_scores(seg.mean(axis=1))
            if int(np.argmax(seg_scores)) == best:
                votes += 1
    vote_ratio = votes / n_seg if seg_len >= 20 else 0.5

    margin = float(scores[best] - scores[second])
    confidence = float(np.clip(0.5 * vote_ratio + 0.5 * min(1.0, margin / 0.1), 0.0, 1.0))

    print(
        json.dumps(
            {
                "keyIndex": best % 12,
                "mode": "Major" if best < 12 else "Minor",
                "label": label_of(best),
                "confidence": round(confidence, 2),
                "tuningCents": round(tuning * 100),
                "alternatives": [
                    {"label": label_of(int(i)), "score": round(float(scores[i]), 3)}
                    for i in order[1:4]
                ],
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # noqa: BLE001
        print(f"ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
