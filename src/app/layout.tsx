import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Legiit Outliers — Discover Breakout Posts on X in Any Niche",
  description:
    "Find exceptionally high-performing posts on X from smaller creators in any niche, topic, or creator profile — backed by real views, bookmarks, likes, and follower counts.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-white text-[#0F172A] antialiased">{children}</body>
    </html>
  );
}
