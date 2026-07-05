import { serve } from "@hono/node-server";
import { SPINE_VERSION } from "@spine/types";
import { Hono } from "hono";
import { cors } from "hono/cors";

export function createApp(): Hono {
  const app = new Hono();
  app.use("*", cors());

  app.get("/health", (c) => {
    const mem = process.memoryUsage();
    return c.json({
      status: "ok",
      version: SPINE_VERSION,
      rss_mb: Math.round(mem.rss / (1024 * 1024)),
      timestampMs: Date.now(),
    });
  });

  return app;
}

const isMain = process.argv[1]?.endsWith("index.ts") || process.argv[1]?.endsWith("index.js");
if (isMain) {
  const port = Number(process.env.PORT ?? 3000);
  serve({ fetch: createApp().fetch, port }, (info) => {
    console.log(`Spine server listening on http://localhost:${info.port}`);
  });
}
