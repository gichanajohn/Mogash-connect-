import {
  Check,
  Download,
  FlipHorizontal2,
  Image as ImageIcon,
  Loader2,
  Mic,
  Music,
  RotateCw,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import {
  STUDIO_ASPECT_RATIOS,
  STUDIO_BG_STYLES,
  STUDIO_CLIP_MOTIONS,
  STUDIO_COLOR_PALETTE,
  STUDIO_EFFECTS,
  STUDIO_STICKER_SET,
  STUDIO_TEMPLATES,
  STUDIO_TEXT_MOTIONS,
  STUDIO_TEXT_STYLES,
  formatStudioTime,
  type StudioAspectRatio,
  type StudioBgStyle,
  type StudioClip,
  type StudioClipMotion,
  type StudioDraft,
  type StudioEffect,
  type StudioMusicTrack,
  type StudioSfxMarker,
  type StudioTemplate,
  type StudioTextLayer,
  type StudioTextMotion,
  type StudioTextStyle,
  type StudioVoiceover,
} from '../../lib/studio';
import { STUDIO_SFX_PRESETS, playStudioSfx, type StudioSfxId } from '../../lib/studioSfx';

function SheetShell({
  title,
  onClose,
  dismissible = true,
  children,
}: {
  title: string;
  onClose: () => void;
  dismissible?: boolean;
  children: React.ReactNode;
}) {
  useEscapeKey(dismissible, onClose);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={() => {
        if (dismissible) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[82dvh] w-full max-w-[520px] flex-col rounded-t-3xl border-t border-white/10 bg-[#13131A] text-white shadow-2xl pb-safe"
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-white/20" />
        <div className="flex items-center justify-between border-b border-white/8 px-5 py-3">
          <h2 className="font-display text-sm font-bold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="flex h-10 w-10 -mr-2 items-center justify-center rounded-full text-white/65 hover:bg-white/10 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                               Templates Sheet                              */
/* -------------------------------------------------------------------------- */

export function TemplatesSheet({
  activeTemplateId,
  onApply,
  onClose,
}: {
  activeTemplateId?: string | null;
  onApply: (tpl: StudioTemplate) => void;
  onClose: () => void;
}) {
  return (
    <SheetShell title="Templates" onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        {STUDIO_TEMPLATES.map((tpl) => {
          const isActive = activeTemplateId === tpl.id;
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                onApply(tpl);
                onClose();
              }}
              className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition-transform active:scale-[0.98] cursor-pointer ${
                isActive ? 'border-[#EC4899]' : 'border-white/10 hover:border-white/25'
              }`}
            >
              <div
                className={`relative flex aspect-[4/3] w-full flex-col justify-between bg-gradient-to-br p-3 ${tpl.accentGradient}`}
              >
                <span className="text-[10.5px] font-medium text-white/80">
                  {tpl.category} · {tpl.suggestedClipDurations.length} clips
                </span>
                <p className="font-display text-sm font-bold text-white leading-tight">
                  {tpl.name}
                </p>
              </div>
              <div className="bg-[#0B0B10] px-3 py-2.5">
                <p className="text-[11px] leading-snug text-white/60">
                  {tpl.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </SheetShell>
  );
}

/* -------------------------------------------------------------------------- */
/*                                 Text Sheet                                 */
/* -------------------------------------------------------------------------- */

export function TextEditorSheet({
  layer,
  totalDurationSec,
  onSave,
  onDelete,
  onClose,
}: {
  layer: StudioTextLayer;
  totalDurationSec: number;
  onSave: (updated: StudioTextLayer) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(layer.text);
  const [style, setStyle] = useState<StudioTextStyle>(layer.style);
  const [motion, setMotion] = useState<StudioTextMotion>(layer.motion);
  const [color, setColor] = useState(layer.color);
  const [fontSize, setFontSize] = useState(layer.fontSize);
  const [startSec, setStartSec] = useState(layer.startSec);
  const [endSec, setEndSec] = useState(layer.endSec);

  const maxDur = Math.max(2, totalDurationSec || 10);

  return (
    <SheetShell title="Text & Style" onClose={onClose}>
      <div className="space-y-4">
        <textarea
          rows={2}
          maxLength={120}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type your headline or hook..."
          className="w-full rounded-xl border border-white/12 bg-[#09090D] px-3.5 py-2.5 text-sm font-semibold text-white focus:border-[#EC4899] focus:outline-none resize-none"
        />

        {/* Style Presets */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-white/55">Style</p>
          <div className="flex flex-wrap gap-1.5">
            {STUDIO_TEXT_STYLES.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStyle(opt.id)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold cursor-pointer ${
                  style === opt.id
                    ? 'bg-[#EC4899] text-white'
                    : 'bg-white/6 text-white/70 hover:bg-white/12'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Motion Presets */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-white/55">Animation</p>
          <div className="flex flex-wrap gap-1.5">
            {STUDIO_TEXT_MOTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMotion(opt.id)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold cursor-pointer ${
                  motion === opt.id
                    ? 'bg-white text-[#0B0B10]'
                    : 'bg-white/6 text-white/70 hover:bg-white/12'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Color & Size */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-semibold text-white/55">
            <span>Color & Size</span>
            <span className="tabular-nums">{fontSize}px</span>
          </div>
          <div className="flex items-center gap-2">
            {STUDIO_COLOR_PALETTE.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setColor(hex)}
                aria-label={`Color ${hex}`}
                style={{ backgroundColor: hex }}
                className={`h-7 w-7 rounded-full border-2 cursor-pointer ${
                  color === hex ? 'border-[#EC4899] scale-110' : 'border-white/25'
                }`}
              />
            ))}
          </div>
          <input
            type="range"
            min={14}
            max={40}
            value={fontSize}
            onChange={(e) => setFontSize(Number(e.target.value))}
            className="w-full accent-[#EC4899]"
          />
        </div>

        {/* Timing */}
        <div className="grid grid-cols-2 gap-3 text-[11px] text-white/65">
          <label className="space-y-1">
            <span className="flex justify-between tabular-nums">
              <span>Appear</span>
              <span>{formatStudioTime(startSec)}</span>
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(0.5, maxDur - 0.5)}
              step={0.1}
              value={startSec}
              onChange={(e) => {
                const v = Number(e.target.value);
                setStartSec(Math.min(v, endSec - 0.4));
              }}
              className="w-full accent-[#F59E0B]"
            />
          </label>
          <label className="space-y-1">
            <span className="flex justify-between tabular-nums">
              <span>Hide</span>
              <span>{formatStudioTime(endSec)}</span>
            </span>
            <input
              type="range"
              min={0.5}
              max={maxDur}
              step={0.1}
              value={endSec}
              onChange={(e) => {
                const v = Number(e.target.value);
                setEndSec(Math.max(v, startSec + 0.4));
              }}
              className="w-full accent-[#F59E0B]"
            />
          </label>
        </div>

        <div className="flex gap-2.5 pt-1">
          {onDelete && (
            <button
              type="button"
              onClick={() => {
                onDelete();
                onClose();
              }}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 text-xs font-bold text-rose-300 cursor-pointer"
            >
              <Trash2 size={14} />
              <span>Delete</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!text.trim()) return;
              onSave({
                ...layer,
                text: text.trim(),
                style,
                motion,
                color,
                fontSize,
                startSec,
                endSec,
              });
              onClose();
            }}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#EC4899] px-4 text-xs font-bold text-white cursor-pointer"
          >
            <Check size={15} />
            <span>Apply Text</span>
          </button>
        </div>
      </div>
    </SheetShell>
  );
}

/* -------------------------------------------------------------------------- */
/*                               Stickers Sheet                               */
/* -------------------------------------------------------------------------- */

export function StickersSheet({
  onPick,
  onClose,
}: {
  onPick: (emoji: string) => void;
  onClose: () => void;
}) {
  return (
    <SheetShell title="Stickers" onClose={onClose}>
      <div className="grid grid-cols-6 gap-2">
        {STUDIO_STICKER_SET.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => {
              onPick(emoji);
              onClose();
            }}
            className="flex h-12 items-center justify-center rounded-xl bg-white/[0.05] text-2xl hover:bg-white/12 transition-transform active:scale-90 cursor-pointer"
          >
            {emoji}
          </button>
        ))}
      </div>
    </SheetShell>
  );
}

/* -------------------------------------------------------------------------- */
/*                             Auto-Captions Sheet                            */
/* -------------------------------------------------------------------------- */

interface SpeechRecLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function AutoCaptionsSheet({
  totalDurationSec,
  onGenerate,
  onClose,
}: {
  totalDurationSec: number;
  onGenerate: (script: string) => void;
  onClose: () => void;
}) {
  const [script, setScript] = useState('');
  const [listening, setListening] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const recRef = useRef<SpeechRecLike | null>(null);

  useEffect(() => {
    return () => {
      try {
        recRef.current?.stop();
      } catch {}
    };
  }, []);

  const toggleDictation = () => {
    if (listening) {
      try {
        recRef.current?.stop();
      } catch {}
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      setUnsupported(true);
      return;
    }

    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';
    rec.onresult = (ev) => {
      let full = '';
      for (let i = 0; i < ev.results.length; i++) {
        full += ev.results[i][0].transcript + ' ';
      }
      setScript(full.trim());
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);

    recRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  };

  return (
    <SheetShell title="Auto-Captions" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-xs leading-relaxed text-white/60">
          Speak into your mic or paste your script below. We split it into timed karaoke captions across your {Math.max(1, Math.round(totalDurationSec))}s timeline.
        </p>

        <button
          type="button"
          onClick={toggleDictation}
          className={`flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border text-xs font-bold cursor-pointer ${
            listening
              ? 'border-rose-500 bg-rose-500/20 text-rose-200'
              : 'border-white/12 bg-white/6 text-white hover:bg-white/10'
          }`}
        >
          {listening ? <Square size={14} className="fill-current" /> : <Mic size={15} className="text-[#EC4899]" />}
          <span>{listening ? 'Stop Listening' : 'Dictate Live Captions'}</span>
        </button>

        {unsupported && (
          <p className="text-[11px] text-amber-300">
            Live voice dictation is unavailable in this browser — type or paste your words below to auto-time them.
          </p>
        )}

        <textarea
          rows={4}
          value={script}
          onChange={(e) => setScript(e.target.value)}
          placeholder="Example: Good morning Nairobi we are heading to Westlands for the biggest weekend linkup..."
          className="w-full rounded-xl border border-white/12 bg-[#09090D] px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-[#EC4899] focus:outline-none resize-none"
        />

        <button
          type="button"
          disabled={!script.trim()}
          onClick={() => {
            onGenerate(script.trim());
            onClose();
          }}
          className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#EC4899] text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
        >
          Generate Timed Captions
        </button>
      </div>
    </SheetShell>
  );
}

/* -------------------------------------------------------------------------- */
/*                         Audio Mix & Voiceover Sheet                        */
/* -------------------------------------------------------------------------- */

export function AudioMixSheet({
  music,
  voiceover,
  originalVolume,
  onChangeOriginalVolume,
  onChangeMusicVolume,
  onChangeVoiceoverVolume,
  onOpenMusicPicker,
  onRemoveMusic,
  onVoiceoverRecorded,
  onRemoveVoiceover,
  onClose,
}: {
  music: StudioMusicTrack | null;
  voiceover: StudioVoiceover | null;
  originalVolume: number;
  onChangeOriginalVolume: (v: number) => void;
  onChangeMusicVolume: (v: number) => void;
  onChangeVoiceoverVolume: (v: number) => void;
  onOpenMusicPicker: () => void;
  onRemoveMusic: () => void;
  onVoiceoverRecorded: (vo: StudioVoiceover) => void;
  onRemoveVoiceover: () => void;
  onClose: () => void;
}) {
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [micErr, setMicErr] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const startMsRef = useRef(0);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {}
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const startRecording = async () => {
    setMicErr(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const chunks: Blob[] = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = () => {
        const dur = Math.max(0.5, (Date.now() - startMsRef.current) / 1000);
        stream.getTracks().forEach((t) => t.stop());
        if (chunks.length > 0) {
          const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
          onVoiceoverRecorded({
            url: URL.createObjectURL(blob),
            blob,
            durationSec: Number(dur.toFixed(1)),
            volume: 1,
          });
        }
      };
      recorderRef.current = rec;
      startMsRef.current = Date.now();
      setRecordSec(0);
      setRecording(true);
      rec.start();
      timerRef.current = window.setInterval(() => {
        setRecordSec((Date.now() - startMsRef.current) / 1000);
      }, 150);
    } catch {
      setMicErr('Microphone permission denied. Allow mic access to record a voiceover.');
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRecording(false);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  return (
    <SheetShell title="Audio & Voiceover" onClose={onClose} dismissible={!recording}>
      <div className="space-y-5">
        {/* Music */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold">
              <Music size={14} className="text-[#A78BFA]" />
              Background Sound
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMusicPicker();
              }}
              className="text-xs font-bold text-[#EC4899] cursor-pointer"
            >
              {music ? 'Change' : 'Add Song'}
            </button>
          </div>
          {music ? (
            <div className="space-y-2 rounded-xl border border-white/10 bg-[#0A0A0F] p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-xs font-semibold">
                  {music.title} · <span className="text-white/55">{music.artist}</span>
                </p>
                <button
                  type="button"
                  onClick={onRemoveMusic}
                  className="text-white/50 hover:text-rose-400 cursor-pointer"
                  aria-label="Remove song"
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <label className="flex items-center gap-2 text-[11px] text-white/60">
                <span>Volume</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={music.volume}
                  onChange={(e) => onChangeMusicVolume(Number(e.target.value))}
                  className="flex-1 accent-[#7C3AED]"
                />
                <span className="w-8 text-right tabular-nums">
                  {Math.round(music.volume * 100)}%
                </span>
              </label>
            </div>
          ) : (
            <p className="text-xs text-white/45">
              Search any Kenyan, African, or global track to sync with your clips.
            </p>
          )}
        </div>

        {/* Original Clip Volume */}
        <label className="flex items-center gap-2.5 text-xs font-semibold">
          <Volume2 size={14} className="text-white/60 shrink-0" />
          <span className="w-24 shrink-0">Original Audio</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={originalVolume}
            onChange={(e) => onChangeOriginalVolume(Number(e.target.value))}
            className="flex-1 accent-[#EC4899]"
          />
          <span className="w-9 text-right text-[11px] tabular-nums text-white/65">
            {Math.round(originalVolume * 100)}%
          </span>
        </label>

        {/* Voiceover */}
        <div className="space-y-2 border-t border-white/8 pt-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold">
              <Mic size={14} className="text-emerald-400" />
              Voiceover
            </span>
            {voiceover && !recording && (
              <button
                type="button"
                onClick={onRemoveVoiceover}
                className="text-xs font-semibold text-rose-400 cursor-pointer"
              >
                Remove
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={recording ? stopRecording : () => void startRecording()}
            className={`flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border text-xs font-bold cursor-pointer ${
              recording
                ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
            }`}
          >
            {recording ? (
              <>
                <Square size={13} className="fill-current" />
                <span className="tabular-nums">Stop Recording ({recordSec.toFixed(1)}s)</span>
              </>
            ) : (
              <>
                <Mic size={15} />
                <span>{voiceover ? 'Re-record Voiceover' : 'Record Voiceover'}</span>
              </>
            )}
          </button>

          {micErr && <p className="text-[11px] text-rose-300">{micErr}</p>}

          {voiceover && (
            <label className="flex items-center gap-2 text-[11px] text-white/60">
              <span>Voice Level</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={voiceover.volume}
                onChange={(e) => onChangeVoiceoverVolume(Number(e.target.value))}
                className="flex-1 accent-emerald-400"
              />
              <span className="w-8 text-right tabular-nums">
                {Math.round(voiceover.volume * 100)}%
              </span>
            </label>
          )}
        </div>
      </div>
    </SheetShell>
  );
}

/* -------------------------------------------------------------------------- */
/*                                Drafts Sheet                                */
/* -------------------------------------------------------------------------- */

export function DraftsSheet({
  drafts,
  onSaveCurrent,
  onLoadDraft,
  onDeleteDraft,
  onClose,
}: {
  drafts: StudioDraft[];
  onSaveCurrent: () => void;
  onLoadDraft: (draft: StudioDraft) => void;
  onDeleteDraft: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <SheetShell title="Saved Drafts" onClose={onClose}>
      <div className="space-y-3">
        <button
          type="button"
          onClick={onSaveCurrent}
          className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-white text-xs font-bold text-[#0B0B10] cursor-pointer"
        >
          Save Current Edit as Draft
        </button>

        {drafts.length === 0 ? (
          <p className="py-8 text-center text-xs text-white/50">
            No saved drafts yet. Your text, templates, filter, and music settings save here.
          </p>
        ) : (
          <div className="divide-y divide-white/8">
            {drafts.map((d) => (
              <div key={d.id} className="flex items-center justify-between gap-3 py-3">
                <button
                  type="button"
                  onClick={() => {
                    onLoadDraft(d);
                    onClose();
                  }}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <p className="truncate text-sm font-bold text-white">{d.title}</p>
                  <p className="text-[11px] text-white/50 tabular-nums">
                    {d.textLayers.length} text · {Math.round(d.totalDurationSec)}s ·{' '}
                    {new Date(d.updatedAt).toLocaleDateString()}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteDraft(d.id)}
                  aria-label="Delete draft"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/45 hover:bg-white/10 hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </SheetShell>
  );
}

/* -------------------------------------------------------------------------- */
/*                           Export & Publish Sheet                           */
/* -------------------------------------------------------------------------- */

export function ExportPublishSheet({
  exporting,
  exportPct,
  exportStatus,
  exportError,
  exportedUrl,
  coverUrl,
  aspectRatio,
  publishing,
  caption,
  location,
  classes,
  selectedClassId,
  onCaptureCover,
  onCaptionChange,
  onLocationChange,
  onClassChange,
  onDownload,
  onPublish,
  onClose,
}: {
  exporting: boolean;
  exportPct: number;
  exportStatus: string;
  exportError: string | null;
  exportedUrl: string | null;
  coverUrl?: string | null;
  aspectRatio?: StudioAspectRatio;
  publishing: boolean;
  caption: string;
  location: string;
  classes: Array<{ id: string; name: string }>;
  selectedClassId: string;
  onCaptureCover?: () => void;
  onCaptionChange: (v: string) => void;
  onLocationChange: (v: string) => void;
  onClassChange: (v: string) => void;
  onDownload: () => void;
  onPublish: () => void;
  onClose: () => void;
}) {
  const ratioMeta =
    STUDIO_ASPECT_RATIOS.find((r) => r.id === aspectRatio) ?? STUDIO_ASPECT_RATIOS[0];

  return (
    <SheetShell
      title="Export & Publish"
      onClose={onClose}
      dismissible={!exporting && !publishing}
    >
      <div className="space-y-4">
        {exporting ? (
          <div className="space-y-3 py-8 text-center">
            <Loader2 size={28} className="mx-auto animate-spin text-[#EC4899]" />
            <p className="text-sm font-bold">{exportStatus || 'Rendering video...'}</p>
            <div className="mx-auto h-2 w-full max-w-xs overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-[#EC4899] transition-all duration-150"
                style={{ width: `${exportPct}%` }}
              />
            </div>
            <p className="text-xs text-white/50 tabular-nums">{exportPct}%</p>
          </div>
        ) : exportError ? (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-center text-xs text-rose-200">
            {exportError}
          </div>
        ) : exportedUrl ? (
          <>
            <div className="flex items-start justify-center gap-3">
              <div
                className={`${ratioMeta.cssClass} max-h-56 overflow-hidden rounded-xl border border-white/10 bg-black`}
              >
                <video
                  src={exportedUrl}
                  poster={coverUrl || undefined}
                  controls
                  playsInline
                  className="h-full w-full object-cover"
                />
              </div>

              {onCaptureCover && (
                <div className="flex flex-col items-center gap-1.5">
                  <div className="h-24 w-16 overflow-hidden rounded-lg border border-white/15 bg-black">
                    {coverUrl ? (
                      <img
                        src={coverUrl}
                        alt="Cover frame"
                        referrerPolicy="no-referrer"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-white/30">
                        <ImageIcon size={16} />
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onCaptureCover}
                    className="min-h-[30px] rounded-lg bg-white/10 px-2 text-[10px] font-semibold text-white/85 hover:bg-white/18 cursor-pointer"
                  >
                    Set Cover
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <textarea
                rows={2}
                maxLength={300}
                value={caption}
                onChange={(e) => onCaptionChange(e.target.value)}
                placeholder="Write a caption, #hashtags, or @mention friends..."
                className="w-full rounded-xl border border-white/12 bg-[#09090D] px-3.5 py-2.5 text-sm text-white focus:border-[#EC4899] focus:outline-none resize-none"
              />

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  maxLength={60}
                  value={location}
                  onChange={(e) => onLocationChange(e.target.value)}
                  placeholder="Location"
                  className="min-h-[42px] rounded-xl border border-white/12 bg-[#09090D] px-3 text-xs text-white focus:border-[#EC4899] focus:outline-none"
                />
                <select
                  value={selectedClassId}
                  onChange={(e) => onClassChange(e.target.value)}
                  className="min-h-[42px] rounded-xl border border-white/12 bg-[#09090D] px-2.5 text-xs text-white focus:border-[#EC4899] focus:outline-none"
                >
                  <option value="">Main Reels Feed</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onDownload}
                className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/8 text-xs font-bold text-white cursor-pointer"
              >
                <Download size={15} />
                <span>Download</span>
              </button>
              <button
                type="button"
                disabled={publishing}
                onClick={onPublish}
                className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-[#EC4899] text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
              >
                {publishing ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Upload size={15} />
                )}
                <span>{publishing ? 'Publishing...' : 'Publish Reel'}</span>
              </button>
            </div>
          </>
        ) : null}
      </div>
    </SheetShell>
  );
}

/* -------------------------------------------------------------------------- */
/*                    Clip Trim, Transform & Motion Sheet                     */
/* -------------------------------------------------------------------------- */

export function ClipEditSheet({
  clip,
  onUpdate,
  onClose,
}: {
  clip: StudioClip;
  onUpdate: (patch: Partial<StudioClip>) => void;
  onClose: () => void;
}) {
  const maxDur = clip.kind === 'image' ? 12 : Math.max(1, clip.sourceDurationSec);
  const currentMotion: StudioClipMotion = clip.motion ?? 'none';

  return (
    <SheetShell title="Clip Trim & Motion" onClose={onClose}>
      <div className="space-y-5">
        {/* Trim sliders */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs font-bold">
            <span>{clip.kind === 'image' ? 'Slide Duration' : 'Trim In / Out'}</span>
            <span className="text-white/60 tabular-nums">
              {(clip.trimEndSec - clip.trimStartSec).toFixed(1)}s
            </span>
          </div>

          {clip.kind === 'video' ? (
            <div className="grid grid-cols-2 gap-3 text-[11px] text-white/65">
              <label className="space-y-1">
                <span className="flex justify-between tabular-nums">
                  <span>Start</span>
                  <span>{formatStudioTime(clip.trimStartSec)}</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, clip.trimEndSec - 0.5)}
                  step={0.1}
                  value={clip.trimStartSec}
                  onChange={(e) => onUpdate({ trimStartSec: Number(e.target.value) })}
                  className="w-full accent-[#EC4899]"
                />
              </label>
              <label className="space-y-1">
                <span className="flex justify-between tabular-nums">
                  <span>End</span>
                  <span>{formatStudioTime(clip.trimEndSec)}</span>
                </span>
                <input
                  type="range"
                  min={Math.min(maxDur, clip.trimStartSec + 0.5)}
                  max={maxDur}
                  step={0.1}
                  value={clip.trimEndSec}
                  onChange={(e) => onUpdate({ trimEndSec: Number(e.target.value) })}
                  className="w-full accent-[#EC4899]"
                />
              </label>
            </div>
          ) : (
            <label className="block space-y-1 text-[11px] text-white/65">
              <span className="flex justify-between tabular-nums">
                <span>Show photo for</span>
                <span>{clip.trimEndSec.toFixed(1)}s</span>
              </span>
              <input
                type="range"
                min={1}
                max={12}
                step={0.5}
                value={clip.trimEndSec}
                onChange={(e) =>
                  onUpdate({ trimStartSec: 0, trimEndSec: Number(e.target.value) })
                }
                className="w-full accent-[#EC4899]"
              />
            </label>
          )}
        </div>

        {/* Transform: Rotate & Flip */}
        <div className="space-y-2 border-t border-white/8 pt-4">
          <p className="text-xs font-bold">Transform</p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onUpdate({ rotation: ((clip.rotation ?? 0) + 90) % 360 })}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/6 text-xs font-semibold hover:bg-white/12 cursor-pointer"
            >
              <RotateCw size={15} />
              <span>Rotate ({clip.rotation ?? 0}°)</span>
            </button>
            <button
              type="button"
              onClick={() => onUpdate({ flipX: !clip.flipX })}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                clip.flipX
                  ? 'border-[#EC4899] bg-[#EC4899]/20 text-white'
                  : 'border-white/12 bg-white/6 text-white/80 hover:bg-white/12'
              }`}
            >
              <FlipHorizontal2 size={15} />
              <span>Flip Horizontal</span>
            </button>
          </div>
        </div>

        {/* Ken Burns Motion */}
        <div className="space-y-2 border-t border-white/8 pt-4">
          <p className="text-xs font-bold">Ken Burns Motion</p>
          <div className="flex flex-wrap gap-1.5">
            {STUDIO_CLIP_MOTIONS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onUpdate({ motion: m.id })}
                className={`min-h-[38px] rounded-xl px-3.5 text-xs font-semibold cursor-pointer ${
                  currentMotion === m.id
                    ? 'bg-[#EC4899] text-white'
                    : 'bg-white/6 text-white/75 hover:bg-white/12'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </SheetShell>
  );
}

/* -------------------------------------------------------------------------- */
/*                      Visual FX, Aspect & Backdrop Sheet                    */
/* -------------------------------------------------------------------------- */

export function EffectsFormatSheet({
  effect,
  aspectRatio,
  bgStyle,
  onEffectChange,
  onAspectChange,
  onBgStyleChange,
  onClose,
}: {
  effect: StudioEffect;
  aspectRatio: StudioAspectRatio;
  bgStyle: StudioBgStyle;
  onEffectChange: (fx: StudioEffect) => void;
  onAspectChange: (ratio: StudioAspectRatio) => void;
  onBgStyleChange: (bg: StudioBgStyle) => void;
  onClose: () => void;
}) {
  return (
    <SheetShell title="FX & Canvas Format" onClose={onClose}>
      <div className="space-y-5">
        <div className="space-y-2">
          <p className="text-xs font-bold">Visual Effects</p>
          <div className="grid grid-cols-3 gap-2">
            {STUDIO_EFFECTS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onEffectChange(opt.id)}
                className={`flex min-h-[42px] items-center justify-center rounded-xl border text-xs font-semibold cursor-pointer ${
                  effect === opt.id
                    ? 'border-[#EC4899] bg-[#EC4899] text-white'
                    : 'border-white/10 bg-white/6 text-white/80 hover:bg-white/12'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2 border-t border-white/8 pt-4">
          <p className="text-xs font-bold">Canvas Ratio</p>
          <div className="grid grid-cols-2 gap-2">
            {STUDIO_ASPECT_RATIOS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onAspectChange(r.id)}
                className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3.5 text-xs font-semibold cursor-pointer ${
                  aspectRatio === r.id
                    ? 'border-[#EC4899] bg-[#EC4899]/20 text-white'
                    : 'border-white/10 bg-white/6 text-white/75 hover:bg-white/12'
                }`}
              >
                <span>{r.label}</span>
                <span className="text-[10px] text-white/45 tabular-nums">
                  {r.width}×{r.height}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2 border-t border-white/8 pt-4">
          <p className="text-xs font-bold">Canvas Background</p>
          <div className="grid grid-cols-4 gap-2">
            {STUDIO_BG_STYLES.map((bg) => (
              <button
                key={bg.id}
                type="button"
                onClick={() => onBgStyleChange(bg.id)}
                className={`flex min-h-[38px] items-center justify-center rounded-xl border text-[11px] font-semibold cursor-pointer ${
                  bgStyle === bg.id
                    ? 'border-[#EC4899] bg-white text-[#09090D]'
                    : 'border-white/10 bg-white/6 text-white/75 hover:bg-white/12'
                }`}
              >
                {bg.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </SheetShell>
  );
}

/* -------------------------------------------------------------------------- */
/*                         Sound Effects & Beats Sheet                        */
/* -------------------------------------------------------------------------- */

export function SfxBeatsSheet({
  currentTimeSec,
  sfxMarkers,
  beatCount,
  onAddSfx,
  onRemoveSfx,
  onDropBeat,
  onGenerateBpm,
  onClearBeats,
  onClose,
}: {
  currentTimeSec: number;
  sfxMarkers: StudioSfxMarker[];
  beatCount: number;
  onAddSfx: (sfxId: StudioSfxId, label: string) => void;
  onRemoveSfx: (id: string) => void;
  onDropBeat: () => void;
  onGenerateBpm: (bpm: number) => void;
  onClearBeats: () => void;
  onClose: () => void;
}) {
  return (
    <SheetShell title="Sound FX & Beat Sync" onClose={onClose}>
      <div className="space-y-5">
        {/* SFX Soundboard */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold">Tap to preview & pin at {formatStudioTime(currentTimeSec)}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {STUDIO_SFX_PRESETS.map((fx) => (
              <button
                key={fx.id}
                type="button"
                onClick={() => {
                  playStudioSfx(fx.id);
                  onAddSfx(fx.id, fx.label);
                }}
                className="flex min-h-[54px] flex-col items-start justify-center rounded-xl border border-white/10 bg-white/6 px-3.5 text-left hover:border-[#EC4899]/60 hover:bg-white/10 active:scale-[0.98] transition-all cursor-pointer"
              >
                <span className="text-xs font-bold text-white">{fx.label}</span>
                <span className="text-[10.5px] text-white/50">{fx.description}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Beat Sync */}
        <div className="space-y-2.5 border-t border-white/8 pt-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold">Beat Markers ({beatCount})</p>
            {beatCount > 0 && (
              <button
                type="button"
                onClick={onClearBeats}
                className="text-[11px] font-semibold text-rose-400 cursor-pointer"
              >
                Clear all
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onDropBeat}
              className="min-h-[38px] rounded-xl bg-amber-400 px-3.5 text-xs font-bold text-[#09090D] cursor-pointer"
            >
              Drop Beat Here
            </button>
            {[90, 110, 128].map((bpm) => (
              <button
                key={bpm}
                type="button"
                onClick={() => onGenerateBpm(bpm)}
                className="min-h-[38px] rounded-xl border border-amber-400/35 bg-amber-400/12 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-400/20 cursor-pointer tabular-nums"
              >
                {bpm} BPM
              </button>
            ))}
          </div>
        </div>

        {/* Placed SFX Markers */}
        {sfxMarkers.length > 0 && (
          <div className="space-y-1.5 border-t border-white/8 pt-4">
            <p className="text-xs font-bold">Pinned SFX ({sfxMarkers.length})</p>
            <div className="divide-y divide-white/8">
              {sfxMarkers.map((m) => (
                <div key={m.id} className="flex items-center justify-between py-2">
                  <button
                    type="button"
                    onClick={() => playStudioSfx(m.sfxId as StudioSfxId)}
                    className="flex items-center gap-2 text-xs text-white/85 cursor-pointer"
                  >
                    <Volume2 size={13} className="text-[#EC4899]" />
                    <span className="font-semibold">{m.label}</span>
                    <span className="text-white/45 tabular-nums">{formatStudioTime(m.timeSec)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveSfx(m.id)}
                    aria-label={`Remove ${m.label}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-white/45 hover:bg-white/10 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </SheetShell>
  );
}
