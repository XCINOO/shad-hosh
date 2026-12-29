export function isValidUsername(username: string): boolean {
  return /^[a-zA-Z][a-zA-Z0-9_]{3,24}$/.test(username.trim());
}

export function isValidIranianNationalId(code: string): boolean {
  const normalized = normalizeDigits(code).trim();
  if (!/^\d{10}$/.test(normalized)) return false;
  if (/^(\d)\1{9}$/.test(normalized)) return false;

  const check = Number(normalized[9]);
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(normalized[i]) * (10 - i);
  }
  const remainder = sum % 11;
  return remainder < 2 ? check === remainder : check === 11 - remainder;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function isValidPhoneNumber(phone: string): boolean {
  return normalizePhone(phone) !== '';
}

/** Minimum rule shared with the future backend: 8+ characters, at least one letter and one digit. */
export function isValidPassword(password: string): boolean {
  return password.length >= 8 && password.length <= 128 && /\p{L}/u.test(password) && /\d/.test(password);
}

export function isValidDisplayName(name: string): boolean {
  const n = name.trim();
  return n.length >= 2 && n.length <= 40;
}

export function isValidOtpCode(code: string): boolean {
  return /^\d{6}$/.test(normalizeDigits(code).trim());
}

/** Converts Persian (۰-۹) and Arabic-Indic (٠-٩) digits to ASCII so pasted/typed Persian digits validate. */
export function normalizeDigits(input: string): string {
  return input
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

/** Canonical Iranian mobile format: 09xxxxxxxxx. Returns '' when invalid. */
export function normalizePhone(phone: string): string {
  const n = normalizeDigits(phone).trim().replace(/[\s-]/g, '');
  const m = /^(?:\+98|0098|0)?(9\d{9})$/.exec(n);
  return m ? `0${m[1]}` : '';
}

export function maskEmail(email: string): string {
  const [name = '', domain = ''] = email.split('@');
  return `${name.slice(0, 2)}${'•'.repeat(Math.max(1, name.length - 2))}@${domain}`;
}

export function maskPhone(phone: string): string {
  return phone.length >= 7 ? `${phone.slice(0, 4)}•••${phone.slice(-2)}` : '•••';
}
