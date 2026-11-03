import type { NextConfig } from "next";

const cms = process.env.CMS_URL;

const config: NextConfig = {
  agentRules: false,
  // Umbraco's routes end in a slash, and so does an unpublished document's `/preview-<key>/`.
  trailingSlash: true,
  turbopack: {
    // The workspace packages export TypeScript sources, whose `.js` imports Turbopack does not map
    // to `.ts`. This takes their builds instead, as an installed package would.
    resolveAlias: {
      "@bgunnarsson/binbraco-client": "../../packages/client/dist/index.js",
      "@bgunnarsson/binbraco-client/server": "../../packages/client/dist/server.js",
      "@bgunnarsson/binbraco-react/next": "../../packages/react/dist/next.js",
    },
  },
  // The site's stylesheet and media live on the CMS.
  rewrites: async () => [
    { source: "/css/:path*", destination: `${cms}/css/:path*` },
    { source: "/media/:path*", destination: `${cms}/media/:path*` },
  ],
};

export default config;
