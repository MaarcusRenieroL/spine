"use client";

import { MotionConfig, motion } from "framer-motion";
import { Moon, Sun } from "lucide-react";
import { type ReactNode, createContext, useContext, useEffect, useState } from "react";
import { DEFAULT_THEME, SPINE_THEMES, type SpineTheme } from "../lib/themes";

interface ThemeContextValue {
  theme: SpineTheme;
  setThemeId: (id: string) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: DEFAULT_THEME,
  setThemeId: () => {},
});

export function useSpineTheme() {
  return useContext(ThemeContext);
}

function applyThemeVars(theme: SpineTheme) {
  const root = document.documentElement;
  root.style.setProperty("--bg", theme.bg);
  root.style.setProperty("--surface", theme.surface);
  root.style.setProperty("--surface-2", theme.surface2);
  root.style.setProperty("--ink", theme.ink);
  root.style.setProperty("--muted", theme.muted);
  root.style.setProperty("--border", theme.border);
  root.style.setProperty("--border-strong", theme.borderStrong);
  root.style.setProperty("--accent", theme.accent);
  root.style.setProperty("--accent-ink", theme.accentInk);
  root.style.setProperty("--color-scheme", theme.isDark ? "dark" : "light");
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [themeId, setThemeId] = useState<string>(DEFAULT_THEME.id);
  const theme = SPINE_THEMES.find((t) => t.id === themeId) ?? DEFAULT_THEME;

  useEffect(() => {
    applyThemeVars(theme);
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, setThemeId }}>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </ThemeContext.Provider>
  );
}

export function ThemeSwitcher({ compact = false }: { compact?: boolean }) {
  const { theme, setThemeId } = useSpineTheme();

  return (
    <div
      className={compact ? "theme-pills theme-pills--compact" : "theme-pills"}
      aria-label="Appearance"
    >
      {SPINE_THEMES.map((item) => {
        const active = item.id === theme.id;
        const Icon = item.isDark ? Moon : Sun;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            aria-label={`${item.name} theme`}
            title={`${item.name} theme`}
            onClick={() => setThemeId(item.id)}
            className={`theme-pill ${active ? "is-active" : ""}`}
          >
            {active && (
              <motion.span
                layoutId={compact ? "theme-pill-nav" : "theme-pill-hero"}
                className="theme-pill__bg"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
              />
            )}
            <Icon size={14} className="theme-pill__icon" aria-hidden="true" />
            {!compact && <span className="theme-pill__name">{item.name}</span>}
          </button>
        );
      })}
    </div>
  );
}
