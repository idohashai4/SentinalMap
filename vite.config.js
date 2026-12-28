import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  build: { rollupOptions: { input: ["index.html", "points-demo.html"] } },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
