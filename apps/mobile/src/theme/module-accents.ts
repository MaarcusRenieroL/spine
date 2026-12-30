export interface ModuleAccent {
  fg: string;
  bg: string;
  border: string;
}

const DARK_ACCENTS: Record<string, ModuleAccent> = {
  today: { fg: "#34D399", bg: "rgba(52, 211, 153, 0.14)", border: "rgba(52, 211, 153, 0.30)" },
  automations: {
    fg: "#A78BFA",
    bg: "rgba(167, 139, 250, 0.14)",
    border: "rgba(167, 139, 250, 0.30)",
  },
  "mac-pilot": {
    fg: "#38BDF8",
    bg: "rgba(56, 189, 248, 0.14)",
    border: "rgba(56, 189, 248, 0.30)",
  },
  vault: { fg: "#FBBF24", bg: "rgba(251, 191, 36, 0.14)", border: "rgba(251, 191, 36, 0.30)" },
  tasks: { fg: "#60A5FA", bg: "rgba(96, 165, 250, 0.14)", border: "rgba(96, 165, 250, 0.30)" },
  calendar: { fg: "#818CF8", bg: "rgba(129, 140, 248, 0.14)", border: "rgba(129, 140, 248, 0.30)" },
  goals: { fg: "#FB923C", bg: "rgba(251, 146, 60, 0.14)", border: "rgba(251, 146, 60, 0.30)" },
  habits: { fg: "#2DD4BF", bg: "rgba(45, 212, 191, 0.14)", border: "rgba(45, 212, 191, 0.30)" },
  finance: { fg: "#4ADE80", bg: "rgba(74, 222, 128, 0.14)", border: "rgba(74, 222, 128, 0.30)" },
  focus: { fg: "#F472B6", bg: "rgba(244, 114, 182, 0.14)", border: "rgba(244, 114, 182, 0.30)" },
  knowledge: {
    fg: "#C084FC",
    bg: "rgba(192, 132, 252, 0.14)",
    border: "rgba(192, 132, 252, 0.30)",
  },
  health: { fg: "#F87171", bg: "rgba(248, 113, 113, 0.14)", border: "rgba(248, 113, 113, 0.30)" },
  jobs: { fg: "#22D3EE", bg: "rgba(34, 211, 238, 0.14)", border: "rgba(34, 211, 238, 0.30)" },
  email: { fg: "#93C5FD", bg: "rgba(147, 197, 253, 0.14)", border: "rgba(147, 197, 253, 0.30)" },
  contacts: { fg: "#FDBA74", bg: "rgba(253, 186, 116, 0.14)", border: "rgba(253, 186, 116, 0.30)" },
  reviews: { fg: "#E879F9", bg: "rgba(232, 121, 249, 0.14)", border: "rgba(232, 121, 249, 0.30)" },
  settings: { fg: "#94A3B8", bg: "rgba(148, 163, 184, 0.14)", border: "rgba(148, 163, 184, 0.30)" },
};

const LIGHT_ACCENTS: Record<string, ModuleAccent> = {
  today: { fg: "#059669", bg: "rgba(5, 150, 105, 0.10)", border: "rgba(5, 150, 105, 0.24)" },
  automations: {
    fg: "#7C3AED",
    bg: "rgba(124, 58, 237, 0.10)",
    border: "rgba(124, 58, 237, 0.24)",
  },
  "mac-pilot": { fg: "#0284C7", bg: "rgba(2, 132, 199, 0.10)", border: "rgba(2, 132, 199, 0.24)" },
  vault: { fg: "#D97706", bg: "rgba(217, 119, 6, 0.10)", border: "rgba(217, 119, 6, 0.24)" },
  tasks: { fg: "#2563EB", bg: "rgba(37, 99, 235, 0.10)", border: "rgba(37, 99, 235, 0.24)" },
  calendar: { fg: "#4F46E5", bg: "rgba(79, 70, 229, 0.10)", border: "rgba(79, 70, 229, 0.24)" },
  goals: { fg: "#EA580C", bg: "rgba(234, 88, 12, 0.10)", border: "rgba(234, 88, 12, 0.24)" },
  habits: { fg: "#0D9488", bg: "rgba(13, 148, 136, 0.10)", border: "rgba(13, 148, 136, 0.24)" },
  finance: { fg: "#16A34A", bg: "rgba(22, 163, 74, 0.10)", border: "rgba(22, 163, 74, 0.24)" },
  focus: { fg: "#DB2777", bg: "rgba(219, 39, 119, 0.10)", border: "rgba(219, 39, 119, 0.24)" },
  knowledge: { fg: "#9333EA", bg: "rgba(147, 51, 234, 0.10)", border: "rgba(147, 51, 234, 0.24)" },
  health: { fg: "#DC2626", bg: "rgba(220, 38, 38, 0.10)", border: "rgba(220, 38, 38, 0.24)" },
  jobs: { fg: "#0891B2", bg: "rgba(8, 145, 178, 0.10)", border: "rgba(8, 145, 178, 0.24)" },
  email: { fg: "#1D4ED8", bg: "rgba(29, 78, 216, 0.10)", border: "rgba(29, 78, 216, 0.24)" },
  contacts: { fg: "#C2410C", bg: "rgba(194, 65, 12, 0.10)", border: "rgba(194, 65, 12, 0.24)" },
  reviews: { fg: "#A21CAF", bg: "rgba(162, 28, 175, 0.10)", border: "rgba(162, 28, 175, 0.24)" },
  settings: { fg: "#475569", bg: "rgba(71, 85, 105, 0.10)", border: "rgba(71, 85, 105, 0.24)" },
};

const FALLBACK_DARK: ModuleAccent = {
  fg: "#34D399",
  bg: "rgba(52, 211, 153, 0.14)",
  border: "rgba(52, 211, 153, 0.30)",
};
const FALLBACK_LIGHT: ModuleAccent = {
  fg: "#059669",
  bg: "rgba(5, 150, 105, 0.10)",
  border: "rgba(5, 150, 105, 0.24)",
};

export function getModuleAccent(moduleId: string, isDark: boolean): ModuleAccent {
  const table = isDark ? DARK_ACCENTS : LIGHT_ACCENTS;
  return table[moduleId] ?? (isDark ? FALLBACK_DARK : FALLBACK_LIGHT);
}
