import { useRef } from 'react';
import type { AttachmentKind, MessageAttachment } from '@/types/messaging.types';

interface UseMediaPickerOptions {
  maxSizeBytes?: number;
  onSelect: (attachments: MessageAttachment[]) => void;
  /** API mode: receives the raw File objects (server upload needs the bytes). */
  onRawFiles?: (files: File[]) => void;
  onError?: (message: string) => void;
}

/**
 * Mobile & Capacitor-compatible file/image picker abstraction.
 */
export function useMediaPicker({
  maxSizeBytes = 25 * 1024 * 1024,
  onSelect,
  onRawFiles,
  onError,
}: UseMediaPickerOptions) {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFiles = async (files: File[], kind: AttachmentKind) => {
    if (files.length === 0) return;

    // API mode: hand the raw bytes to the caller; the 300KB mock-image cap and
    // data-URL previews do not apply (server policy + signed URLs govern).
    if (onRawFiles) {
      const allowed = Array.from(files).filter((f) => {
        if (f.size > maxSizeBytes) {
          onError?.(`حجم فایل ${f.name} بیش از حد مجاز است.`);
          return false;
        }
        return true;
      });
      if (allowed.length > 0) onRawFiles(allowed);
      return;
    }

    const result: MessageAttachment[] = [];
    for (const file of Array.from(files)) {
      if (kind === 'image' && file.size > 300 * 1024) {
        onError?.(`حداکثر حجم تصویر ۳۰۰ کیلوبایت است: ${file.name}`);
        continue;
      }
      if (file.size > maxSizeBytes) {
        onError?.(`حجم فایل ${file.name} بیش از حد مجاز است.`);
        continue;
      }
      const previewUrl =
        kind === 'image' && file.type.startsWith('image/')
          ? await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.onerror = () => reject(new Error('خواندن تصویر ناموفق بود.'));
              reader.readAsDataURL(file);
            })
          : undefined;

      result.push({
        id: `att-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`,
        kind,
        name: file.name,
        sizeBytes: file.size,
        mimeType: file.type || 'application/octet-stream',
        previewUrl,
      });
    }

    if (result.length > 0) {
      onSelect(result);
    }
  };

  return {
    imageInputRef,
    fileInputRef,
    openImagePicker: () => imageInputRef.current?.click(),
    openFilePicker: () => fileInputRef.current?.click(),
    onImageInputChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      void handleFiles(Array.from(e.target.files ?? []), 'image');
      e.target.value = '';
    },
    onFileInputChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      void handleFiles(Array.from(e.target.files ?? []), 'file');
      e.target.value = '';
    },
  };
}
