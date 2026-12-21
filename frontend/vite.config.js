import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const repositoryName = process.env.GITHUB_REPOSITORY?.split("/")[1];
const base = process.env.GITHUB_ACTIONS === "true" && repositoryName ? `/${repositoryName}/` : "/";
const apiProxy = {
  "/api": {
    target: process.env.VITE_API_PROXY_TARGET || "http://127.0.0.1:8000",
    changeOrigin: true,
  },
};
const havenApiProxy = {
  "/haven-api": {
    target: process.env.VITE_HAVEN_API_PROXY_TARGET || "http://127.0.0.1:8001",
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/haven-api/, ""),
  },
};

export default defineConfig({
  base,
  publicDir: false,
  server: { host: "0.0.0.0", allowedHosts: true, proxy: { ...apiProxy, ...havenApiProxy } },
  preview: { host: "0.0.0.0", allowedHosts: true, proxy: { ...apiProxy, ...havenApiProxy } },
  plugins: [react(), tailwindcss(), viteSingleFile()],
  build: {
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
