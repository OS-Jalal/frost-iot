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

1. محتوای `server/public` را در ریشه‌ی سایت بریزید.
2. پوشه‌های `app` و `bin` و فایل `config.php` را در پوشه‌ای به نام `frost-private` **بیرون از** `public_html` بگذارید.
3. `config.php`: مقدارهای `site_url`، `setup_key`، `bale_token` و `bot_code` را پر کنید.
4. بررسی هاست: `php frost-private/bin/install.php`
5. Cron هر دقیقه: `* * * * * php /home/USER/frost-private/bin/cron.php`
6. اولین مدیر را از صفحه‌ی سایت با `setup_key` بسازید، یا: `php frost-private/bin/user.php NAME admin`
7. بعد از اطمینان از نسخه‌ی جدید، Cron قدیمی ربات را حذف کنید و وبهوک را منتقل کنید:
   `php frost-private/bin/install.php --webhook --replace`

تا قبل از مرحله‌ی ۷، ربات قبلی دست‌نخورده کار می‌کند. مشترکان ربات باید دوباره `/start CODE` بزنند.
