import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// En développement, les appels /api vont vers les services de docker compose.
export default defineConfig({
  plugins: [react()],
  build: { assetsInlineLimit: 0 },
  server: { proxy: { "/api": "http://localhost:8080" } },
});
