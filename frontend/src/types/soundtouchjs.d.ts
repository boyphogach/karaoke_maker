declare module 'soundtouchjs' {
  export class PitchShifter {
    constructor(
      audioCtx: AudioContext,
      audioBuffer: AudioBuffer,
      bufferSize?: number
    );
    tempo: number;
    pitch: number;
    pitchSemitones: number;
    percentagePlayed: number;
    timePlayed: number;
    duration: number;
    formattedDuration: string;
    formattedTimePlayed: string;
    connect(node: AudioNode): void;
    disconnect(): void;
    off(): void;
    on(
      eventName: 'play',
      callback: (detail: {
        timePlayed: number;
        formattedTimePlayed: string;
        percentagePlayed: number;
      }) => void
    ): void;
  }
}
