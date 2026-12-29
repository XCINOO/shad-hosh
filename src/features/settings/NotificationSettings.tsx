import React from 'react';
import { useMessaging } from '@/app/providers/MessagingProvider';
import { MockNotice } from '@/components/common/MockNotice';
import type { NotificationItem } from '@/types/messaging.types';

const ROWS: { kind: NotificationItem['kind']; label: string; desc: string }[] = [
  { kind: 'message', label: 'پیام‌های جدید', desc: 'گفتگوهای مستقیم و گروه‌ها' },
  { kind: 'announcement', label: 'اطلاعیه کانال‌ها', desc: 'اطلاعیه‌های مدرسه، امتحانات و امور آموزشی' },
  { kind: 'role', label: 'نقش و دسترسی', desc: 'نتیجه درخواست نقش و تغییرات دسترسی' },
  { kind: 'system', label: 'پیام‌های سیستم', desc: 'خوش‌آمدگویی، تغییر رمز و سایر رویدادهای حساب' },
  { kind: 'education', label: 'امور آموزشی', desc: 'تکالیف، آزمون‌ها و منابع جدید کلاس' },
];

export const NotificationSettings: React.FC = () => {
  const { notificationPrefs, setNotificationPref } = useMessaging();
  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 'clamp(16px, 3vw, 28px)' }}>
      <div style={{ maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <section className="sh-card sh-card--padded">
          <h2 style={{ margin: '0 0 12px', fontSize: 'var(--sh-text-md)' }}>نوع اعلان‌هایی که می‌خواهید ببینید</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {ROWS.map(({ kind, label, desc }) => (
              <label
                key={kind}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '10px 12px',
                  borderRadius: 'var(--sh-radius-sm)',
                  backgroundColor: 'var(--sh-bg-subtle)',
                  cursor: 'pointer',
                }}
              >
                <span>
                  <strong style={{ display: 'block', fontSize: 'var(--sh-text-sm)' }}>{label}</strong>
                  <span style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>{desc}</span>
                </span>
                <input
                  type="checkbox"
                  checked={notificationPrefs[kind]}
                  onChange={(e) => setNotificationPref(kind, e.target.checked)}
                  style={{ width: 20, height: 20 }}
                />
              </label>
            ))}
          </div>
          <p style={{ margin: '12px 0 0', fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
            گفتگوهای بی‌صداشده هیچ اعلانی ایجاد نمی‌کنند. برای بی‌صدا کردن هر گفتگو از نوار بالای همان گفتگو استفاده کنید.
          </p>
        </section>
        <MockNotice title="اعلان‌ها فقط داخل برنامه نمایش داده می‌شوند">
          اعلان فشاری (Push)، پیامک و ایمیل در این نسخه وجود ندارد و با اتصال سرور واقعی اضافه می‌شود.
        </MockNotice>
      </div>
    </div>
  );
};
