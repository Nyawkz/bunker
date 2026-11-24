import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Shelter Sonara — Генератор персонажей",
  description: "Создай уникального персонажа для игры «Бункер».",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ru"><body>{children}</body></html>;
}
