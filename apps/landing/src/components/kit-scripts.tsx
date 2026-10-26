"use client";

import { useEffect } from "react";

declare global {
  interface Window {
    __spineKitLoaded?: boolean;
  }
}

export function KitScripts() {
  useEffect(() => {
    if (window.__spineKitLoaded) return;
    window.__spineKitLoaded = true;

    const loadModule = (url: string): Promise<unknown> => import(/* webpackIgnore: true */ url);

    async function loadKit() {
      await loadModule("/assets/system.js");
      await loadModule("/assets/motion/motion.js");
      await loadModule("/assets/layout/layout.js");
    }

    void loadKit();
  }, []);

  return null;
}
