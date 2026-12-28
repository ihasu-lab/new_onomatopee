import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "新しいオノマトペ「ぐにっぺ」",
  description:
    "音象徴パラメータと文字の「こね」操作で、新しいオノマトペをSVG図形と合成音でつくるブーバ・キキラボ。",
  openGraph: {
    title: "新しいオノマトペ「ぐにっぺ」",
    description:
      "音象徴パラメータと文字の「こね」操作で、新しいオノマトペをSVG図形と合成音でつくるブーバ・キキラボ。",
    type: "website",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ja"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
