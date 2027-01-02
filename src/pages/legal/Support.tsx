import { ArrowLeft, Check, Copy, HelpCircle, Mail, Settings } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { GradientButton } from '../../components/GradientButton';
import { MobileShell } from '../../components/MobileShell';
import { useToast } from '../../hooks/useToast';
import { copyTextSafe } from '../../lib/clipboard';
import { APP_VERSION, SUPPORT_EMAIL } from '../../lib/config';

const FAQS = [
  {
    q: 'How do private accounts & follow requests work?',
    a: 'Turn on Private account in Settings → Privacy. New followers must send a request which you can Confirm or Delete under More → Follow requests.',
  },
  {
    q: 'Why did a challenge not give me XP yet?',
    a: 'XP and Gems are awarded only after the friend who sent you the challenge reviews and approves your proof.',
  },
  {
    q: 'How do referral rewards work?',
    a: 'Share your invite link from More → Invite friends. Once your friend signs up and completes their first approved challenge, you get +25 XP and they get +10 XP.',
  },
  {
    q: 'How can I save mobile data bundles?',
    a: 'Enable Data Saver in Settings → Privacy to pause video autoplay until tapped and shrink uploaded photos.',
  },
];

export function SupportPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [copiedEmail, setCopiedEmail] = useState(false);

  const handleCopyEmail = async () => {
    const ok = await copyTextSafe(SUPPORT_EMAIL);
    if (ok) {
      setCopiedEmail(true);
      showToast('Support email copied!', 'success');
      window.setTimeout(() => setCopiedEmail(false), 2000);
    } else {
      showToast(`Email us at ${SUPPORT_EMAIL}`, 'info');
    }
  };

  return (
    <MobileShell>
      <div className="flex flex-1 flex-col px-5 pt-4 pb-10">
        <header className="flex items-center gap-3 pb-4 border-b border-black/6 dark:border-white/8">
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
            aria-label="Go back"
            className="flex h-11 w-11 -ml-2 items-center justify-center rounded-full text-[#525266] dark:text-[#B4B4C7] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft size={20} />
          </button>
          <div className="flex items-center gap-2">
            <HelpCircle size={18} className="text-[#EC4899]" />
            <h1 className="font-display text-lg font-bold">Support &amp; Help</h1>
          </div>
        </header>

        <main className="mt-5 space-y-5">
          <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-5 space-y-3">
            <h2 className="font-display text-base font-bold">Need help from our team?</h2>
            <p className="text-xs leading-relaxed text-[#525266] dark:text-[#B4B4C7]">
              Email us anytime with your @username and a quick description of the issue.
            </p>
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Theophilux Connect v${APP_VERSION} Support`)}`}
              className="block"
            >
              <GradientButton>
                <span className="inline-flex items-center gap-2">
                  <Mail size={16} />
                  <span>Email {SUPPORT_EMAIL}</span>
                </span>
              </GradientButton>
            </a>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleCopyEmail()}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-black/10 dark:border-white/12 text-xs font-bold hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                {copiedEmail ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                <span>{copiedEmail ? 'Copied email' : 'Copy email'}</span>
              </button>
              <Link
                to="/settings?section=help"
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-black/10 dark:border-white/12 text-xs font-bold hover:bg-black/5 dark:hover:bg-white/5"
              >
                <Settings size={14} />
                <span>Open Settings</span>
              </Link>
            </div>
          </div>

          <section className="space-y-2.5">
            <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-[#76768C] dark:text-[#9898B0]">
              Quick answers
            </h2>
            {FAQS.map((item) => (
              <div
                key={item.q}
                className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] p-4 space-y-1"
              >
                <p className="font-display text-sm font-bold text-[#111118] dark:text-white">
                  {item.q}
                </p>
                <p className="text-xs leading-relaxed text-[#525266] dark:text-[#B4B4C7]">
                  {item.a}
                </p>
              </div>
            ))}
          </section>

          <section className="space-y-2.5">
            <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-[#76768C] dark:text-[#9898B0]">
              Policies &amp; Safety
            </h2>
            <div className="grid grid-cols-2 gap-2">
              <Link
                to="/guidelines"
                className="flex min-h-[42px] items-center justify-center rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] px-3 text-xs font-bold hover:border-[#EC4899]/40"
              >
                Community Guidelines
              </Link>
              <Link
                to="/safety-tips"
                className="flex min-h-[42px] items-center justify-center rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] px-3 text-xs font-bold hover:border-[#EC4899]/40"
              >
                Safety Tips
              </Link>
              <Link
                to="/terms"
                className="flex min-h-[42px] items-center justify-center rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] px-3 text-xs font-bold hover:border-[#EC4899]/40"
              >
                Terms of Service
              </Link>
              <Link
                to="/privacy"
                className="flex min-h-[42px] items-center justify-center rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#15151F] px-3 text-xs font-bold hover:border-[#EC4899]/40"
              >
                Privacy Policy
              </Link>
            </div>
          </section>
        </main>
      </div>
    </MobileShell>
  );
}
