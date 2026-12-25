# فراست ۲ — راه‌اندازی سرور

## اجرای محلی (PowerShell)

```powershell
Copy-Item server/config.example.php server/config.php
```

در `config.php` مقدار `setup_key` را (حداقل ۱۶ نویسه‌ی تصادفی) پر کنید.

```powershell
./server/dev.ps1 cron
```

```powershell
./server/dev.ps1 serve
```

```powershell
./server/dev.ps1 test
```

## ساخت فرانت

```powershell
npm run build:web
```

خروجی داخل `server/public` ساخته می‌شود (در git نیست)، پس قبل از آپلود یک بار اجرایش کنید.

## روی هاست (PHP 8.1 یا جدیدتر با pdo_sqlite، curl و gd)

بسته‌ی آپلود را با `./server/package.ps1` بسازید. خروجی در `outputs/frost-v2` است.

1. **اول از ریشه‌ی سایت فعلی یک نسخه‌ی پشتیبان بگیرید.**
2. `Private.zip` را در پوشه‌ی خانگی هاست (بیرون از `public_html` و ریشه‌ی همه‌ی دامنه‌ها) باز کنید. پوشه‌ی `frost-v2-private` ساخته می‌شود و به پوشه‌ی ربات قدیمی دست نمی‌زند.
3. در `frost-v2-private/config.php` مقدار `bale_token` را وارد کنید. `setup_key` و `bot_code` از قبل ساخته شده‌اند.
4. بررسی هاست: `php /home/USER/frost-v2-private/bin/install.php`
5. Cron هر دقیقه: `* * * * * php /home/USER/frost-v2-private/bin/cron.php`
6. `Web.zip` را در ریشه‌ی سایت باز کنید. از این لحظه سایت جدید جای قبلی را می‌گیرد.
7. سایت را باز کنید، «راه‌اندازی اولین مدیر» را بزنید و `setup_key` را وارد کنید. اولین کار همین باشد.
8. انتقال ربات: Cron قدیمی را حذف کنید، سپس `php /home/USER/frost-v2-private/bin/install.php --webhook --replace` و در ربات `/start CODE` (مقدار `bot_code`).

تا مرحله‌ی ۸ ربات قبلی کار می‌کند.

**به‌روزرسانی‌های بعدی:** `config.php` و پوشه‌ی `data` روی هاست را با فایل‌های بسته‌ی جدید جایگزین نکنید.
