export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  hint: string;
}

export interface PasswordRuleCheck {
  id: 'length' | 'upper' | 'lower' | 'number' | 'symbol' | 'pattern';
  label: string;
  met: boolean;
}

export interface PasswordValidationResult {
  valid: boolean;
  error: string | null;
  checks: PasswordRuleCheck[];
}

export interface AgeCheckResult {
  valid: boolean;
  age: number;
  isUnder13: boolean;
  isAdult: boolean;
  reason?: string;
}

export interface CountryPrefix {
  code: string;
  name: string;
  flag: string;
  example: string;
}

const COMMON_WEAK_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  'passw0rd',
  'p@ssword',
  'p@ssw0rd',
  'qwerty',
  'qwerty123',
  'qwertyuiop',
  '12345678',
  '123456789',
  '1234567890',
  'abcdefgh',
  'admin123',
  'letmein1',
  'welcome1',
  'iloveyou',
  'sunshine',
  'football',
  'monkey123',
  'kenya123',
  'nairobi1',
  'theophilux',
  'changeme',
  'secret123',
]);

const SEQUENTIAL_PATTERNS = [
  '01234',
  '12345',
  '23456',
  '34567',
  '45678',
  '56789',
  '98765',
  '87654',
  '76543',
  '65432',
  '54321',
  'abcde',
  'bcdef',
  'cdefg',
  'qwerty',
  'asdfgh',
  'zxcvbn',
];

export const COUNTRY_PREFIXES: CountryPrefix[] = [
  { code: '+254', name: 'Kenya', flag: '🇰🇪', example: '0712 345 678' },
  { code: '+255', name: 'Tanzania', flag: '🇹🇿', example: '0712 345 678' },
  { code: '+256', name: 'Uganda', flag: '🇺🇬', example: '0712 345 678' },
  { code: '+250', name: 'Rwanda', flag: '🇷🇼', example: '0782 345 678' },
  { code: '+44', name: 'United Kingdom', flag: '🇬🇧', example: '7700 900123' },
  { code: '+1', name: 'USA / Canada', flag: '🇺🇸', example: '555 234 5678' },
];

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function validateStrongPassword(
  password: string,
  context?: { email?: string; username?: string }
): PasswordValidationResult {
  const lower = password.toLowerCase();
  const hasLength = password.length >= 10;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9\s]/.test(password);

  const hasRepeat = /(.)\1{3,}/.test(password);
  const hasSequence = SEQUENTIAL_PATTERNS.some((seq) => lower.includes(seq));
  const isCommon = COMMON_WEAK_PASSWORDS.has(lower.replace(/[^a-z0-9@]/g, '')) || COMMON_WEAK_PASSWORDS.has(lower);

  const emailLocal = context?.email?.split('@')[0]?.trim().toLowerCase() ?? '';
  const usernameClean = context?.username?.trim().toLowerCase() ?? '';
  const containsPersonal =
    (emailLocal.length >= 3 && lower.includes(emailLocal)) ||
    (usernameClean.length >= 3 && lower.includes(usernameClean));

  const noWeakPattern =
    password.length > 0 && !hasRepeat && !hasSequence && !isCommon && !containsPersonal;

  const checks: PasswordRuleCheck[] = [
    { id: 'length', label: '10+ characters', met: hasLength },
    { id: 'upper', label: 'Uppercase letter (A-Z)', met: hasUpper },
    { id: 'lower', label: 'Lowercase letter (a-z)', met: hasLower },
    { id: 'number', label: 'Number (0-9)', met: hasNumber },
    { id: 'symbol', label: 'Symbol (!@#$...)', met: hasSymbol },
    { id: 'pattern', label: 'No common words, repeats, or username', met: noWeakPattern },
  ];

  let error: string | null = null;
  if (!hasLength) {
    error = 'Password must be at least 10 characters long';
  } else if (!hasUpper) {
    error = 'Add at least one uppercase letter (A-Z)';
  } else if (!hasLower) {
    error = 'Add at least one lowercase letter (a-z)';
  } else if (!hasNumber) {
    error = 'Add at least one number (0-9)';
  } else if (!hasSymbol) {
    error = 'Add at least one special symbol (e.g. ! @ # $ % & *)';
  } else if (isCommon) {
    error = 'That password is too common — pick something more unique';
  } else if (hasRepeat) {
    error = 'Avoid repeating the same character 4 or more times in a row';
  } else if (hasSequence) {
    error = 'Avoid easy sequences like 12345, abcde, or qwerty';
  } else if (containsPersonal) {
    error = 'Do not include your email name or username inside your password';
  }

  return {
    valid: error === null,
    error,
    checks,
  };
}

