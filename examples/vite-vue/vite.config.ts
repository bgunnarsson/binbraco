import basicSsl from "@vitejs/plugin-basic-ssl";
import vue from "@vitejs/plugin-vue";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const cms = loadEnv(mode, process.cwd()).VITE_CMS_URL;
  // The Delivery API answers no other origin, and the site's stylesheet and media live on the CMS.
  const toCms = { target: cms, changeOrigin: true, secure: false };

  return {
    // HTTPS, because the backoffice is served over HTTPS and cannot frame an HTTP page.
    plugins: [vue(), basicSsl()],
    server: {
      port: 5177,
      strictPort: true,
      // Only the backoffice may frame the page; here the CMS serves it.
      headers: { "Content-Security-Policy": `frame-ancestors ${new URL(cms).origin}` },
      proxy: { "/umbraco/delivery": toCms, "/media": toCms, "/css": toCms },
    },
  };
});
