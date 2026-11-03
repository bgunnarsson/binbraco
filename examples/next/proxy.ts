import { binbracoProxy } from "@bgunnarsson/binbraco-react/next";
import type { NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  return binbracoProxy(request, process.env.CMS_URL!);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|css/|media/|favicon.ico).*)"],
};
