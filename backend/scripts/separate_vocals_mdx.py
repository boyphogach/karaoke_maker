import os
import shutil
import sys
from pathlib import Path

os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

from audio_separator.separator import Separator


def main() -> None:
    if len(sys.argv) < 3:
        print("Usage: separate_vocals_mdx.py <input_wav> <output_dir> [model_name]", file=sys.stderr)
        sys.exit(1)

    input_wav = Path(sys.argv[1])
    output_dir = Path(sys.argv[2])
    model_name = sys.argv[3] if len(sys.argv) > 3 else "UVR-MDX-NET-Inst_HQ_3.onnx"

    output_dir.mkdir(parents=True, exist_ok=True)
    temp_out = output_dir / "mdx_tmp"
    temp_out.mkdir(parents=True, exist_ok=True)

    print(f"STATUS:Đang nạp model UVR/MDX-Net ({model_name})...", flush=True)
    separator = Separator(
        output_dir=str(temp_out),
        output_format="WAV",
        model_file_dir=str(Path.home() / ".cache" / "audio-separator-models"),
    )
    separator.load_model(model_filename=model_name)

    print("STATUS:MDX-Net đang tách giọng ca sĩ khỏi nhạc nền...", flush=True)
    output_files = separator.separate(str(input_wav))

    vocals_dst = output_dir / "vocals.wav"
    beat_dst = output_dir / "no_vocals.wav"

    for f in output_files:
        p = Path(f)
        if not p.is_absolute():
            p = temp_out / p
        if not p.exists():
            continue
        lower = p.name.lower()
        if "instrumental" in lower or "no_vocals" in lower:
            shutil.move(str(p), str(beat_dst))
        elif "vocal" in lower:
            shutil.move(str(p), str(vocals_dst))

    try:
        shutil.rmtree(temp_out, ignore_errors=True)
    except Exception:
        pass

    if not beat_dst.exists():
        print("Không tìm thấy file Instrumental sau khi tách bằng MDX-Net", file=sys.stderr)
        sys.exit(1)

    print("DONE", flush=True)


if __name__ == "__main__":
    main()
