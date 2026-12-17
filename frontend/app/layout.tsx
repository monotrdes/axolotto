import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import AppProviders from "@/components/AppProviders";

const inter = localFont({ src: "../public/festival/inter.woff2", weight: "100 900" });

export const metadata: Metadata = {
  title: "Axolotto",
  description: "Adopta un Axolotito, domina tus tablas y conquista una aventura de Lotería.",
  icons: {
    icon: "/icon.svg",
    shortcut: "/icon.svg",
    apple: "/icon.svg",
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#DF005D',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className={inter.className}>
        <link rel="stylesheet" href="/brand/identity-carta01.css" />
        <link rel="stylesheet" href="/brand/coleccion-lunar.css" />
        <AppProviders>
          {children}
        </AppProviders>
      </body>
    </html>
  );
}
