import type { LogoMaskMode } from '../../lib/guessData';

interface LogoMaskOverlayProps {
  mode: LogoMaskMode;
  revealed?: boolean;
  /** When true, adds a partial frosted veil even on pure icon silhouettes with no printed text */
  strict?: boolean;
}

/**
 * Shared opaque logo/crest text masker used in both Super Tournament and Guess Arena.
 * Covers printed club names, banners, and wordmarks solidly (zero translucent bleed-through)
 * while keeping the iconic emblem shape, colors, and mascot clear.
 * Smoothly dissolves out once `revealed` becomes true.
 */
export function LogoMaskOverlay({
  mode,
  revealed = false,
  strict = false,
}: LogoMaskOverlayProps) {
  if (mode === 'zoom-center') return null;

  const baseTransition =
    'pointer-events-none transition-opacity duration-300 ' + (revealed ? 'opacity-0' : 'opacity-100');

  // Strict challenge veil for pure symbol icons that don't carry printed text
  if (mode === 'none') {
    if (!strict) return null;
    return (
      <div
        aria-hidden="true"
        className={`absolute inset-0 z-10 flex items-end justify-center overflow-hidden ${baseTransition}`}
      >
        <div
          className="h-full w-full"
          style={{
            background:
              'linear-gradient(180deg, rgba(15,23,42,0.04) 0%, rgba(15,23,42,0.88) 46%, rgba(15,23,42,0.92) 60%, rgba(15,23,42,0.04) 100%)',
          }}
        />
        <span className="sr-only">Strict mask active</span>
      </div>
    );
  }

  if (mode === 'crest-ring') {
    return (
      <div
        aria-hidden="true"
        className={`absolute inset-0 z-10 flex items-center justify-center p-2 ${baseTransition}`}
      >
        {/* Solid opaque ring covering outer circular names (e.g. Chelsea, Man Utd, Bayern, BMW, Java House) */}
        <div
          className="aspect-square w-[92%] rounded-full border-[46px] border-[#0F172A] shadow-inner"
          style={{
            boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.08), 0 0 0 20px #0F172A',
          }}
        />
      </div>
    );
  }

  if (mode === 'top-band') {
    return (
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 z-10 h-[38%] bg-[#0F172A] shadow-md flex items-end justify-center pb-2 ${baseTransition}`}
      >
        <div className="h-[3px] w-12 rounded-full bg-white/15" />
      </div>
    );
  }

  if (mode === 'bottom-band') {
    return (
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 bottom-0 z-10 h-[38%] bg-[#0F172A] shadow-md flex items-start justify-center pt-2 ${baseTransition}`}
      >
        <div className="h-[3px] w-12 rounded-full bg-white/15" />
      </div>
    );
  }

  if (mode === 'top-bottom') {
    return (
      <>
        <div
          aria-hidden="true"
          className={`absolute inset-x-0 top-0 z-10 h-[31%] bg-[#0F172A] shadow-sm flex items-end justify-center pb-1.5 ${baseTransition}`}
        >
          <div className="h-[2px] w-10 rounded-full bg-white/15" />
        </div>
        <div
          aria-hidden="true"
          className={`absolute inset-x-0 bottom-0 z-10 h-[31%] bg-[#0F172A] shadow-sm flex items-start justify-center pt-1.5 ${baseTransition}`}
        >
          <div className="h-[2px] w-10 rounded-full bg-white/15" />
        </div>
      </>
    );
  }

  if (mode === 'wordmark-blur') {
    return (
      <div
        aria-hidden="true"
        className={`absolute inset-0 z-10 flex items-center justify-center bg-slate-950/32 backdrop-blur-[18px] ${baseTransition}`}
      >
        {/* Solid center strip blocks bold wordmark lettering while keeping colors & outer silhouette hints */}
        <div className="absolute inset-x-6 top-1/2 h-[30%] -translate-y-1/2 rounded-2xl bg-[#0F172A]/88 border border-white/10 shadow-xl flex items-center justify-center">
          <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/80">
            Name Hidden
          </span>
        </div>
      </div>
    );
  }

  // center-band: solid opaque band obscuring middle ribbons (FCB, BVB 09, Nissan, Pepsi, Heineken, etc.)
  return (
    <div
      aria-hidden="true"
      className={`absolute inset-x-0 top-1/2 z-10 h-[30%] -translate-y-1/2 bg-[#0F172A] shadow-md flex items-center justify-center ${baseTransition}`}
    >
      <div className="h-[2px] w-16 rounded-full bg-white/15" />
    </div>
  );
}
