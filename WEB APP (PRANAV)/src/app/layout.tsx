import type { Metadata } from "next";
import { Archivo, Geist_Mono } from "next/font/google";
import "lenis/dist/lenis.css";
import "./globals.css";

// Unified geometric grotesque across the marketing site, iOS app, and dashboard
const archivo = Archivo({
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-archivo",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "PyroBot — Kitchen safety robot for restaurants",
    template: "%s · PyroBot",
  },
  description:
    "PyroBot watches your kitchen for small pan fires, lays a fire blanket over them on its own, and keeps your supervisor and chefs in the loop.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${archivo.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* Marks JS as available so entrance animations can start hidden */}
        <script
          dangerouslySetInnerHTML={{
            __html: "document.documentElement.classList.add('js')",
          }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-paper text-ink">{children}</body>
    </html>
  );
}
