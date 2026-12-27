import { AlertTriangle, Mail, RotateCcw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { APP_VERSION, SUPPORT_EMAIL } from '../lib/config';
import { attemptStaleModuleReload, isDynamicImportError } from '../lib/lazyWithRetry';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isModuleError: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '', isModuleError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected error',
      isModuleError: isDynamicImportError(error),
    };
  }

  componentDidCatch(error: Error, _info: ErrorInfo): void {
    if (isDynamicImportError(error)) {
      attemptStaleModuleReload();
    }
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown';
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const mailBody = [
      `App Version: ${APP_VERSION}`,
      `Page: ${url}`,
      `Device: ${ua}`,
      `Error: ${this.state.errorMessage}`,
      '',
      'What I was doing before this happened:',
    ].join('\n');

    const mailHref = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
      `Problem Report · Theophilux Connect v${APP_VERSION}`
    )}&body=${encodeURIComponent(mailBody)}`;

    return (
      <div className="min-h-dvh w-full bg-[#F6F6FA] dark:bg-[#0B0B12] text-[#111118] dark:text-[#F5F5FA] flex items-center justify-center p-5">
        <div className="w-full max-w-[380px] rounded-3xl border border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] p-6 text-center space-y-4 shadow-2xl">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-500 dark:text-rose-400">
            <AlertTriangle size={26} />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-lg font-extrabold">
              {this.state.isModuleError ? 'Page needed a fresh refresh' : 'Something went wrong'}
            </h1>
            <p className="text-xs leading-relaxed text-[#525266] dark:text-[#9898B0]">
              {this.state.isModuleError
                ? 'A connection hiccup or app update interrupted loading this page. Tap reload to continue right where you left off.'
                : 'Reload or head back home to keep going smoothly. If this keeps happening, let us know.'}
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-brand-gradient px-5 text-sm font-bold text-white shadow-brand-glow cursor-pointer"
            >
              <RotateCcw size={16} />
              <span>Reload page</span>
            </button>

            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                window.location.assign('/home');
              }}
              className="flex min-h-[44px] w-full items-center justify-center rounded-full border border-black/12 dark:border-white/15 px-5 text-xs font-bold text-[#111118] dark:text-[#F5F5FA] hover:bg-black/5 dark:hover:bg-white/6 cursor-pointer"
            >
              Go Home
            </button>

            <a
              href={mailHref}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-black/10 dark:border-white/12 px-5 text-xs font-semibold text-[#525266] dark:text-[#B4B4C7] hover:bg-black/5 dark:hover:bg-white/5"
            >
              <Mail size={15} />
              <span>Report a problem</span>
            </a>
          </div>
        </div>
      </div>
    );
  }
}
