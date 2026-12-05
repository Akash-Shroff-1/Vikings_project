import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { OpsProvider } from "@/context/OpsContext";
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
  title: "OkGhumo · Ganga Rapid Adventures",
  description: "Operator desk for Ganga Rapid Adventures, Rishikesh. Concept simulation with mock data.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="h-full">
        <OpsProvider>{children}</OpsProvider>
      </body>
    </html>
  );
}
