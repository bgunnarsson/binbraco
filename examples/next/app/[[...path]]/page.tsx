import { bbField } from "@bgunnarsson/binbraco-react/next";
import type { Metadata } from "next";
import Link from "next/link";
import { fetchItem, fetchItems, loadPage, type Item } from "../../components/delivery";
import { Page } from "../../components/Page";

type Site = Item<{ siteName?: string; address?: string; email?: string }>;
type Meta = Item<{ metaTitle?: string | null; metaDescription?: string | null }>;
type Props = { params: Promise<{ path?: Array<string> }> };

/** The Delivery API's route for the URL, with the trailing slash Umbraco's routes have. */
async function pathOf({ params }: Props) {
  const segments = (await params).path ?? [];
  return segments.length ? `/${segments.map(encodeURIComponent).join("/")}/` : "/";
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { page } = await loadPage(await pathOf(props));
  const { name, properties } = (page ?? {}) as Partial<Meta>;

  return { title: properties?.metaTitle || name || "", description: properties?.metaDescription ?? "" };
}

/**
 * Any path renders: in the Visual tab the draft is the session's document whatever the path, which
 * for a page never published is `/preview-<key>/`.
 */
export default async function CatchAll(props: Props) {
  const { page, error } = await loadPage(await pathOf(props));
  const [home, navigation] = await Promise.all([fetchItem("/"), fetchItems("fetch=children:/")]);
  const site = (page?.contentType === "home" ? page : home) as Site;

  return (
    <>
      <header className="site-header">
        <Link {...bbField("siteName", site)} className="site-header__name" href="/">{site.properties.siteName}</Link>
        <nav className="site-header__nav">
          {navigation.map((item) => <Link key={item.id} href={item.route.path}>{item.name}</Link>)}
        </nav>
      </header>
      <main>
        {error ? (
          <section className="section">
            <h1>{error}</h1>
          </section>
        ) : page && <Page page={page} />}
      </main>
      <footer className="site-footer">
        <p {...bbField("address", site)}>{site.properties.address}</p>
        <a {...bbField("email", site)} href={`mailto:${site.properties.email ?? ""}`}>{site.properties.email}</a>
      </footer>
    </>
  );
}
