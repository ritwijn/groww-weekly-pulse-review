import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { StatusStrip } from "@/components/status-strip";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"], weight: ["600", "700"] });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: {
    default: "Groww Weekly Pulse",
    template: "%s · Groww Weekly Pulse",
  },
  description:
    "Weekly AI agents that turn Groww app reviews into a product pulse and a sourced fee explainer, with human-approved MCP actions.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${jakarta.variable} ${jetbrains.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-canvas text-ink">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:ring-2 focus:ring-ring"
        >
          Skip to content
        </a>
        <div className="sticky top-0 z-40 border-b border-line bg-white/95 shadow-[0_1px_8px_rgba(0,0,0,0.04)] backdrop-blur-md">
          <Suspense fallback={<div className="h-7 border-b border-indigo-100 bg-indigo-50/60" />}>
            <StatusStrip />
          </Suspense>
          <SiteHeader />
        </div>
        <main id="main" className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-8 sm:px-8">
          {children}
        </main>
        <footer className="border-t border-line bg-white">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-5 text-xs text-slate-500 sm:px-8">
            <p>Groww Weekly Pulse &amp; Fee Clarifier · educational project using public app-store reviews.</p>
            <p className="flex gap-4">
              <span>Human approval before every MCP action</span>
              <span>No email is ever sent</span>
            </p>
          </div>
        </footer>
        <Toaster />
      </body>
    </html>
  );
}
