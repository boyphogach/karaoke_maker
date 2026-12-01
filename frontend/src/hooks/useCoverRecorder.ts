'use client';

import { useCallback, useRef, useState } from 'react';
import { uploadCoverAudio } from '@/lib/api';

export function useCoverRecorder() {
  const [isRecording, setIsRecording] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [recordedBlobUrl, setRecordedBlobUrl] = useState<string | null>(null);
  const [uploadedFilename, setUploadedFilename] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const startRecording = useCallback(async () => {
    setError(null);
    setUploadedFilename(null);
    if (recordedBlobUrl) {
      URL.revokeObjectURL(recordedBlobUrl);
      setRecordedBlobUrl(null);
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      streamRef.current = stream;
      chunksRef.current = [];

      const recorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : 'audio/webm',
      });
      recorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        setRecordedBlobUrl(url);
        stream.getTracks().forEach((t) => t.stop());

        if (blob.size > 0) {
          setIsUploading(true);
          try {
            const res = await uploadCoverAudio(blob);
            setUploadedFilename(res.filename);
          } catch (err) {
            setError(
              err instanceof Error ? err.message : 'Lỗi tải bản thu âm lên server'
            );
          } finally {
            setIsUploading(false);
          }
        }
      };

      recorder.start(250);
      setIsRecording(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể mở Micro để thu âm hát Cover.'
      );
    }
  }, [recordedBlobUrl]);

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecording(false);
  }, []);

  const clearRecording = useCallback(() => {
    if (recordedBlobUrl) URL.revokeObjectURL(recordedBlobUrl);
    setRecordedBlobUrl(null);
    setUploadedFilename(null);
    setError(null);
  }, [recordedBlobUrl]);

  return {
    isRecording,
    isUploading,
    recordedBlobUrl,
    uploadedFilename,
    error,
    startRecording,
    stopRecording,
    clearRecording,
  };
}
