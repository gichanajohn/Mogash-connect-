import { Mic, Square, Trash2, Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface SecretVoiceRecorderProps {
  onAttach: (file: File) => void;
  onCancel?: () => void;
  compact?: boolean;
}

export function SecretVoiceRecorder({
  onAttach,
  onCancel,
  compact = false,
}: SecretVoiceRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const cleanupStream = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cleanupStream();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const startRecording = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Voice recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const url = URL.createObjectURL(blob);
        setRecordedBlob(blob);
        setPreviewUrl(url);
        cleanupStream();
      };

      recorder.start();
      setRecording(true);
      setElapsedSec(0);
      timerRef.current = window.setInterval(() => {
        setElapsedSec((s) => s + 1);
      }, 1000);
    } catch {
      setErrorMsg('Microphone access denied. Allow mic permission to record a voice drop.');
      cleanupStream();
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const discard = () => {
    stopRecording();
    cleanupStream();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setRecordedBlob(null);
    setElapsedSec(0);
    setErrorMsg(null);
  };

  const confirmAttach = () => {
    if (!recordedBlob) return;
    const ext = recordedBlob.type.includes('mp4')
      ? 'm4a'
      : recordedBlob.type.includes('ogg')
        ? 'ogg'
        : 'webm';
    const file = new File([recordedBlob], `voice-drop-${Date.now()}.${ext}`, {
      type: recordedBlob.type || 'audio/webm',
    });
    onAttach(file);
    discard();
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div
      className={`rounded-2xl border border-amber-400/25 bg-amber-500/8 ${
        compact ? 'p-2.5' : 'p-3.5'
      } space-y-2.5`}
    >
      {errorMsg && (
        <p className="text-xs font-medium text-rose-500 dark:text-rose-300">{errorMsg}</p>
      )}

      {!recording && !previewUrl && (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-[#3A3A4E] dark:text-[#D4D4E4]">
            <Mic size={15} className="text-amber-500 dark:text-amber-300 shrink-0" />
            <span>Record a voice note (keeps your anonymous alias)</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void startRecording()}
              className="min-h-[36px] rounded-xl bg-amber-500 px-3.5 text-xs font-bold text-[#0D0D14] hover:bg-amber-400 cursor-pointer"
            >
              Start
            </button>
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[36px] rounded-xl px-2.5 text-xs font-semibold text-[#6C6C84] dark:text-[#9898B0] hover:text-white cursor-pointer"
              >
                Close
              </button>
            )}
          </div>
        </div>
      )}

      {recording && (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-rose-500 dark:text-rose-300">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse" />
            <span>Recording</span>
            <span className="tabular-nums text-[#0D0D14] dark:text-white">
              {formatTimer(elapsedSec)}
            </span>
          </div>
          <button
            type="button"
            onClick={stopRecording}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 text-xs font-bold text-white hover:bg-rose-600 cursor-pointer"
          >
            <Square size={12} className="fill-current" />
            <span>Stop</span>
          </button>
        </div>
      )}

      {previewUrl && (
        <div className="space-y-2">
          <audio src={previewUrl} controls className="w-full h-9" />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={discard}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-black/10 dark:border-white/12 px-3 text-xs font-semibold text-[#5A5A70] dark:text-[#B4B4C7] hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
            >
              <Trash2 size={13} />
              <span>Discard</span>
            </button>
            <button
              type="button"
              onClick={confirmAttach}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-amber-500 px-3.5 text-xs font-bold text-[#0D0D14] hover:bg-amber-400 cursor-pointer"
            >
              <Check size={14} />
              <span>Attach Voice</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
