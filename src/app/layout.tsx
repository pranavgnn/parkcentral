import type { Metadata, Viewport } from "next";
import { Fira_Mono, Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";

// Goga is a licensed face; Space Grotesk is the substitute DESIGN.md names.
const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const firaMono = Fira_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-fira-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ParkCentral — Reserve parking before you arrive",
  description:
    "Find, soft-lock and check into app-allocated parking. Built for Smart India Hackathon.",
};

export const viewport: Viewport = {
  themeColor: "#000000",
  colorScheme: "dark",
  // The driver app is a full-height mobile layout; zooming breaks the map sheet.
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${spaceGrotesk.variable} ${firaMono.variable}`}
    >
      <body className="bg-void font-sans antialiased">{children}</body>
    </html>
  );
}