export function generateStrongPassword(length = 16): string {
  const uppers = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lowers = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*?-_+=';
  const all = `${uppers}${lowers}${digits}${symbols}`;

  const randomIndex = (max: number) => {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] % max;
  };

  const chars: string[] = [
    uppers[randomIndex(uppers.length)],
    lowers[randomIndex(lowers.length)],
    digits[randomIndex(digits.length)],
    symbols[randomIndex(symbols.length)],
  ];

  const targetLen = Math.max(12, length);
  while (chars.length < targetLen) {
    chars.push(all[randomIndex(all.length)]);
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function evaluatePasswordStrength(password: string): PasswordStrength {
  if (!password) {
    return { score: 0, label: 'Too short', hint: 'Use 10+ chars with Aa, 0-9 & symbol' };
  }

  const check = validateStrongPassword(password);
  const metCount = check.checks.filter((c) => c.met).length;

  if (password.length < 10 || metCount <= 2) {
    return { score: 1, label: 'Weak', hint: check.error || 'Add more length and variety' };
  }
  if (!check.valid) {
    return { score: 2, label: 'Almost strong', hint: check.error || 'Meet all rules below' };
  }
  if (password.length >= 14) {
    return { score: 4, label: 'Unbreakable', hint: 'Top-tier security' };
  }
  return { score: 3, label: 'Strong', hint: 'Meets all security rules' };
}

export function validateUsername(username: string): string | null {
  const value = username.trim();
  if (!value) return 'Pick a username so friends can find you';
  if (value.length < 3) return 'Username needs at least 3 characters';
  if (value.length > 20) return 'Keep it 20 characters or under';
  if (!/^[a-z0-9_.]+$/.test(value)) {
    return 'Use only lowercase letters, numbers, underscores (_) or dots (.)';
  }
  return null;
}

export function calculateAgeFromDob(dobString: string): AgeCheckResult {
  const trimmed = dobString.trim();
  if (!trimmed || !/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return { valid: false, age: 0, isUnder13: false, isAdult: false, reason: 'Enter a valid date (YYYY-MM-DD)' };
  }

  const [year, month, day] = trimmed.split('-').map(Number);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return { valid: false, age: 0, isUnder13: false, isAdult: false, reason: 'Enter a real calendar date' };
  }

  const birthDate = new Date(year, month - 1, day);
  // Reject rolled calendar dates like Feb 30 -> Mar 2
  if (
    birthDate.getFullYear() !== year ||
    birthDate.getMonth() !== month - 1 ||
    birthDate.getDate() !== day
  ) {
    return { valid: false, age: 0, isUnder13: false, isAdult: false, reason: 'That calendar date does not exist' };
  }

  const today = new Date();
  const todayLocal = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  if (birthDate > todayLocal) {
    return { valid: false, age: 0, isUnder13: false, isAdult: false, reason: 'Birth date cannot be in the future' };
  }
  if (year < 1905) {
    return { valid: false, age: 0, isUnder13: false, isAdult: false, reason: 'Enter a realistic birth year' };
  }

  let age = todayLocal.getFullYear() - birthDate.getFullYear();
  const monthDiff = todayLocal.getMonth() - birthDate.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && todayLocal.getDate() < birthDate.getDate())) {
    age -= 1;
  }

  if (age > 120) {
    return { valid: false, age: 0, isUnder13: false, isAdult: false, reason: 'Enter a realistic birth date' };
  }

  return {
    valid: true,
    age,
    isUnder13: age < 13,
    isAdult: age >= 18,
  };
}

export function normalizePhoneNumber(
  rawInput: string,
  countryCode: string = '+254'
): { normalized: string; valid: boolean; error?: string } {
  const cleaned = rawInput.replace(/[\s\-()]/g, '').trim();
  if (!cleaned) {
    return { normalized: '', valid: false, error: 'Please enter a phone number' };
  }

  const digitsOnly = cleaned.replace(/^\+/, '');
  if (!/^\d+$/.test(digitsOnly)) {
    return { normalized: '', valid: false, error: 'Phone number should only contain digits' };
  }

  const prefixDigits = countryCode.replace(/^\+/, '');

  if (countryCode === '+254') {
    let local = digitsOnly;
    if (local.startsWith('254')) {
      local = local.slice(3);
    } else if (local.startsWith('0')) {
      local = local.slice(1);
    }

    if (!/^[17]\d{8}$/.test(local)) {
      return {
        normalized: '',
        valid: false,
        error: 'Enter a valid Kenyan number (e.g. 0712 345 678 or 0112 345 678)',
      };
    }

    return {
      normalized: `+254${local}`,
      valid: true,
    };
  }

  // Generic normalization for other supported country codes
  let local = digitsOnly;
  if (local.startsWith(prefixDigits)) {
    local = local.slice(prefixDigits.length);
  } else if (local.startsWith('0')) {
    local = local.slice(1);
  }

  if (local.length < 7 || local.length > 12) {
    return {
      normalized: '',
      valid: false,
      error: `Enter a valid phone number for ${countryCode}`,
    };
  }

  return {
    normalized: `${countryCode}${local}`,
    valid: true,
  };
}

export function getFriendlyAuthError(err: unknown): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message: unknown }).message)
        : '';

  const lower = message.toLowerCase();

  if (lower.includes('already registered') || lower.includes('user already exists')) {
    return 'Looks like an account with that email already exists. Try logging in instead!';
  }
  if (lower.includes('invalid login credentials')) {
    return 'Wrong email or password. Double-check and try again!';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please check your inbox and confirm your email first before logging in.';
  }
  if (lower.includes('password') && (lower.includes('weak') || lower.includes('least'))) {
    return 'Your password is a little too weak. Try at least 8 characters with numbers or symbols.';
  }
  if (lower.includes('username') || lower.includes('duplicate key') || lower.includes('unique')) {
    return 'That username was just grabbed by someone else! Try another one.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Slow down a sec! Too many tries — wait a moment and try again.';
  }
  if (
    lower.includes('fetch') ||
    lower.includes('network') ||
    lower.includes('failed to fetch') ||
    lower.includes('connection')
  ) {
    return 'Cannot reach the server right now. Check your internet connection and try again.';
  }
  if (lower.includes('invalid api key') || lower.includes('apikey')) {
    return 'Supabase is not connected yet. Check your Project URL and anon key in src/lib/supabase.ts.';
  }
  if (lower.includes('row-level security')) {
    return 'Account setup could not finish saving your profile. Please try again or contact support.';
  }

  return 'Something went wrong on our side. Please try again in a moment!';
}
