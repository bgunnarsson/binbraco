import { bbField, useBinbracoContent } from "@bgunnarsson/binbraco-react";
import { useEffect } from "react";
import { Link, useLocation } from "react-router";
import { fetchItem, fetchItems, usePublished, type Item } from "./delivery.js";
import { Page } from "./Page.js";

type Site = Item<{ siteName?: string; address?: string; email?: string }>;
type Meta = Item<{ metaTitle?: string | null; metaDescription?: string | null }>;

/**
 * Any path renders: in the Visual tab the draft is the session's document whatever the path, which
 * for a page never published is `/preview-<key>/`.
 */
export function App() {
  const { pathname } = useLocation();
  const { content: page, error, preview } = useBinbracoContent((signal) => fetchItem(pathname, signal), [pathname]);
  const home = usePublished((signal) => fetchItem("/", signal), []);
  const navigation = usePublished((signal) => fetchItems("fetch=children:/", signal), []);
  const site = (page?.contentType === "home" ? page : home) as Site | undefined;

  useEffect(() => {
    const { name, properties } = (page ?? {}) as Partial<Meta>;
    document.title = properties?.metaTitle || name || "";
    document.querySelector('meta[name="description"]')!.setAttribute("content", properties?.metaDescription ?? "");
  }, [page]);

  return (
    <>
      <header className="site-header">
        <Link {...bbField("siteName", site)} className="site-header__name" to="/">{site?.properties.siteName}</Link>
        <nav className="site-header__nav">
          {navigation?.map((item) => <Link key={item.id} to={item.route.path}>{item.name}</Link>)}
        </nav>
      </header>
      <main>
        {error ? (
          <section className="section">
            <h1>{preview ? "This preview has expired" : "Page not found"}</h1>
          </section>
        ) : page && <Page page={page} />}
      </main>
      <footer className="site-footer">
        <p {...bbField("address", site)}>{site?.properties.address}</p>
        <a {...bbField("email", site)} href={`mailto:${site?.properties.email ?? ""}`}>{site?.properties.email}</a>
      </footer>
    </>
  );
}
