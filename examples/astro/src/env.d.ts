/// <reference types="astro/client" />

interface ImportMetaEnv {
  readonly CMS_URL: string;
}

declare namespace App {
  interface Locals {
    /** The document at this path, or in the Visual tab's frame the editor's draft whatever the path. */
    page?: import("./delivery").Item;
    /** Set only in the Visual tab's frame. */
    preview?: import("@bgunnarsson/binbraco-client").PreviewGrant;
  }
}
