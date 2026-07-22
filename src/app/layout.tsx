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
  title: "DcDB — Discord as a SQL Database",
  description:
    "Turn any Discord server into a fully queryable SQL database. Manage tables (channels), schemas, and rows (messages) with a beautiful web dashboard and TypeScript SDK.",
  keywords: ["discord", "database", "sql", "typescript", "serverless", "vercel"],
  openGraph: {
    title: "DcDB — Discord as a SQL Database",
    description: "Use a Discord server as a relational database with SQL-like queries.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
