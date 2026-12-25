import type { ReactNode } from "react";
import { ThemeProvider } from "../components/theme-provider";
import "./landing.css";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <title>Spine: Self-Hosted Personal Operating System</title>
        <meta
          name="description"
          content="17 offline-first modules, zero-knowledge Argon2id Vault, INR integer paise ledger, and encrypted journal syncing to your own Postgres 16 server."
        />
        <meta property="og:type" content="website" />
        <meta property="og:title" content="Spine: Self-Hosted Personal Operating System" />
        <meta
          property="og:description"
          content="17 offline-first modules, zero-knowledge Argon2id Vault, INR integer paise ledger, and encrypted journal syncing to your own Postgres 16 server."
        />
        <meta property="og:image" content="share.jpg" />
        <meta name="twitter:card" content="summary_large_image" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <meta name="theme-color" content="#0A0A0A" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
