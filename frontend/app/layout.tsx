import type { Metadata } from "next";
import Link from "next/link";
import InstanceFooter from "@/components/InstanceFooter";
import "./globals.css";

export const metadata: Metadata = {
  title: "Campus Lost & Found",
  description: "Laporkan dan temukan barang hilang di kampus.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className="h-full antialiased">
      <body className="flex min-h-full flex-col font-sans">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
            <Link
              href="/"
              className="rounded text-lg font-bold text-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
            >
              Campus Lost &amp; Found
            </Link>
          </div>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
        <InstanceFooter />
      </body>
    </html>
  );
}
