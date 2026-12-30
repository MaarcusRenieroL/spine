"use client";

import { motion } from "framer-motion";
import { ArrowUpRight, BookOpen, GitBranch, Table2 } from "lucide-react";
import Link from "next/link";

const HUB_ITEMS = [
  {
    href: "/features",
    kicker: "17 MODULES · 6 SURFACES",
    title: "Complete Feature Matrix",
    description:
      "Inspect every Platform Core, Domain Module, and Ecosystem Surface with honest shipped, partial, and deferred status.",
    cta: "Open Feature Matrix",
    Icon: Table2,
  },
  {
    href: "/docs",
    kicker: "12 CHAPTERS · 42 ENTITYSPECS",
    title: "System Documentation",
    description:
      "12-chapter reference: deployment modes, Argon2id + AES-256-GCM key hierarchy, SQLite WAL delta sync, Android enforcement, all 42 EntitySpecs, HTTP API v1, and self-hosting.",
    cta: "Read Documentation",
    Icon: BookOpen,
  },
  {
    href: "/roadmap",
    kicker: "SPINE-0.1.x → SPINE-3.2.x",
    title: "Release Roadmap",
    description:
      "Track granular SemVer milestones from the shipped Android v1.0.2 release through Web, Tauri Desktop, and opt-in AI.",
    cta: "View Roadmap",
    Icon: GitBranch,
  },
];

export function ResourcesHub() {
  return (
    <section className="section">
      <div className="container">
        <motion.div
          className="section-head"
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        >
          <span className="mono-kicker">05 · SPECIFICATIONS &amp; DOCUMENTATION</span>
          <h2 className="section-title">
            Every spec in the open.{" "}
            <span className="muted-inline">Clean URLs, zero marketing fluff.</span>
          </h2>
          <p className="section-lead">
            Explore the full 17-module capability matrix, technical architecture docs, and granular
            release roadmap directly from Spine&apos;s living documentation.
          </p>
        </motion.div>

        <div className="hub-grid" data-ui="resource-cards">
          {HUB_ITEMS.map((item, idx) => {
            const Icon = item.Icon;
            return (
              <motion.div
                key={item.href}
                transition={{ duration: 0.4, delay: idx * 0.06 }}
                whileHover={{ y: -3 }}
              >
                <Link href={item.href} className="hub-card">
                  <div className="hub-card__top">
                    <span className="hub-card__icon">
                      <Icon size={18} />
                    </span>
                    <span className="mono-kicker">{item.kicker}</span>
                  </div>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                  <span className="hub-card__cta">
                    {item.cta}
                    <ArrowUpRight size={15} />
                  </span>
                </Link>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
