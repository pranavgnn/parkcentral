import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ParkCentral — Reserve parking before you arrive",
  description:
    "Find, soft-lock and check into app-allocated parking. Built for Smart India Hackathon.",
};

export const viewport: Viewport = {
  themeColor: "#2563eb",
  // The driver app is a full-height mobile layout; zooming breaks the map sheet.
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
