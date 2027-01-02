import { MailCheck } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import loginStudioImg from '../assets/images/auth_login_studio_1798091535145.jpg';
import { AuthSplitShell } from '../components/AuthSplitShell';
import { GradientButton } from '../components/GradientButton';
import { PasswordInput } from '../components/PasswordInput';
import { TextInput } from '../components/TextInput';
import { FOUNDER_EMAIL } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { clearPushLoginPromptDismissed } from '../lib/pushNotifications';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { getFriendlyAuthError, isValidEmail } from '../lib/validators';

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();

  const rawNext = searchParams.get('next') ?? '';
  const safeNext = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [resetMode, setResetMode] = useState(false);
  const [resetSending, setResetSending] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const exitResetMode = () => {
    if (resetSending) return;
    setResetMode(false);
    setResetSent(false);
    setFormError(null);
    setEmailError(null);
  };

  useEffect(() => {
    if (!resetMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !resetSending) {
        setResetMode(false);
        setResetSent(false);
        setFormError(null);
        setEmailError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [resetMode, resetSending]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    let hasError = false;
    if (!email.trim() || !isValidEmail(email)) {
      setEmailError('Enter a valid email address');
      hasError = true;
    } else {
      setEmailError(null);
    }

    if (!password) {
      setPasswordError('Enter your password');
      hasError = true;
    } else {
      setPasswordError(null);
    }

    if (hasError) return;

    if (!isSupabaseConfigured) {
      setFormError('Paste your Supabase URL and anon key into src/lib/supabase.ts first.');
      return;
    }

    setSubmitting(true);
    const normalizedEmail = email.trim().toLowerCase();
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (error) {
        setFormError(getFriendlyAuthError(error));
        return;
      }

      clearPushLoginPromptDismissed();
      window.dispatchEvent(new CustomEvent('tc:push-login-gate-reset'));

      if (normalizedEmail === FOUNDER_EMAIL) {
        showToast('Karibu back, Theophilux! Admin Panel unlocked 👑', 'success');
        navigate(safeNext || '/admin', { replace: true });
      } else {
        showToast('Karibu back! 👋', 'success');
        navigate(safeNext || '/home', { replace: true });
      }
    } catch (err) {
      setFormError(getFriendlyAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordReset = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!email.trim() || !isValidEmail(email)) {
      setEmailError('Enter the email you signed up with');
      return;
    }
    setEmailError(null);

    if (!isSupabaseConfigured) {
      setFormError('Paste your Supabase URL and anon key into src/lib/supabase.ts first.');
      return;
    }

    setResetSending(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: `${window.location.origin}/login`,
      });
      if (error) {
        setFormError(getFriendlyAuthError(error));
        return;
      }
      setResetSent(true);
      showToast('Password reset link sent to your inbox!', 'success');
    } catch (err) {
      setFormError(getFriendlyAuthError(err));
    } finally {
      setResetSending(false);
    }
  };

  return (
    <AuthSplitShell
      imageSrc={loginStudioImg}
      imageAlt="Young woman smiling while checking her phone in a warm twilight lounge"
      showcaseKicker="Welcome back"
      showcaseTitle="Pick up right where the conversation left off."
      showcaseSubtitle="Messages, live streams, stories, and tonight's challenges are waiting for you."
      showcaseMeta={['Instant calls', 'Live notifications', 'Private chats']}
      showMobileBanner
      onBack={() => (resetMode ? exitResetMode() : navigate('/'))}
      backLabel={resetMode ? 'Back to log in' : 'Back to welcome'}
    >
      <motion.div
        key={resetMode ? 'reset' : 'login'}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="my-auto flex flex-1 flex-col justify-center"
      >
        {resetMode ? (
          <div className="space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#EC4899]">
                Account recovery
              </p>
              <h1 className="font-display text-3xl font-extrabold tracking-tight text-balance">
                Reset your password
              </h1>
              <p className="text-sm leading-relaxed text-[#525266] dark:text-[#B4B4C7]">
                Enter the email attached to your account and we will send a secure reset link.
              </p>
            </div>

            {resetSent ? (
              <div className="rounded-3xl border border-emerald-500/25 bg-emerald-500/10 p-6 space-y-4">
                <div className="flex items-center gap-3 text-emerald-600 dark:text-emerald-400">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15">
                    <MailCheck size={20} />
                  </span>
                  <h2 className="font-display text-base font-bold">Check your inbox</h2>
                </div>
                <p className="text-sm leading-relaxed text-[#525266] dark:text-[#B4B4C7]">
                  We sent a password reset link to{' '}
                  <span className="font-semibold text-[#111118] dark:text-white">{email}</span>.
                  Check your spam folder if you do not see it within a minute.
                </p>
                <GradientButton
                  variant="secondary"
                  onClick={() => {
                    setResetMode(false);
                    setResetSent(false);
                  }}
                >
                  Back to log in
                </GradientButton>
              </div>
            ) : (
              <form onSubmit={handlePasswordReset} className="space-y-5" noValidate>
                <TextInput
                  label="Email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError(null);
                  }}
                  error={emailError}
                />

                {formError && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-300"
                  >
                    {formError}
                  </div>
                )}

                <div className="space-y-2.5 pt-2">
                  <GradientButton type="submit" loading={resetSending}>
                    Send reset link
                  </GradientButton>
                  <GradientButton
                    variant="ghost"
                    onClick={() => {
                      setResetMode(false);
                      setFormError(null);
                    }}
                  >
                    Back to log in
                  </GradientButton>
                </div>
              </form>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#EC4899]">
                Log in
              </p>
              <h1 className="font-display text-3xl font-extrabold tracking-tight text-balance">
                Welcome back
              </h1>
              <p className="text-sm text-[#525266] dark:text-[#B4B4C7]">
                Sign in to catch up with friends, calls, and live streams.
              </p>
            </div>

            <form onSubmit={handleLogin} className="space-y-4" noValidate>
              <TextInput
                label="Email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (emailError) setEmailError(null);
                  if (formError) setFormError(null);
                }}
                error={emailError}
              />

              <div className="space-y-1">
                <PasswordInput
                  label="Password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (passwordError) setPasswordError(null);
                    if (formError) setFormError(null);
                  }}
                  error={passwordError}
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setResetMode(true);
                      setFormError(null);
                    }}
                    className="min-h-[40px] px-1 text-xs font-semibold text-[#EC4899] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899] rounded-lg cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-300"
                >
                  {formError}
                </div>
              )}

              <div className="space-y-4 pt-2">
                <GradientButton type="submit" loading={submitting}>
                  Log in
                </GradientButton>

                <p className="text-center text-sm text-[#525266] dark:text-[#B4B4C7]">
                  New to Theophilux Connect?{' '}
                  <Link
                    to="/signup"
                    className="font-semibold text-[#EC4899] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899] rounded"
                  >
                    Create account
                  </Link>
                </p>
              </div>
            </form>
          </div>
        )}
      </motion.div>
    </AuthSplitShell>
  );
}
