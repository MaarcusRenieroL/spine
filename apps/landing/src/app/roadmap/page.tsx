import type { Metadata } from "next";
import { Navbar } from "../../components/navbar";
import { RoadmapView } from "../../components/roadmap-view";
import { SiteFooter } from "../../components/site-footer";

export const metadata: Metadata = {
  title: "Spine Roadmap: SPINE-0.1.x to SPINE-3.2.x Milestones",
  description:
    "Granular SemVer release roadmap for Spine Personal OS, from shipped Android v1.0.0 and OS-level enforcement to Web, Tauri Desktop, and opt-in AI.",
};

export default function RoadmapPage() {
  return (
    <>
      <Navbar />
      <main id="top" className="subpage-main">
        <RoadmapView />
      </main>
      <SiteFooter />
    </>
  );
}
