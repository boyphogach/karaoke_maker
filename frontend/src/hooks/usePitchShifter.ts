'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { PitchShifter } from 'soundtouchjs';
import { DetectedKey, detectMusicalKeyFromBuffer } from '@/lib/music';

interface UsePitchShifterOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  audioSourceUrl: string | null;
  semitones: number;
  tempo: number;
  volume: number;
  enabled: boolean; // true when semitones != 0 || tempo != 1 || useVocalRemoved
}

export function usePitchShifter({
  videoRef,
  audioSourceUrl,
  semitones,
  tempo,
  volume,
  enabled,
}: UsePitchShifterOptions) {
  const [isDecoding, setIsDecoding] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [detectedKey, setDetectedKey] = useState<DetectedKey | null>(null);
  const [decodeError, setDecodeError] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const shifterRef = useRef<PitchShifter | null>(null);
  const bufferRef = useRef<AudioBuffer | null>(null);
  const isConnectedRef = useRef(false);

  // Decode audio buffer when source URL changes
  useEffect(() => {
    if (!audioSourceUrl) {
      setIsReady(false);
      setDetectedKey(null);
      bufferRef.current = null;
      return;
    }

    let cancelled = false;
    setIsDecoding(true);
    setIsReady(false);
    setDecodeError(null);

    const loadAndDecode = async () => {
      try {
        const res = await fetch(audioSourceUrl);
        if (!res.ok) throw new Error('Không thể tải luồng âm thanh');
        const arrayBuf = await res.arrayBuffer();
        if (cancelled) return;

        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioContext();
          gainNodeRef.current = audioCtxRef.current.createGain();
          gainNodeRef.current.connect(audioCtxRef.current.destination);
        }

        const audioBuffer = await audioCtxRef.current.decodeAudioData(arrayBuf);
        if (cancelled) return;

        bufferRef.current = audioBuffer;

        // Detect song musical key
        try {
          const key = detectMusicalKeyFromBuffer(audioBuffer);
          if (!cancelled) setDetectedKey(key);
        } catch {
          // Non-fatal if key detection fails
        }

        if (shifterRef.current) {
          shifterRef.current.disconnect();
          shifterRef.current.off();
        }

        const shifter = new PitchShifter(audioCtxRef.current, audioBuffer, 16384);
        shifter.pitchSemitones = semitones;
        shifter.tempo = tempo;
        shifterRef.current = shifter;
        isConnectedRef.current = false;

        setIsReady(true);
      } catch (err) {
        if (!cancelled) {
          setDecodeError(
            err instanceof Error ? err.message : 'Lỗi giải mã âm thanh'
          );
        }
      } finally {
        if (!cancelled) setIsDecoding(false);
      }
    };

    void loadAndDecode();

    return () => {
      cancelled = true;
      if (shifterRef.current && isConnectedRef.current) {
        shifterRef.current.disconnect();
        isConnectedRef.current = false;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioSourceUrl]);

  // Update semitones & tempo live
  useEffect(() => {
    if (shifterRef.current) {
      shifterRef.current.pitchSemitones = semitones;
      shifterRef.current.tempo = tempo;
    }
    if (videoRef.current) {
      videoRef.current.playbackRate = tempo;
    }
  }, [semitones, tempo, videoRef]);

  // Update volume live
  useEffect(() => {
    if (gainNodeRef.current) {
      gainNodeRef.current.gain.value = volume;
    }
    if (videoRef.current) {
      videoRef.current.volume = volume;
    }
  }, [volume, videoRef]);

  const syncPosition = useCallback(() => {
    const video = videoRef.current;
    const shifter = shifterRef.current;
    if (!video || !shifter || !video.duration) return;
    const ratio = Math.min(0.999, Math.max(0, video.currentTime / video.duration));
    shifter.percentagePlayed = ratio;
  }, [videoRef]);

  const connectShifter = useCallback(async () => {
    const shifter = shifterRef.current;
    const ctx = audioCtxRef.current;
    const gain = gainNodeRef.current;
    if (!shifter || !ctx || !gain) return;

    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    syncPosition();
    if (!isConnectedRef.current) {
      shifter.connect(gain);
      isConnectedRef.current = true;
    }
  }, [syncPosition]);

  const disconnectShifter = useCallback(() => {
    const shifter = shifterRef.current;
    if (shifter && isConnectedRef.current) {
      shifter.disconnect();
      isConnectedRef.current = false;
    }
  }, []);

  // Wire video events to PitchShifter
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // Mute native video audio when PitchShifter is active & ready
    video.muted = enabled && isReady;

    const handlePlay = () => {
      if (enabled && isReady) {
        void connectShifter();
      }
    };
    const handlePause = () => {
      disconnectShifter();
    };
    const handleSeeked = () => {
      if (enabled && isReady) {
        syncPosition();
      }
    };
    const handleEnded = () => {
      disconnectShifter();
    };

    if (!video.paused && enabled && isReady) {
      void connectShifter();
    } else if (!enabled) {
      disconnectShifter();
    }

    video.addEventListener('play', handlePlay);
    video.addEventListener('pause', handlePause);
    video.addEventListener('seeked', handleSeeked);
    video.addEventListener('ended', handleEnded);

    return () => {
      video.removeEventListener('play', handlePlay);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('seeked', handleSeeked);
      video.removeEventListener('ended', handleEnded);
    };
  }, [videoRef, enabled, isReady, connectShifter, disconnectShifter, syncPosition]);

  return {
    isDecoding,
    isReady,
    detectedKey,
    decodeError,
  };
}
