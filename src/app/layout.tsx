import type { Metadata } from "next";
import PwaManager from "@/components/pwa-manager";
import "./globals.css";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const metadata: Metadata = {
  title: "Shelter Sonara — Генераторы для игры «Бункер»",
  description: "Генератор персонажей и катастроф для игры «Бункер».",
  manifest: `${basePath}/manifest.json`,
  icons: {
    icon: [{ url: `${basePath}/icon.svg`, type: "image/svg+xml" }],
    apple: [{ url: `${basePath}/icon.svg`, type: "image/svg+xml" }],
  },
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Shelter Sonara" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ru"><body>{children}<PwaManager /></body></html>;
}
