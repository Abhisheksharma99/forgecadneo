/**
 * Password strength indicator — shows live checklist of requirements
 * matching the backend's _validate_password_strength rules.
 */
import { Check, X } from 'lucide-react';

export interface PasswordRules {
  minLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasDigit: boolean;
  hasSpecial: boolean;
}

export function validatePassword(password: string): PasswordRules {
  return {
    minLength: password.length >= 8,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasDigit: /\d/.test(password),
    hasSpecial: /[!@#$%^&*()_+\-=\[\]{}|;:,.<>?/~`]/.test(password),
  };
}

export function isPasswordValid(password: string): boolean {
  const rules = validatePassword(password);
  return Object.values(rules).every(Boolean);
}

const ruleLabels: Record<keyof PasswordRules, string> = {
  minLength: '8+ characters',
  hasUppercase: 'Uppercase letter',
  hasLowercase: 'Lowercase letter',
  hasDigit: 'Number',
  hasSpecial: 'Special character (!@#$...)',
};

export function PasswordStrengthIndicator({ password }: { password: string }) {
  if (!password) return null;

  const rules = validatePassword(password);
  const passed = Object.values(rules).filter(Boolean).length;
  const total = Object.values(rules).length;

  // Bar color
  const ratio = passed / total;
  const barColor =
    ratio === 1
      ? 'bg-[var(--success)]'
      : ratio >= 0.6
        ? 'bg-amber-500'
        : 'bg-[var(--error)]';

  return (
    <div className="mt-2 space-y-2">
      {/* Strength bar */}
      <div className="flex items-center gap-1.5">
        {Array.from({ length: total }).map((_, i) => (
          <div
            key={i}
            className={`h-1 flex-1 rounded-full transition-colors ${
              i < passed ? barColor : 'bg-[var(--border-subtle)]'
            }`}
          />
        ))}
      </div>

      {/* Rules checklist */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
        {(Object.entries(rules) as [keyof PasswordRules, boolean][]).map(
          ([key, met]) => (
            <div key={key} className="flex items-center gap-1.5">
              {met ? (
                <Check className="w-3 h-3 text-[var(--success)] shrink-0" />
              ) : (
                <X className="w-3 h-3 text-[var(--text-subtle)] shrink-0" />
              )}
              <span
                className={`text-[10px] ${
                  met ? 'text-[var(--success)]' : 'text-[var(--text-subtle)]'
                }`}
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {ruleLabels[key]}
              </span>
            </div>
          ),
        )}
      </div>
    </div>
  );
}
