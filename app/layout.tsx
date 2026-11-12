import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const nunito = localFont({
  src: "./admin/_fonts/Nunito.ttf",
  variable: "--ft-body-font",
  weight: "200 1000",
  display: "swap",
  adjustFontFallback: false,
});

const fredoka = localFont({
  src: "./admin/_fonts/Fredoka.ttf",
  variable: "--ft-heading-font",
  weight: "300 700",
  display: "swap",
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: "FunTrip",
  description: "Hệ thống đặt vé xe khách FunTrip",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      className={`${nunito.variable} ${fredoka.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
