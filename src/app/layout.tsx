import type { Metadata } from "next";
import { IBM_Plex_Sans_Arabic, Inter } from "next/font/google";
import { LocaleProvider } from "@/components/LocaleProvider";
import "./globals.css";

const ibmArabic = IBM_Plex_Sans_Arabic({ subsets: ["arabic"], weight: ["400", "500", "600", "700"], variable: "--font-arabic" });
const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: "Luqma operation | لقمة - عمليات التشغيل",
  description: "Bilingual Multi-Tenant Restaurant Operations Management Platform",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={`${ibmArabic.variable} ${inter.variable}`}>
      <body className="font-arabic antialiased bg-[#F8FAFC] text-[#091E36]">
        <LocaleProvider>{children}</LocaleProvider>
      </body>
    </html>
  );
}
