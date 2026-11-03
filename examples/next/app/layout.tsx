import { BinbracoPreview } from "@bgunnarsson/binbraco-react/next";
import type { ReactNode } from "react";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="stylesheet" href="/css/site.css" />
      </head>
      <body>
        {children}
        <BinbracoPreview />
      </body>
    </html>
  );
}
