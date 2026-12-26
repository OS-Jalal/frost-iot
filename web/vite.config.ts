import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: at("."),
  base: "./",
  css: { postcss: {} },
  plugins: [
    react(),
    // The output folder also holds api.php, so only the generated assets are cleared.
    { name: "clean-assets", apply: "build", buildStart: () => rmSync(at("../server/public/assets"), { recursive: true, force: true }) },
  ],
  server: { port: 5180, proxy: { "/api.php": "http://127.0.0.1:8765" } },
  build: { outDir: at("../server/public"), emptyOutDir: false, chunkSizeWarningLimit: 700 },
});
