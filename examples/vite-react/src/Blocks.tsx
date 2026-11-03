import { bbBlock, bbField } from "@bgunnarsson/binbraco-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { fetchItems, usePublished, type BlockList, type Item, type Media } from "./delivery.js";
import { ProjectGrid } from "./ProjectGrid.js";

type Hero = Item<{ eyebrow?: string; heading?: string; lead?: string; image?: Media }>;
type Text = Item<{ heading?: string; body?: { markup: string } | null }>;
type Quote = Item<{ quote?: string; attribution?: string }>;
type Cta = Item<{ heading?: string; buttonLabel?: string; buttonUrl?: string }>;
type Picture = Item<{ image?: Media; caption?: string }>;
type Projects = Item<{ heading?: string }>;

const BLOCKS: Record<string, (props: { block: Item }) => ReactNode> = {
  heroBlock: ({ block }) => <HeroBlock block={block as Hero} />,
  textBlock: ({ block }) => <TextBlock block={block as Text} />,
  quoteBlock: ({ block }) => <QuoteBlock block={block as Quote} />,
  ctaBlock: ({ block }) => <CtaBlock block={block as Cta} />,
  imageBlock: ({ block }) => <ImageBlock block={block as Picture} />,
  projectsBlock: ({ block }) => <ProjectsBlock block={block as Projects} />,
};

export function Blocks({ blocks }: { blocks?: BlockList }) {
  if (!blocks?.items.length) {
    return null;
  }

  return (
    <div className="umb-block-list">
      {blocks.items.map(({ content }) => {
        const Block = BLOCKS[content.contentType];
        return Block ? <Block key={content.id} block={content} /> : null;
      })}
    </div>
  );
}

function HeroBlock({ block }: { block: Hero }) {
  const { eyebrow, heading, lead, image } = block.properties;

  return (
    <section {...bbBlock(block)} className="hero">
      <div className="hero__text">
        <p {...bbField("eyebrow", block)} className="hero__eyebrow">{eyebrow}</p>
        <h1 {...bbField("heading", block)}>{heading}</h1>
        <p {...bbField("lead", block)} className="lead">{lead}</p>
      </div>
      {image?.[0] && <img {...bbField("image", block)} className="hero__image" src={image[0].url} alt="" />}
    </section>
  );
}

/** The body is rich text, which a headless page cannot edit in place, so a click on it opens the form. */
function TextBlock({ block }: { block: Text }) {
  const { heading, body } = block.properties;

  return (
    <section {...bbBlock(block)} className="section section--text">
      {heading && <h2 {...bbField("heading", block)}>{heading}</h2>}
      <div {...bbField("body", block)} dangerouslySetInnerHTML={{ __html: body?.markup ?? "" }} />
    </section>
  );
}

function QuoteBlock({ block }: { block: Quote }) {
  return (
    <blockquote {...bbBlock(block)} className="quote">
      <p {...bbField("quote", block)}>{block.properties.quote}</p>
      <cite {...bbField("attribution", block)}>{block.properties.attribution}</cite>
    </blockquote>
  );
}

function CtaBlock({ block }: { block: Cta }) {
  const { heading, buttonLabel, buttonUrl } = block.properties;

  return (
    <section {...bbBlock(block)} className="cta">
      <h2 {...bbField("heading", block)}>{heading}</h2>
      <Link {...bbField("buttonLabel", block)} className="button" to={buttonUrl ?? "/"}>{buttonLabel}</Link>
    </section>
  );
}

/** The image is a CSS background, as in the Razor view, so the editor finds it on the page rather than by a marker. */
function ImageBlock({ block }: { block: Picture }) {
  const { image, caption } = block.properties;

  return (
    <figure {...bbBlock(block)} className="figure">
      <style>{`.image-block-${block.id}::before { background-image: url("${image?.[0]?.url ?? ""}"); }`}</style>
      <div className={`wide-image wide-image--background image-block-${block.id}`} />
      <figcaption {...bbField("caption", block)}>{caption}</figcaption>
    </figure>
  );
}

/** The projects shown are published content, like the Razor view's. */
function ProjectsBlock({ block }: { block: Projects }) {
  const projects = usePublished((signal) => fetchItems("fetch=descendants:/&filter=contentType:project&take=3", signal), []);

  return (
    <section {...bbBlock(block)} className="section">
      <h2 {...bbField("heading", block)}>{block.properties.heading}</h2>
      <ProjectGrid projects={projects} />
    </section>
  );
}
