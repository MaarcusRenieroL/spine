import { FaqSection } from "../components/faq-section";
import { HeroActions } from "../components/hero-actions";
import { HeroPhoneSim } from "../components/hero-phone-sim";
import { InstallTerminal } from "../components/install-terminal";
import { InteractiveArchitecture } from "../components/interactive-architecture";
import { ModulesExplorer } from "../components/modules-explorer";
import { Navbar } from "../components/navbar";
import { ResourcesHub } from "../components/resources-hub";
import { SiteFooter } from "../components/site-footer";
import { ThemeSwitcher } from "../components/theme-provider";
import { VaultAndFocus } from "../components/vault-and-focus";

export default function LandingPage() {
  return (
    <>
      <Navbar />

      <main id="top">
        <section id="simulator" className="hero-section">
          <div className="hero-bg-grid" aria-hidden="true" />
          <div className="container hero-grid">
            <div className="hero-copy">
              <div className="hero-pill">
                <span className="hero-pill__dot" aria-hidden="true" />
                <span>Spine v1.0.0 (build 18) · Android &amp; Postgres 16</span>
              </div>

              <h1 className="hero-title">
                Your personal OS.{" "}
                <span className="muted-inline">Offline-first, zero-knowledge, self-hosted.</span>
              </h1>

              <p className="hero-lead">
                17 integrated modules in one 78 MB Android app: Universal Inbox, INR integer paise
                ledger, Argon2id Vault, encrypted journal, and strict Focus gates synced to your own
                Postgres 16 server.
              </p>

              <HeroActions />

              <div className="hero-theme-studio">
                <span className="mono-kicker">APPEARANCE · DARK &amp; LIGHT</span>
                <ThemeSwitcher />
              </div>

              <div className="hero-metrics">
                <div className="hero-metric">
                  <strong className="tabular-nums">0 ms</strong>
                  <span>SQLite WAL offline</span>
                </div>
                <div className="hero-metric">
                  <strong className="tabular-nums">17</strong>
                  <span>Unified OS modules</span>
                </div>
                <div className="hero-metric">
                  <strong className="tabular-nums">78 MB</strong>
                  <span>Standalone Android APK</span>
                </div>
              </div>
            </div>

            <HeroPhoneSim />
          </div>
        </section>

        <InteractiveArchitecture />
        <VaultAndFocus />
        <ModulesExplorer />
        <InstallTerminal />
        <ResourcesHub />
        <FaqSection />
      </main>

      <SiteFooter />
    </>
  );
}
