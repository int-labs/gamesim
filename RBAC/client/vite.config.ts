import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  // Every variable in this app's .env, not only VITE_ ones; none reach the browser bundle.
  const env = loadEnv(mode, ".", "");
  const platformTarget = env.PLATFORM_PROXY_TARGET;
  const accessTarget = env.ACCESS_PROXY_TARGET || "http://localhost:5100";

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      dedupe: ["react", "react-dom"],
    },
    // Inline so Vite never picks up a postcss.config from a parent folder
    css: {
      postcss: {},
    },
    server: {
      port: 3002,
      // Dev stand-in for the router: one origin, so the platform's host-scoped cookies and origin check both hold.
      proxy: {
        ...(platformTarget
          ? { "/platform": { target: platformTarget, rewrite: (path: string) => path.replace(/^\/platform/, "") } }
          : {}),
        "/api/route-access": { target: accessTarget },
      },
    },
    build: {
      outDir: "build",
    },
  };
});
