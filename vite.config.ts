import { defineConfig } from "vite";
import { resolve } from "path";

export default defineConfig({
  build: {
    lib: {
      entry: resolve(__dirname, "src/extension.ts"),
      formats: ["cjs"],
      fileName: () => "extension.js",
    },
    outDir: "out",
    sourcemap: true,
    minify: false,
    rollupOptions: {
      external: [
        "vscode",
        // Node.js built-in modules
        "path",
        "fs",
        "fs/promises",
        "util",
        "os",
        "crypto",
        "stream",
        "events",
      ],
      output: {
        // Ensure proper CommonJS output for VS Code extensions
        format: "cjs",
        entryFileNames: "extension.js",
      },
    },
    // Target Node.js environment
    target: "node18",
    // Disable code splitting for extensions
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),
    },
  },
});
