import type { Metadata } from "next";
import { DocsView } from "../../components/docs-view";
import { Navbar } from "../../components/navbar";
import { SiteFooter } from "../../components/site-footer";

export const metadata: Metadata = {
  title: "Spine Documentation: System Architecture & Sync Protocol",
  description:
    "Technical documentation for Spine Personal OS: monorepo topology, Argon2id + AES-256-GCM key hierarchy, SQLite WAL delta sync, HTTP endpoints, and Docker self-hosting.",
};

export default function DocsPage() {
  return (
    <>
      <Navbar />
      <main id="top" className="subpage-main">
        <DocsView />
      </main>
      <SiteFooter />
    </>
  );
}
