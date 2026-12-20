import { Film, Layers, Mic, Music, Plus, Type, Volume2 } from 'lucide-react';
import {
  useRef,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  formatStudioTime,
  type StudioMusicTrack,
  type StudioPipLayer,
  type StudioSfxMarker,
  type StudioTextLayer,
  type StudioVoiceover,
  type TimelineClipOffset,
} from '../../lib/studio';

interface StudioTimelineProps {
  offsets: TimelineClipOffset[];
  totalDurationSec: number;
  currentTimeSec: number;
  selectedClipId: string | null;
  selectedTextId: string | null;
  selectedPipId?: string | null;
  textLayers: StudioTextLayer[];
  pipLayers: StudioPipLayer[];
  beatMarkers: number[];
  sfxMarkers: StudioSfxMarker[];
  music: StudioMusicTrack | null;
  voiceover: StudioVoiceover | null;
  onSeek: (sec: number) => void;
  onSelectClip: (id: string) => void;
  onCycleTransition: (id: string) => void;
  onSelectText: (id: string) => void;
  onSelectPip?: (id: string) => void;
  onPlaySfx?: (sfxId: string) => void;
  onAddClipClick: () => void;
  onAddMusicClick: () => void;
  onOpenVoiceover: () => void;
}

const PX_PER_SEC = 44;

