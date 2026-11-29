import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SdC Tessera",
  description: "La community SdC Tessera",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="it">
      <body className="min-h-dvh bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
