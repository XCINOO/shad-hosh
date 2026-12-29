import React, { useEffect, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { getDownloadUrl } from '@/services/files/fileClient';
import type { MessageAttachment } from '@/types/messaging.types';
import { formatFileSize } from '@/utils/format';
import { safeImageSrc } from '@/utils/safeUrl';

/**
 * Phase 3C attachment renderer for API mode. Signed URLs are fetched ON
 * DEMAND (short lifetime), never stored or embedded permanently. Images
 * resolve to a signed URL for inline preview; other kinds render a file
 * card whose click requests a fresh download authorization.
 */

interface Props {
  attachment: MessageAttachment;
  isOwn: boolean;
}

export const ApiAttachment: React.FC<Props> = ({ attachment: att, isOwn }) => {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  // Signed URLs live 5 minutes; a stale one surfaces as a broken <img>.
  // onError refetches a fresh authorization (bounded), then falls back to
  // the downloadable file card.
  const [urlAttempts, setUrlAttempts] = useState(0);

  const isImage = att.kind === 'image';

  // Images: resolve a signed URL on mount and on retry; failures degrade to
  // the file card instead of a permanently broken image.
  useEffect(() => {
    if (!isImage || imageUrl || imageFailed) return;
    let cancelled = false;
    getDownloadUrl(att.id, att.hasThumbnail ? 'thumbnail' : 'original')
      .then((res) => {
        if (!cancelled) setImageUrl(res.url);
      })
      .catch(() => {
        if (!cancelled) setImageFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [att.id, isImage, imageUrl, imageFailed, urlAttempts]);

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      // Always request a FRESH authorization — cached signed URLs expire.
      const res = await getDownloadUrl(att.id);
      window.open(res.url, '_blank', 'noopener,noreferrer');
    } catch {
      /* the bubble stays usable; the user can retry the click */
    } finally {
      setDownloading(false);
    }
  };

  const cardStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 10px',
    borderRadius: 'var(--sh-radius-xs)',
    backgroundColor: isOwn ? 'rgba(255,255,255,0.16)' : 'var(--sh-bg-subtle)',
    border: 'none',
    cursor: 'pointer',
    width: '100%',
    textAlign: 'start',
    font: 'inherit',
    color: 'inherit',
  };

  if (isImage && imageUrl && safeImageSrc(imageUrl)) {
    return (
      <button
        type="button"
        onClick={handleDownload}
        title="برای دانلود کلیک کنید"
        style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer' }}
      >
        <img
          src={safeImageSrc(imageUrl)}
          alt={att.name}
          loading="lazy"
          decoding="async"
          onError={() => {
            if (urlAttempts < 2) {
              setImageUrl(null);
              setUrlAttempts((n) => n + 1);
            } else {
              setImageFailed(true);
            }
          }}
          style={{
            maxWidth: 'min(280px, 100%)',
            maxHeight: 220,
            borderRadius: 'var(--sh-radius-sm)',
            objectFit: 'cover',
            display: 'block',
          }}
        />
      </button>
    );
  }

  return (
    <button type="button" onClick={handleDownload} disabled={downloading} style={cardStyle}>
      {isImage ? <Download size={18} /> : <FileText size={18} />}
      <div style={{ minWidth: 0, flex: 1 }}>
        <div
          className="ltr-inline"
          style={{
            fontSize: '12px',
            fontWeight: 600,
            maxWidth: 200,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {att.name}
        </div>
        <div style={{ fontSize: '11px', opacity: 0.8 }}>
          {formatFileSize(att.sizeBytes)}
          {downloading ? ' · در حال دریافت پیوند…' : ' · کلیک برای دانلود'}
        </div>
      </div>
    </button>
  );
};
