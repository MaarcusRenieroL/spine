import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div className="footer-brand">
          <strong>Spine Personal Operating System</strong>
          <p>
            &copy; 2026 Spine · Self-hosted, offline-first. Product names and logos are trademarks
            of their owners.
          </p>
        </div>
        <div className="footer-links">
          <Link href="/">Overview</Link>
          <Link href="/features">Feature Matrix</Link>
          <Link href="/docs">Documentation</Link>
          <Link href="/roadmap">Roadmap</Link>
          <a href="https://github.com/MaarcusRenieroL/spine/releases/latest">Android APK</a>
          <a href="https://github.com/MaarcusRenieroL/spine">GitHub</a>
        </div>
      </div>
    </footer>
  );
}
