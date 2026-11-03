import { defineConfig } from "vite";

export default defineConfig({
  build: {
    lib: {
      entry: {
        binbraco: "src/bundle.manifests.ts", // Bundle registers one or more manifests
        "page-client": "src/page-client.ts", // Runs in the Visual tab's frame, so it imports nothing from Umbraco
      },
      formats: ["es"],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    outDir: "../wwwroot/App_Plugins/Binbraco", // your web component will be saved in this location
    emptyOutDir: true,
    sourcemap: true,
    rollupOptions: {
      external: [/^@umbraco/],
    },
  },
});
