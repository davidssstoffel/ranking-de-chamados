import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { APP_NAME } from "@/config/defaults";
import { BOOT_SCRIPT } from "@/lib/compat/boot-script";
import { AppReady } from "@/components/system/AppReady";
import { ThemeSync } from "@/components/system/ThemeSync";
import { CloudSync } from "@/components/system/CloudSync";

export const metadata: Metadata = {
  title: APP_NAME,
  description: "Ranking de chamados e aniversários na tela de parede.",
  // Página de uso interno: não indexar em buscadores.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#080c18",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" data-theme="dark" suppressHydrationWarning>
      <head>
        {/* ES5 puro: roda mesmo se o bundle moderno falhar. Ver lib/compat/boot-script.ts */}
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body className="font-sans">
        <AppReady />
        <ThemeSync />
        <CloudSync />
        {children}
      </body>
    </html>
  );
}
