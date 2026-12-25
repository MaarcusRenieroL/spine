"use client";

import { motion } from "framer-motion";
import { ArrowDown, Download } from "lucide-react";

export function HeroActions() {
  const scrollToArchitecture = () => {
    document.getElementById("architecture")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="hero-actions">
      <motion.a
        whileHover={{ y: -2 }}
        whileTap={{ scale: 0.98 }}
        href="https://github.com/MaarcusRenieroL/spine/releases/latest"
        className="btn btn-primary"
      >
        <Download size={16} />
        Download Android APK
      </motion.a>
      <motion.button
        type="button"
        whileHover={{ y: -2 }}
        whileTap={{ scale: 0.98 }}
        onClick={scrollToArchitecture}
        className="btn btn-secondary"
      >
        Explore Sync Playground
        <ArrowDown size={15} />
      </motion.button>
    </div>
  );
}
