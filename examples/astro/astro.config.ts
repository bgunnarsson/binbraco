import node from "@astrojs/node";
import react from "@astrojs/react";
import basicSsl from "@vitejs/plugin-basic-ssl";
import { defineConfig } from "astro/config";

export default defineConfig({
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [react()],
  server: { port: 5176 },
  // The toolbar would sit over the page in the Visual tab's frame.
  devToolbar: { enabled: false },
  vite: {
    // HTTPS, because the backoffice is served over HTTPS and cannot frame an HTTP page.
    plugins: [basicSsl()],
    server: { strictPort: true },
  },
});
