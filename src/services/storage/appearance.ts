/** Per-device look settings: text size and chat background picture. */
import { storageService } from './storageService';

export const FONT_SIZES = [
  { px: 14, name: 'کوچک' },
  { px: 16, name: 'معمولی' },
  { px: 18, name: 'بزرگ' },
  { px: 20, name: 'خیلی بزرگ' },
] as const;

export const getFontSize = () => storageService.getItem<number>('font_size', 16);
export const getChatBackground = () => storageService.getItem<string>('chat_background', '');

export function applyAppearance(): void {
  const root = document.documentElement;
  root.style.fontSize = `${getFontSize()}px`;
  const image = getChatBackground();
  if (image.startsWith('data:image/')) root.style.setProperty('--sh-chat-image', `url("${image}")`);
  else root.style.removeProperty('--sh-chat-image');
}

export function setFontSize(px: number): void {
  storageService.setItem('font_size', px);
  applyAppearance();
}

/** Returns false when the browser storage has no room for the picture. */
export function setChatBackground(dataUrl: string): boolean {
  const saved = dataUrl ? storageService.setItem('chat_background', dataUrl) : (storageService.removeItem('chat_background'), true);
  applyAppearance();
  return saved;
}

/** Shrinks a photo so it fits in browser storage. */
export async function toBackgroundDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.75);
}
