import type { Metadata } from "next";
import { Inter, Noto_Sans_Devanagari, Noto_Serif_Devanagari, STIX_Two_Text } from "next/font/google";
import { connection } from "next/server";
import "katex/dist/katex.min.css";
import "./globals.css";
import { site } from "@/config/site";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const stix = STIX_Two_Text({ subsets: ["latin"], variable: "--font-stix", display: "swap" });
// Hindi, Sanskrit and Marathi (owner, 2026-12-26): not every computer has a Devanagari font. Fetched only by pages that
// show Devanagari letters, so nothing is preloaded.
const devaSans = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-deva-sans", display: "swap", preload: false });
const devaSerif = Noto_Serif_Devanagari({ subsets: ["devanagari"], variable: "--font-deva-serif", display: "swap", preload: false });

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: "owlrnd",
  description: "Short, paper-style practice exams that adapt to each result.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Render every page per request, so each response carries its own Content-Security-Policy nonce (middleware.ts).
  await connection();
  return (
    <html lang="en" className={`${inter.variable} ${stix.variable} ${devaSans.variable} ${devaSerif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
