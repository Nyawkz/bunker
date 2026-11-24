import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Shelter Sonara — Генераторы для игры «Бункер»",
  description: "Генератор персонажей и катастроф для игры «Бункер».",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ru"><body>{children}</body></html>;
}
