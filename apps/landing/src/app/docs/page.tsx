import type { Metadata } from "next";
import { DocsView } from "../../components/docs-view";
import { Navbar } from "../../components/navbar";
import { SiteFooter } from "../../components/site-footer";
import "./docs.css";

export const metadata: Metadata = {
  title: "Spine Documentation: System Architecture, Schema & Sync Reference",
  description:
    "12-chapter technical reference for Spine Personal OS: quick starts, Argon2id + AES-256-GCM key hierarchy, SQLite WAL delta sync, Android OS enforcement, all 42 EntitySpecs, HTTP API v1, and self-hosting.",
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
