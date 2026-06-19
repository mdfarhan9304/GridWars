import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./client") },
  },
  server: {
    port: 5173,
    proxy: {
      // Forward the WebSocket to the backend during development.
      "/ws": { target: "ws://localhost:8080", ws: true },
    },
  },
});
