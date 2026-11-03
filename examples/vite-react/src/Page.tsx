import { bbField } from "@bgunnarsson/binbraco-react";
import { Blocks } from "./Blocks.js";
import { fetchItems, usePublished, type BlockList, type Item, type Media } from "./delivery.js";
import { ProjectGrid } from "./ProjectGrid.js";

type Project = Item<{ summary?: string; location?: string; year?: number; sector?: string; image?: Media; blocks?: BlockList }>;
type ProjectList = Item<{ heading?: string; intro?: string }>;

/** The document by its type, marked as the Razor views mark it. */
export function Page({ page }: { page: Item }) {
  switch (page.contentType) {
    case "project":
      return <ProjectPage page={page as Project} />;
    case "projectList":
      return <ProjectListPage page={page as ProjectList} />;
    default:
      return (
        <div {...bbField("blocks", page)}>
          <Blocks blocks={page.properties.blocks as BlockList} />
        </div>
      );
  }
}

function ProjectPage({ page }: { page: Project }) {
  const { summary, location, year, sector, image, blocks } = page.properties;

  return (
    <article>
      <section className="section">
        <h1>{page.name}</h1>
        <p {...bbField("summary", page)} className="lead">{summary}</p>
        <dl className="facts">
          <div {...bbField("location", page)}><dt>Location</dt><dd>{location}</dd></div>
          <div {...bbField("year", page)}><dt>Completed</dt><dd>{year}</dd></div>
          <div {...bbField("sector", page)}><dt>Sector</dt><dd>{sector}</dd></div>
        </dl>
      </section>
      <img {...bbField("image", page)} className="wide-image" src={image?.[0]?.url} alt="" />
      <div {...bbField("blocks", page)}>
        <Blocks blocks={blocks} />
      </div>
    </article>
  );
}

/** Its projects are published content; only the list's own fields are the draft's. */
function ProjectListPage({ page }: { page: ProjectList }) {
  const projects = usePublished((signal) => fetchItems(`fetch=children:${page.id}`, signal), [page.id]);

  return (
    <section className="section">
      <h1 {...bbField("heading", page)}>{page.properties.heading}</h1>
      <p {...bbField("intro", page)} className="lead">{page.properties.intro}</p>
      <ProjectGrid projects={projects} />
    </section>
  );
}
