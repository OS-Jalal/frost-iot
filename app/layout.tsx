import "./globals.css";
export const metadata = {
  title: "فراست | دوقلوی دیجیتال یخچال",
  description: "داشبورد فارسی پایش دما و عملکرد یخچال‌های صنعتی",
  icons: { icon: "/favicon.svg" },
  manifest: "/manifest.webmanifest",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body>{children}</body>
    </html>
  );
}

import "./twin.css";
import "./lab.css";
import "./glass.css";
