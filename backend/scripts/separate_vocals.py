import os
import sys
from pathlib import Path

os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"

import numpy as np
import soundfile as sf
import torch
from demucs.api import Separator

# Avoid Windows CPU Access Violation (0xC0000005) in PyTorch MultiheadAttention fastpath
if hasattr(torch.backends, "mha"):
    torch.backends.mha.set_fastpath_enabled(False)


def save_wav(tensor: torch.Tensor, out_path: Path, sample_rate: int) -> None:
    arr = tensor.detach().cpu().numpy()
    arr = np.clip(arr, -1.0, 1.0)
    # soundfile expects (samples, channels)
    if arr.ndim == 2:
        arr = arr.T
    sf.write(str(out_path), arr, sample_rate, subtype="PCM_16")


def main() -> None:
    if len(sys.argv) < 3:
        print("Usage: separate_vocals.py <input_wav> <output_dir>", file=sys.stderr)
        sys.exit(1)

    input_wav = Path(sys.argv[1])
    output_dir = Path(sys.argv[2])
    output_dir.mkdir(parents=True, exist_ok=True)

    separator = Separator(model="htdemucs", progress=True)
    _, stems = separator.separate_audio_file(input_wav)

    vocals = stems.pop("vocals")
    no_vocals = torch.zeros_like(vocals)
    for stem_tensor in stems.values():
        no_vocals += stem_tensor

    save_wav(vocals, output_dir / "vocals.wav", separator.samplerate)
    save_wav(no_vocals, output_dir / "no_vocals.wav", separator.samplerate)
    print("DONE", flush=True)


if __name__ == "__main__":
    main()
