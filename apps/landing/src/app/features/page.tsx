import type { Metadata } from "next";
import { FeatureMatrixView } from "../../components/feature-matrix-view";
import { Navbar } from "../../components/navbar";
import { SiteFooter } from "../../components/site-footer";

export const metadata: Metadata = {
  title: "Spine Feature Matrix: 17 Modules & Ecosystem Surfaces",
  description:
    "Interactive module-by-module feature matrix for Spine Personal OS, covering Platform Core, 17 domain modules, and planned Web/Desktop/AI surfaces.",
};

export default function FeaturesPage() {
  return (
    <>
      <Navbar />
      <main id="top" className="subpage-main">
        <FeatureMatrixView />
      </main>
      <SiteFooter />
    </>
  );
}
