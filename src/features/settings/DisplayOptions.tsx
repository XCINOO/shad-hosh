import React, { useState } from 'react';
import {
  FONT_SIZES,
  getChatBackground,
  getFontSize,
  setChatBackground,
  setFontSize,
  toBackgroundDataUrl,
} from '@/services/storage/appearance';

export const DisplayOptions: React.FC = () => {
  const [size, setSize] = useState(getFontSize);
  const [image, setImage] = useState(getChatBackground);
  const [error, setError] = useState('');

  const pick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const url = await toBackgroundDataUrl(file);
      if (!setChatBackground(url)) return setError('فضای ذخیرهٔ مرورگر کافی نیست. عکس کوچک‌تری انتخاب کنید.');
      setImage(url);
      setError('');
    } catch {
      setError('این فایل خوانده نشد. یک عکس JPG یا PNG انتخاب کنید.');
    }
  };

  return (
    <>
      <section className="sh-card sh-card--padded sci-option">
        <h2>اندازهٔ فونت</h2>
        <div className="sci-palettes">
          {FONT_SIZES.map((f) => (
            <button key={f.px} type="button" aria-pressed={size === f.px} onClick={() => { setFontSize(f.px); setSize(f.px); }}>
              {f.name}
            </button>
          ))}
        </div>
      </section>

      <section className="sh-card sh-card--padded sci-option">
        <h2>عکس پس‌زمینهٔ چت</h2>
        {image && <img src={image} alt="پس‌زمینهٔ فعلی چت" />}
        <div className="sci-palettes">
          <label className="sh-btn sh-btn--primary">
            انتخاب عکس
            <input type="file" accept="image/*" onChange={pick} className="sci-file" />
          </label>
          {image && (
            <button type="button" onClick={() => { setChatBackground(''); setImage(''); }}>
              حذف عکس
            </button>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
    </>
  );
};
