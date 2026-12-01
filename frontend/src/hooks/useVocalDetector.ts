'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { PitchDetector } from 'pitchy';
import { classifyVocalRange, freqToMidi, midiToNoteName } from '@/lib/music';

export interface VocalAnalysisResult {
  minNote: string;
  maxNote: string;
  centerNote: string;
  centerFreq: number;
  rangeLabel: string;
  sampleCount: number;
}

export function useVocalDetector() {
  const [isListening, setIsListening] = useState(false);
  const [currentNote, setCurrentNote] = useState<string>('--');
  const [currentFreq, setCurrentFreq] = useState<number>(0);
  const [clarity, setClarity] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VocalAnalysisResult | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const midisRef = useRef<number[]>([]);
  const freqsRef = useRef<number[]>([]);

  const stopListening = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close();
      ctxRef.current = null;
    }
    setIsListening(false);

    const midis = [...midisRef.current].sort((a, b) => a - b);
    const freqs = [...freqsRef.current].sort((a, b) => a - b);

    if (midis.length >= 8) {
      // Trim 10% outliers from bottom and top
      const lowIdx = Math.floor(midis.length * 0.1);
      const highIdx = Math.min(midis.length - 1, Math.floor(midis.length * 0.9));
      const midIdx = Math.floor(midis.length * 0.5);

      const minMidi = midis[lowIdx];
      const maxMidi = midis[highIdx];
      const centerMidi = midis[midIdx];
      const centerFreq = freqs[midIdx];

      setResult({
        minNote: midiToNoteName(minMidi),
        maxNote: midiToNoteName(maxMidi),
        centerNote: midiToNoteName(centerMidi),
        centerFreq: Math.round(centerFreq * 10) / 10,
        rangeLabel: classifyVocalRange(centerMidi),
        sampleCount: midis.length,
      });
    }
  }, []);

  const startListening = useCallback(async () => {
    setError(null);
    setResult(null);
    midisRef.current = [];
    freqsRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;

      const audioCtx = new AudioContext();
      ctxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);

      const detector = PitchDetector.forFloat32Array(analyser.fftSize);
      const input = new Float32Array(detector.inputLength);

      setIsListening(true);

      const tick = () => {
        analyser.getFloatTimeDomainData(input);
        const [pitch, pitchClarity] = detector.findPitch(input, audioCtx.sampleRate);

        if (pitchClarity > 0.86 && pitch >= 70 && pitch <= 1050) {
          const midi = freqToMidi(pitch);
          setCurrentFreq(Math.round(pitch));
          setCurrentNote(midiToNoteName(midi));
          setClarity(Math.round(pitchClarity * 100));
          midisRef.current.push(midi);
          freqsRef.current.push(pitch);
        } else {
          setClarity(Math.round(pitchClarity * 100));
        }

        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể truy cập Micro. Vui lòng cấp quyền Micro cho trình duyệt.'
      );
      setIsListening(false);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (ctxRef.current) void ctxRef.current.close();
    };
  }, []);

  return {
    isListening,
    currentNote,
    currentFreq,
    clarity,
    result,
    error,
    startListening,
    stopListening,
    setResult,
  };
}
