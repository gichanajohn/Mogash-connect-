import { Check, Circle, Eye, EyeOff, Wand2 } from 'lucide-react';
import { forwardRef, useState } from 'react';
import {
  evaluatePasswordStrength,
  generateStrongPassword,
  validateStrongPassword,
} from '../lib/validators';
import { TextInput, type TextInputProps } from './TextInput';

interface PasswordInputProps extends Omit<TextInputProps, 'type' | 'rightElement'> {
  showStrengthMeter?: boolean;
  personalContext?: { email?: string; username?: string };
  onGeneratePassword?: (password: string) => void;
}

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  ({ showStrengthMeter = false, personalContext, onGeneratePassword, value = '', ...props }, ref) => {
    const [visible, setVisible] = useState(false);
    const stringValue = typeof value === 'string' ? value : String(value ?? '');
    const strength = showStrengthMeter ? evaluatePasswordStrength(stringValue) : null;
    const validation = showStrengthMeter
      ? validateStrongPassword(stringValue, personalContext)
      : null;

    const barColors = [
      'bg-black/10 dark:bg-white/10',
      'bg-rose-500',
      'bg-amber-500',
      'bg-emerald-400',
      'bg-brand-gradient',
    ];

    const labelColors = [
      'text-[#76768C]',
      'text-rose-500 dark:text-rose-400',
      'text-amber-600 dark:text-amber-400',
      'text-emerald-600 dark:text-emerald-400',
      'text-[#EC4899]',
    ];

    return (
      <div className="space-y-2">
        <TextInput
          ref={ref}
          type={visible ? 'text' : 'password'}
          value={value}
          rightElement={
            <button
              type="button"
              onClick={() => setVisible((prev) => !prev)}
              aria-label={visible ? 'Hide password' : 'Show password'}
              className="flex h-11 w-11 items-center justify-center rounded-xl text-[#76768C] transition-colors hover:text-[#111118] dark:text-[#9898B0] dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899] cursor-pointer"
            >
              {visible ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          }
          {...props}
        />

        {showStrengthMeter && onGeneratePassword && (
          <div className="flex justify-end px-0.5">
            <button
              type="button"
              onClick={() => {
                const next = generateStrongPassword(16);
                setVisible(true);
                onGeneratePassword(next);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#EC4899] hover:text-amber-500 transition-colors cursor-pointer"
            >
              <Wand2 size={13} />
              <span>Generate strong password</span>
            </button>
          </div>
        )}

        {showStrengthMeter && strength && validation && stringValue.length > 0 && (
          <div className="space-y-2 px-0.5">
            <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
              {[1, 2, 3, 4].map((level) => (
                <div
                  key={level}
                  className={`h-1.5 rounded-full transition-all duration-200 ${
                    strength.score >= level
                      ? barColors[strength.score]
                      : 'bg-black/10 dark:bg-white/10'
                  }`}
                />
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className={`font-semibold shrink-0 ${labelColors[strength.score]}`}>
                {strength.label}
              </span>
              <span className="truncate text-[#76768C] dark:text-[#9898B0]">{strength.hint}</span>
            </div>

            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 pt-0.5 text-[11px]">
              {validation.checks.map((rule) => (
                <li
                  key={rule.id}
                  className={`flex items-center gap-1.5 ${
                    rule.met
                      ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                      : 'text-[#76768C] dark:text-[#9898B0]'
                  }`}
                >
                  {rule.met ? (
                    <Check size={12} className="shrink-0" />
                  ) : (
                    <Circle size={10} className="shrink-0 opacity-60" />
                  )}
                  <span>{rule.label}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }
);

PasswordInput.displayName = 'PasswordInput';

