import type { Metadata } from "next";
import { Archivo, JetBrains_Mono, Newsreader } from "next/font/google";
import { SiteHeader } from "@/components/site-header";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

/** Archivo (with its width axis) for everything the system writes; Newsreader for users' own words. */
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], axes: ["wdth"] });
const newsreader = Newsreader({ variable: "--font-newsreader", subsets: ["latin"], style: ["italic", "normal"] });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: {
    default: "Groww Weekly Pulse",
    template: "%s · Groww Weekly Pulse",
  },
  description:
    "Weekly AI agents that turn Groww app reviews into a product pulse and a sourced fee explainer, and a person approves before anything is saved.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${archivo.variable} ${newsreader.variable} ${jetbrains.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-canvas text-ink">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:ring-2 focus:ring-ring"
        >
          Skip to content
        </a>
        <div className="sticky top-0 z-40 bg-canvas/90 backdrop-blur-md">
          <SiteHeader />
        </div>
        <main id="main" className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-8 sm:px-8">
          {children}
        </main>
        <footer>
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-5 text-xs text-slate-500 sm:px-8">
            <p>Groww Weekly Pulse, built from public app-store reviews.</p>
            <p>
              Built by{" "}
              <a href="https://www.linkedin.com/in/ritwijn/" target="_blank" rel="noreferrer" className="font-semibold text-agent-deep hover:underline">
                Ritwij
              </a>
            </p>
          </div>
        </footer>
        <Toaster />
      </body>
    </html>
  );
}
