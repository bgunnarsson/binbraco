import { useState } from "react";
import type { Item, Media } from "../delivery";

type Card = Item<{ image?: Media; location?: string; year?: number; sector?: string }>;

/**
 * Published projects, as the Razor partial lists them. On the project list it is a React island with
 * a sector filter; the page client leaves its buttons alone, since nothing in it is the draft's.
 */
export function ProjectGrid({ projects, filter = false }: { projects: Array<Item>; filter?: boolean }) {
  const cards = projects as Array<Card>;
  const sectors = [...new Set(cards.flatMap((card) => (card.properties.sector ? [card.properties.sector] : [])))];
  const [sector, setSector] = useState<string>();

  return (
    <>
      {filter && sectors.length > 1 && (
        <p className="project-filter">
          {[undefined, ...sectors].map((option) => (
            <button key={option ?? ""} type="button" className="button" aria-pressed={option === sector} onClick={() => setSector(option)}>
              {option ?? "All"}
            </button>
          ))}
        </p>
      )}
      <div className="project-grid">
        {cards.filter((card) => !sector || card.properties.sector === sector).map((card) => (
          <a key={card.id} className="project-card" href={card.route.path}>
            <img src={card.properties.image?.[0]?.url} alt="" />
            <h3>{card.name}</h3>
            <p>{card.properties.location}, {card.properties.year}</p>
          </a>
        ))}
      </div>
    </>
  );
}
