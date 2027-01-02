import { FileText, Lock, Unlock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { loadStealthNotes, saveStealthNotes } from '../../lib/secretRoom';

interface SecretStealthOverlayProps {
  open: boolean;
  savedPin: string | null;
  onUnlock: () => void;
}

export function SecretStealthOverlay({
  open,
  savedPin,
  onUnlock,
}: SecretStealthOverlayProps) {
  const [mode, setMode] = useState<'notes' | 'pin'>('notes');
  const [notes, setNotes] = useState(() => loadStealthNotes());
  const [pinEntry, setPinEntry] = useState('');
  const [pinError, setPinError] = useState('');

  useEscapeKey(open && mode === 'pin', () => {
    setMode('notes');
    setPinEntry('');
    setPinError('');
  });

  useEffect(() => {
    if (open) {
      setMode('notes');
      setPinEntry('');
      setPinError('');
    }
  }, [open]);

  if (!open) return null;

  const handleNotesChange = (val: string) => {
    setNotes(val);
    saveStealthNotes(val);
  };

  const handleReturn = () => {
    if (savedPin) {
      setMode('pin');
      setPinEntry('');
      setPinError('');
    } else {
      onUnlock();
    }
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!savedPin || pinEntry === savedPin) {
      onUnlock();
    } else {
      setPinError('Incorrect PIN. Try again.');
      setPinEntry('');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Personal notes"
      className="fixed inset-0 z-[95] flex flex-col bg-[#F7F7F5] dark:bg-[#111216] text-[#1A1A1E] dark:text-[#F0F0F3]"
    >
      {mode === 'notes' ? (
        <>
          <header className="flex items-center justify-between border-b border-black/10 dark:border-white/10 bg-white dark:bg-[#17181E] px-4 py-3 sm:px-8">
            <div className="flex items-center gap-2.5">
              <FileText size={19} className="text-[#4B5563] dark:text-[#9CA3AF]" />
              <div>
                <h1 className="text-sm font-semibold">Personal Notes</h1>
                <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                  Saved locally on this device
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleReturn}
              aria-label="Close notes"
              className="rounded-xl px-3 py-2 text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF] hover:bg-black/5 dark:hover:bg-white/6 cursor-pointer"
            >
              Done
            </button>
          </header>

          <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col p-4 sm:p-8">
            <textarea
              value={notes}
              onChange={(e) => handleNotesChange(e.target.value)}
              placeholder="Write your notes or shopping list..."
              className="flex-1 w-full resize-none rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#17181E] p-5 text-[15px] leading-relaxed outline-none focus:border-black/25 dark:focus:border-white/25"
            />
          </main>
        </>
      ) : (
        <div className="m-auto w-full max-w-xs space-y-5 rounded-3xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#161622] p-6 text-center shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500 dark:text-amber-300">
            <Lock size={22} />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold">Enter Room PIN</h2>
            <p className="text-xs text-[#6C6C84] dark:text-[#9898B0]">
              Return to your private lounge
            </p>
          </div>
          <form onSubmit={handlePinSubmit} className="space-y-3">
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinEntry}
              onChange={(e) => {
                setPinEntry(e.target.value.replace(/\D/g, '').slice(0, 6));
                setPinError('');
              }}
              placeholder="••••"
              className="w-full rounded-xl border border-black/12 dark:border-white/15 bg-black/3 dark:bg-white/5 px-4 py-3 text-center text-lg tracking-[0.4em] outline-none focus:border-amber-400"
            />
            {pinError && <p className="text-xs font-medium text-rose-500">{pinError}</p>}
            <button
              type="submit"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-xs font-bold text-[#0D0D14] hover:bg-amber-400 cursor-pointer"
            >
              <Unlock size={15} />
              <span>Unlock</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('notes')}
              className="w-full py-1.5 text-xs font-medium text-[#6C6C84] dark:text-[#9898B0] hover:underline cursor-pointer"
            >
              Back to notes
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
