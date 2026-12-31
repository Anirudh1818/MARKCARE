import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { callGeminiChat, type GeminiChatMessage } from "./api/chat";

function mark2LocalApiPlugin(): Plugin {
  let serverGeminiKey = "";
  return {
    name: "mark2-local-api-chat",
    configResolved(config) {
      const env = loadEnv(config.mode, process.cwd(), "");
      serverGeminiKey = (env.GEMINI_API_KEY || process.env.GEMINI_API_KEY || "").trim();
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const urlPath = (req.url || "").split("?")[0];
        if (urlPath !== "/api/chat" && urlPath !== "/api/chat/status") {
          return next();
        }

        const send = (status: number, data: unknown) => {
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.setHeader("Cache-Control", "no-store");
          res.end(JSON.stringify(data));
        };

        if (req.method === "GET" || urlPath === "/api/chat/status") {
          return send(200, { serverKeyConfigured: Boolean(serverGeminiKey) });
        }

        if (req.method !== "POST") {
          return send(405, { error: "Method not allowed" });
        }

        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer));
          }
          const raw = Buffer.concat(chunks).toString("utf8");
          const body = (raw.trim() ? JSON.parse(raw) : {}) as Record<string, unknown>;
          if (body.mode === "status") {
            return send(200, { serverKeyConfigured: Boolean(serverGeminiKey) });
          }
          if (!serverGeminiKey) {
            return send(200, { configured: false, fallback: true });
          }
          const message = typeof body.message === "string" ? body.message.trim() : "";
          if (!message) {
            return send(400, { error: "Missing message" });
          }
          const result = await callGeminiChat({
            apiKey: serverGeminiKey,
            message,
            history: Array.isArray(body.history) ? (body.history as GeminiChatMessage[]) : [],
            deidentifiedContext:
              typeof body.deidentifiedContext === "string"
                ? body.deidentifiedContext.slice(0, 8000)
                : undefined,
          });
          return send(200, result);
        } catch {
          return send(200, { configured: false, fallback: true });
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), mark2LocalApiPlugin()],
  base: "/",
  server: {
    port: 5173,
    host: "127.0.0.1",
  },
  build: {
    outDir: "dist",
    sourcemap: true,
    emptyOutDir: true,
  },
  test: {
    environment: "node",
    include: ["src/__tests__/**/*.test.ts"],
  },
} as import("vite").UserConfig & { test?: unknown });
