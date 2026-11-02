export const manifests: Array<UmbExtensionManifest> = [
  {
    name: "Binbraco Entrypoint",
    alias: "Binbraco.Entrypoint",
    type: "backofficeEntryPoint",
    js: () => import("./entrypoint.js"),
  },
];
