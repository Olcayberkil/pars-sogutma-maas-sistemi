import type { Metadata } from "next";
import { Plus_Jakarta_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import "./pars-ui.css";
import "./appearance.css";
import "./theme-pro-max.css";
import AppThemeProvider from "@/components/app-theme-provider";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin", "latin-ext"],
  variable: "--font-pars-sans",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  variable: "--font-pars-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Pars Soğutma · Personel ve Maaş",
  description: "Pars Soğutma personel, maaş, mesai, avans, tam ve kısmi ödeme takibi; devamsızlık kesintileri, aylık bakiyeler, Excel ve PDF raporları.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr" suppressHydrationWarning className={`${plusJakartaSans.variable} ${ibmPlexMono.variable}`}>
      <body className="antialiased"><AppThemeProvider>{children}</AppThemeProvider></body>
    </html>
  );
}
