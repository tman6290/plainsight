import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_RECORDING_SECONDS, audioContainerOf } from "@plainsight/shared";

// Voice recording with MediaRecorder. Notes for iPhone (docs/IOS_NOTES.md):
// - start() must run inside a tap handler. Never call it from a timer or on load.
// - Safari records audio/mp4 (AAC); Chrome and Firefox record WebM with Opus.
// - The microphone needs a secure context: HTTPS or localhost.

const CANDIDATE_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
] as const;

/** WebM first, MP4 second. Null when the browser can record neither. */
export function pickRecordingType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  return (
    CANDIDATE_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? null
  );
}

/** A MIME type the API accepts, from what the recorder reports. */
export function normaliseAudioMime(
  reported: string,
  requested: string,
): string | null {
  for (const candidate of [reported, requested]) {
    const compact = candidate.replace(/;\s+/g, ";").trim();
    if (audioContainerOf(compact)) return compact;
    const base = compact.split(";")[0] ?? "";
    if (audioContainerOf(base)) return base;
  }
  return null;
}

export interface Recording {
  blob: Blob;
  /** For the report payload: audio/webm or audio/mp4, with the codec when known. */
  mime: string;
  seconds: number;
  /** Object URL for playback. The hook revokes it on reset. */
  url: string;
}

export type RecorderState =
  | "idle"
  | "requesting" // waiting for the microphone prompt
  | "recording"
  | "recorded"
  | "denied" // the observer or the system refused the microphone
  | "unsupported" // no MediaRecorder, or not a secure context
  | "failed";

export interface Recorder {
  state: RecorderState;
  /** Whole seconds since recording began. */
  elapsed: number;
  /** True when the 2-minute limit stopped the recording. */
  hitLimit: boolean;
  recording: Recording | null;
  /** Call from a tap. */
  start(): Promise<void>;
  stop(): void;
  /** Drops the clip and returns to idle. */
  reset(): void;
}

export function recordingSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function" &&
    pickRecordingType() !== null
  );
}

export function useRecorder(): Recorder {
  const [state, setState] = useState<RecorderState>(() =>
    recordingSupported() ? "idle" : "unsupported",
  );
  const [elapsed, setElapsed] = useState(0);
  const [hitLimit, setHitLimit] = useState(false);
  const [recording, setRecording] = useState<Recording | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const tickRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const urlRef = useRef<string | null>(null);

  const releaseMicrophone = useCallback(() => {
    if (tickRef.current !== null) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
  }, []);

  const revokeUrl = useCallback(() => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  }, []);

  const stop = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }, []);

  const start = useCallback(async () => {
    if (recorderRef.current) return;
    const requested = pickRecordingType();
    if (
      !requested ||
      typeof navigator.mediaDevices?.getUserMedia !== "function"
    ) {
      setState("unsupported");
      return;
    }
    revokeUrl();
    setRecording(null);
    setElapsed(0);
    setHitLimit(false);
    setState("requesting");

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      setState(
        name === "NotAllowedError" || name === "SecurityError"
          ? "denied"
          : "failed",
      );
      return;
    }
    streamRef.current = stream;

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType: requested,
        audioBitsPerSecond: 24_000,
      });
    } catch {
      releaseMicrophone();
      setState("failed");
      return;
    }
    recorderRef.current = recorder;
    const chunks: Blob[] = [];

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onerror = () => {
      releaseMicrophone();
      setState("failed");
    };
    recorder.onstop = () => {
      const seconds = Math.min(
        MAX_RECORDING_SECONDS,
        (performance.now() - startedAtRef.current) / 1000,
      );
      const reported = recorder.mimeType;
      releaseMicrophone();
      const mime = normaliseAudioMime(reported, requested);
      const blob = new Blob(chunks, { type: mime ?? requested });
      if (!mime || blob.size === 0) {
        setState("failed");
        return;
      }
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      setRecording({ blob, mime, seconds, url });
      setElapsed(Math.round(seconds));
      setState("recorded");
    };

    startedAtRef.current = performance.now();
    // One chunk per second, so a crash mid-recording loses little.
    recorder.start(1000);
    setState("recording");
    tickRef.current = window.setInterval(() => {
      const seconds = (performance.now() - startedAtRef.current) / 1000;
      setElapsed(Math.floor(seconds));
      if (seconds >= MAX_RECORDING_SECONDS) {
        setHitLimit(true);
        stop();
      }
    }, 250);
  }, [releaseMicrophone, revokeUrl, stop]);

  const reset = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder) {
      recorder.onstop = null;
      if (recorder.state !== "inactive") recorder.stop();
    }
    releaseMicrophone();
    revokeUrl();
    setRecording(null);
    setElapsed(0);
    setHitLimit(false);
    setState(recordingSupported() ? "idle" : "unsupported");
  }, [releaseMicrophone, revokeUrl]);

  // Leaving the screen frees the microphone and the clip.
  useEffect(
    () => () => {
      const recorder = recorderRef.current;
      if (recorder) {
        recorder.onstop = null;
        if (recorder.state !== "inactive") recorder.stop();
      }
      releaseMicrophone();
      revokeUrl();
    },
    [releaseMicrophone, revokeUrl],
  );

  return { state, elapsed, hitLimit, recording, start, stop, reset };
}

/** "0:38" */
export function formatClock(totalSeconds: number): string {
  const whole = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
