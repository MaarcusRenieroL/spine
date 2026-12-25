"use client";

import { AnimatePresence, motion, useScroll, useSpring } from "framer-motion";
import { ArrowUpRight, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ThemeSwitcher } from "./theme-provider";

const NAV_LINKS = [
  { href: "/", label: "Overview" },
  { href: "/features", label: "Feature Matrix" },
  { href: "/docs", label: "Docs" },
  { href: "/roadmap", label: "Roadmap" },
];

function isRouteActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname === `${href}/` || pathname.startsWith(`${href}/`);
}

export function Navbar() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname() || "/";
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 260, damping: 32, restDelta: 0.001 });

  return (
    <header className="nav-header">
      <div className="container nav-inner">
        <Link href="/" className="nav-brand">
          <span className="nav-brand__badge" aria-hidden="true">
            S
          </span>
          <span className="nav-brand__name">Spine</span>
          <span className="nav-brand__ver">v1.0.0</span>
        </Link>

        <nav className="nav-links" aria-label="Primary navigation">
          {NAV_LINKS.map((link) => {
            const active = isRouteActive(pathname, link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`nav-link ${active ? "is-active" : ""}`}
              >
                <span>{link.label}</span>
                {active && (
                  <motion.span
                    layoutId="nav-active"
                    className="nav-link__indicator"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="nav-right">
          <div className="nav-themes-desktop">
            <ThemeSwitcher compact />
          </div>
          <a
            href="https://github.com/MaarcusRenieroL/spine/releases/latest"
            className="btn btn-primary btn-sm"
          >
            Download APK
            <ArrowUpRight size={15} />
          </a>
          <button
            type="button"
            className="nav-menu-btn"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      <motion.div className="nav-progress" style={{ scaleX }} aria-hidden="true" />

      <AnimatePresence>
        {open && (
          <motion.div
            className="nav-drawer"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="container nav-drawer__inner">
              <div className="nav-drawer__links">
                {NAV_LINKS.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="nav-drawer__link"
                    onClick={() => setOpen(false)}
                  >
                    {link.label}
                  </Link>
                ))}
              </div>
              <div className="nav-drawer__themes">
                <span className="mono-kicker">Appearance</span>
                <ThemeSwitcher />
              </div>
              <a
                href="https://github.com/MaarcusRenieroL/spine/releases/latest"
                className="btn btn-primary btn-full"
                onClick={() => setOpen(false)}
              >
                Download Android APK (78 MB)
                <ArrowUpRight size={16} />
              </a>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
