# انتشار فرانت‌اند شاد هوش

## با Docker
    docker build -t shadhosh-web .
    docker run -p 8080:80 -e BACKEND_URL=http://<backend-host>:8787 shadhosh-web

## بدون Docker
    cp .env.production.example .env.production
    npm ci && npm test && npm run build

پوشه `dist/` را روی وب‌سرور بگذارید. مسیرهای ناشناخته باید `index.html` را برگردانند
و `/api/*` باید (با حذف `/api`) به بک‌اند برود. نمونه: `deploy/nginx.conf`.

## پیش از انتشار
- HTTPS جلوی سرور فعال باشد؛ کوکی ورود در production فقط روی HTTPS کار می‌کند.
- بک‌اند: `NODE_ENV=production`، `ALLOWED_ORIGINS=https://<دامنه>`، کلیدهای Supabase، اجرای migrationها.
- بک‌اند: `TRUSTED_PROXIES` برابر IP پراکسی، تا محدودیت درخواست بر اساس IP واقعی کاربر باشد.
- معلم هوشمند: `AI_ENGINE_URL` و `AI_ENGINE_API_KEY` روی بک‌اند. اگر `AI_ENGINE_TIMEOUT_MS` را از ۴۵۰۰۰ بیشتر کنید،
  `timeoutMs` در `src/services/ai/apiAdapter.ts` را هم بیشتر کنید.
- فایل‌ها: `STORAGE_PROVIDER=r2` و تنظیم CORS باکت برای دامنه سایت.
