import type { Metadata } from "next";
import { Poppins, Righteous } from "next/font/google";
import { LanguageProvider } from "@/lib/i18n";
import "./globals.css";

const righteous = Righteous({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-heading",
});

const poppins = Poppins({
  weight: ["300", "400", "500", "600", "700"],
  subsets: ["latin"],
  variable: "--font-body",
});

export const metadata: Metadata = {
  title: "Karaoke Maker Studio — Chỉnh Tone YouTube & Xuất MP4",
  description:
    "Tải video karaoke YouTube, dò tông giọng qua Mic, chỉnh tone real-time, tách giọng AI và xuất MP4 chuẩn kênh cá nhân.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      className={`${righteous.variable} ${poppins.variable} dark h-full antialiased`}
    >
      <body className="min-h-full bg-[#0F0F23] text-[#F8FAFC] font-[family-name:var(--font-body)] selection:bg-[#22C55E]/30 selection:text-white">
        <LanguageProvider>{children}</LanguageProvider>
      </body>
    </html>
  );
}
