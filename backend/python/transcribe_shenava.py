import json
import os
import subprocess
import sys
import tempfile
import numpy as np
import soundfile as sf
import sherpa_onnx
from huggingface_hub import snapshot_download

MODEL_REPO = "Reza2kn/Shenava-Rizeh-v1.5-sherpa-onnx"

def find_model_files(model_dir: str):
    encoder = os.path.join(model_dir, "encoder.int8.onnx")
    decoder = os.path.join(model_dir, "decoder.int8.onnx")
    joiner = os.path.join(model_dir, "joiner.int8.onnx")
    tokens = os.path.join(model_dir, "tokens.txt")
    if not all(os.path.exists(p) for p in [encoder, decoder, joiner, tokens]):
        raise RuntimeError(f"Missing model files in {model_dir}")
    return encoder, decoder, joiner, tokens

def load_audio_16k_mono(audio_path: str):
    try:
        data, sr = sf.read(audio_path, dtype="float32")
        if data.ndim > 1:
            data = np.mean(data, axis=1)
        if sr == 16000:
            return data, 16000
    except Exception:
        pass

    tmp_wav = tempfile.NamedTemporaryFile(suffix=".wav", delete=False).name
    try:
        subprocess.run(
            ["ffmpeg", "-y", "-i", audio_path, "-ar", "16000", "-ac", "1", "-f", "wav", tmp_wav],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        data, sr = sf.read(tmp_wav, dtype="float32")
        if data.ndim > 1:
            data = np.mean(data, axis=1)
        return data, sr
    finally:
        if os.path.exists(tmp_wav):
            os.remove(tmp_wav)

def format_time(seconds: float) -> str:
    m = int(seconds // 60)
    s = int(seconds % 60)
    return f"{m:02d}:{s:02d}"

def main():
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Audio file path required"}), file=sys.stderr)
        sys.exit(1)

    audio_path = sys.argv[1]
    model_dir = snapshot_download(repo_id=MODEL_REPO, local_files_only=True)
    encoder, decoder, joiner, tokens = find_model_files(model_dir)

    recognizer = sherpa_onnx.OfflineRecognizer.from_transducer(
        encoder=encoder,
        decoder=decoder,
        joiner=joiner,
        tokens=tokens,
        num_threads=4,
        sample_rate=16000,
        feature_dim=80,
        decoding_method="greedy_search",
    )

    samples, sr = load_audio_16k_mono(audio_path)
    chunk_samples = 30 * sr  # 30-second chunks for timestamps
    segments = []

    for start in range(0, len(samples), chunk_samples):
        chunk = samples[start : start + chunk_samples]
        if len(chunk) < int(0.2 * sr):
            continue
        stream = recognizer.create_stream()
        stream.accept_waveform(sr, chunk)
        recognizer.decode_stream(stream)
        text = (stream.result.text or "").strip()
        if text:
            segments.append({
                "speaker": "گوینده ۱",
                "startTime": format_time(start / sr),
                "text": text,
            })

    print(json.dumps(segments, ensure_ascii=False))

if __name__ == "__main__":
    main()
