const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit);
}

export function formatTimeFa(isoDate: string): string {
  try {
    const date = new Date(isoDate);
    return new Intl.DateTimeFormat('fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return '';
  }
}

export function formatDateFa(isoDate: string): string {
  try {
    const date = new Date(isoDate);
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  } catch {
    return isoDate;
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${toPersianDigits(bytes)} بایت`;
  if (bytes < 1024 * 1024) return `${toPersianDigits((bytes / 1024).toFixed(1))} کیلوبایت`;
  return `${toPersianDigits((bytes / (1024 * 1024)).toFixed(1))} مگابایت`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return 'ش';
  if (parts.length === 1) return parts[0]?.slice(0, 2) ?? 'ش';
  return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`;
}

/**
 * Canonical form for Persian-friendly search: unifies Arabic/Persian letter variants (ي/ی, ك/ک),
 * strips ZWNJ and diacritics, maps Persian/Arabic digits to ASCII and lower-cases.
 */
export function normalizeSearch(input: string): string {
  return input
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[‌‍ً-ٰٟ]/g, '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .toLowerCase()
    .trim();
}

/** A short excerpt of `text` around the first occurrence of `query` (both compared in normalized form). */
export function excerptAround(text: string, query: string, radius = 40): string {
  const flat = text.replace(/\s+/g, ' ');
  const idx = normalizeSearch(flat).indexOf(normalizeSearch(query));
  if (idx < 0) return flat.slice(0, radius * 2);
  const start = Math.max(0, idx - radius);
  return `${start > 0 ? '…' : ''}${flat.slice(start, idx + query.length + radius)}${idx + query.length + radius < flat.length ? '…' : ''}`;
}