export function StudioTimeline({
  offsets,
  totalDurationSec,
  currentTimeSec,
  selectedClipId,
  selectedTextId,
  selectedPipId,
  textLayers,
  pipLayers,
  beatMarkers,
  sfxMarkers,
  music,
  voiceover,
  onSeek,
  onSelectClip,
  onCycleTransition,
  onSelectText,
  onSelectPip,
  onPlaySfx,
  onAddClipClick,
  onAddMusicClick,
  onOpenVoiceover,
}: StudioTimelineProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const safeTotal = Math.max(4, totalDurationSec);
  const trackWidthPx = Math.max(320, Math.round(safeTotal * PX_PER_SEC));

  const clientXToTime = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(trackWidthPx, clientX - rect.left));
    return Math.min(totalDurationSec || safeTotal, x / PX_PER_SEC);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    onSeek(clientXToTime(e.clientX));
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    onSeek(clientXToTime(e.clientX));
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  const tickCount = Math.ceil(safeTotal);
  const playheadLeft = Math.max(0, Math.min(trackWidthPx, currentTimeSec * PX_PER_SEC));

  return (
    <div className="relative overflow-x-auto no-scrollbar border-y border-white/8 bg-[#0C0C12] px-4 py-2.5">
      <div
        ref={trackRef}
        style={{ width: `${trackWidthPx + 76}px` }}
        className="relative space-y-1.5 select-none"
      >
        {/* Time Ruler (draggable scrubber) with golden beat diamonds */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative h-5 cursor-ew-resize touch-none"
        >
          {Array.from({ length: tickCount + 1 }).map((_, sec) => (
            <div
              key={sec}
              style={{ left: `${sec * PX_PER_SEC}px` }}
              className="absolute top-0 flex flex-col items-start"
            >
              <span className="text-[9.5px] font-medium text-white/40 tabular-nums -ml-1">
                {sec % 2 === 0 ? formatStudioTime(sec).replace('.0', '') : ''}
              </span>
              <span
                className={`mt-0.5 w-px bg-white/20 ${sec % 2 === 0 ? 'h-2' : 'h-1'}`}
              />
            </div>
          ))}

          {/* Beat Markers */}
          {beatMarkers.map((beatSec, idx) => (
            <span
              key={`${beatSec}-${idx}`}
              title={`Beat at ${formatStudioTime(beatSec)}`}
              style={{ left: `${beatSec * PX_PER_SEC}px` }}
              className="pointer-events-none absolute bottom-0 h-2 w-2 -ml-1 rotate-45 rounded-[1px] bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.85)]"
            />
          ))}
        </div>

        {/* Main Video / Photo Clip Track */}
        <div className="relative flex h-12 items-center gap-0">
          {offsets.length === 0 ? (
            <button
              type="button"
              onClick={onAddClipClick}
              className="flex h-full w-44 items-center justify-center gap-1.5 rounded-lg border border-dashed border-white/20 bg-white/[0.03] text-[11px] font-semibold text-white/60 hover:text-white cursor-pointer"
            >
              <Film size={14} className="text-[#EC4899]" />
              <span>Tap + to add clips</span>
            </button>
          ) : (
            offsets.map((item) => {
              const widthPx = Math.max(46, Math.round(item.durationSec * PX_PER_SEC));
              const selected = selectedClipId === item.clip.id;
              return (
                <div
                  key={item.clip.id}
                  style={{ width: `${widthPx}px` }}
                  className="relative h-full shrink-0"
                >
                  {/* Transition diamond between clips */}
                  {item.index > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCycleTransition(item.clip.id);
                      }}
                      title={`Transition: ${item.clip.transitionIn} (tap to cycle)`}
                      aria-label={`Cycle transition (${item.clip.transitionIn})`}
                      className={`absolute -left-2.5 top-1/2 z-20 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-md border text-[9px] font-bold transition-transform active:scale-90 cursor-pointer ${
                        item.clip.transitionIn !== 'none'
                          ? 'border-[#EC4899] bg-[#EC4899] text-white'
                          : 'border-white/30 bg-[#1A1A24] text-white/75'
                      }`}
                    >
                      {item.clip.transitionIn === 'none'
                        ? '|'
                        : item.clip.transitionIn.slice(0, 1).toUpperCase()}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onSelectClip(item.clip.id)}
                    className={`relative flex h-full w-full overflow-hidden rounded-lg border-2 text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#EC4899]'
                        : 'border-white/15 hover:border-white/35'
                    }`}
                  >
                    {item.clip.thumbnailUrl || item.clip.kind === 'image' ? (
                      <img
                        src={item.clip.thumbnailUrl || item.clip.url}
                        alt={item.clip.name}
                        draggable={false}
                        className="h-full w-full object-cover opacity-85"
                      />
                    ) : (
                      <div className="h-full w-full bg-[#1C1C28]" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25" />
                    <span className="absolute bottom-0.5 left-1.5 right-1 truncate text-[9.5px] font-semibold text-white tabular-nums">
                      {item.durationSec.toFixed(1)}s
                      {item.clip.speed !== 1 ? ` · ${item.clip.speed}×` : ''}
                    </span>
                  </button>
                </div>
              );
            })
          )}

          {/* Add Clip Button at end of track */}
          <button
            type="button"
            onClick={onAddClipClick}
            aria-label="Add another clip"
            className="ml-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/[0.06] text-white hover:bg-white/12 cursor-pointer"
          >
            <Plus size={16} />
          </button>
        </div>

        {/* PiP Overlay Track */}
        {pipLayers.length > 0 && (
          <div className="relative h-6 w-full">
            {pipLayers.map((pip) => {
              const left = pip.startSec * PX_PER_SEC;
              const width = Math.max(44, (pip.endSec - pip.startSec) * PX_PER_SEC);
              const selected = selectedPipId === pip.id;
              return (
                <button
                  key={pip.id}
                  type="button"
                  onClick={() => onSelectPip?.(pip.id)}
                  style={{ left: `${left}px`, width: `${width}px` }}
                  className={`absolute inset-y-0 flex items-center gap-1 overflow-hidden rounded-md px-1.5 text-[10px] font-semibold truncate cursor-pointer ${
                    selected
                      ? 'bg-[#38BDF8] text-[#09090D]'
                      : 'bg-[#38BDF8]/25 text-[#BAE6FD] border border-[#38BDF8]/45'
                  }`}
                >
                  <Layers size={10} className="shrink-0" />
                  <span className="truncate">PiP · {pip.name}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Text Layer Track */}
        {textLayers.length > 0 && (
          <div className="relative h-6 w-full">
            {textLayers.map((layer) => {
              const left = layer.startSec * PX_PER_SEC;
              const width = Math.max(36, (layer.endSec - layer.startSec) * PX_PER_SEC);
              const selected = selectedTextId === layer.id;
              return (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => onSelectText(layer.id)}
                  style={{ left: `${left}px`, width: `${width}px` }}
                  className={`absolute inset-y-0 flex items-center gap-1 overflow-hidden rounded-md px-1.5 text-[10px] font-semibold truncate cursor-pointer ${
                    selected
                      ? 'bg-[#F59E0B] text-[#111118]'
                      : 'bg-[#F59E0B]/30 text-[#FCD34D] border border-[#F59E0B]/45'
                  }`}
                >
                  <Type size={10} className="shrink-0" />
                  <span className="truncate">{layer.text}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* SFX Marker Track */}
        {sfxMarkers.length > 0 && (
          <div className="relative h-6 w-full">
            {sfxMarkers.map((marker) => {
              const left = marker.timeSec * PX_PER_SEC;
              return (
                <button
                  key={marker.id}
                  type="button"
                  onClick={() => {
                    onSeek(marker.timeSec);
                    onPlaySfx?.(marker.sfxId);
                  }}
                  style={{ left: `${left}px` }}
                  title={`${marker.label} at ${formatStudioTime(marker.timeSec)}`}
                  className="absolute inset-y-0 inline-flex items-center gap-1 rounded-md border border-pink-400/50 bg-pink-500/25 px-1.5 text-[9.5px] font-semibold text-pink-100 whitespace-nowrap hover:bg-pink-500/40 cursor-pointer"
                >
                  <Volume2 size={9} className="shrink-0" />
                  <span>{marker.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Music Audio Track */}
        <div className="relative flex h-6 items-center">
          {music ? (
            <button
              type="button"
              onClick={onAddMusicClick}
              style={{ width: `${Math.max(120, trackWidthPx)}px` }}
              className="flex h-full items-center gap-1.5 overflow-hidden rounded-md border border-[#7C3AED]/50 bg-[#7C3AED]/25 px-2 text-[10px] font-semibold text-[#DDD6FE] cursor-pointer"
            >
              <Music size={10} className="shrink-0 text-[#C4B5FD]" />
              <span className="truncate">
                {music.title} · {music.artist}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onAddMusicClick}
              className="inline-flex h-full items-center gap-1 rounded-md border border-dashed border-white/15 px-2.5 text-[10px] font-medium text-white/45 hover:text-white/80 cursor-pointer"
            >
              <Music size={10} />
              <span>Add sound</span>
            </button>
          )}
        </div>

        {/* Voiceover Track */}
        {voiceover ? (
          <div className="relative flex h-6 items-center">
            <button
              type="button"
              onClick={onOpenVoiceover}
              style={{ width: `${Math.max(96, Math.round(voiceover.durationSec * PX_PER_SEC))}px` }}
              className="flex h-full items-center gap-1.5 overflow-hidden rounded-md border border-emerald-500/45 bg-emerald-500/20 px-2 text-[10px] font-semibold text-emerald-200 cursor-pointer"
            >
              <Mic size={10} className="shrink-0" />
              <span className="truncate tabular-nums">
                Voiceover · {voiceover.durationSec.toFixed(1)}s
              </span>
            </button>
          </div>
        ) : null}

        {/* Vertical Playhead Line */}
        <div
          style={{ left: `${playheadLeft}px` }}
          className="pointer-events-none absolute top-0 bottom-0 z-30 w-[2px] -ml-[1px] bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)]"
        >
          <span className="absolute -top-0.5 -left-[4px] h-2.5 w-2.5 rounded-sm bg-white rotate-45" />
        </div>
      </div>
    </div>
  );
}
