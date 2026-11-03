import { Link } from "react-router";
import type { Item, Media } from "./delivery.js";

type Card = Item<{ image?: Media; location?: string; year?: number }>;

export function ProjectGrid({ projects }: { projects?: Array<Item> }) {
  return (
    <div className="project-grid">
      {(projects as Array<Card> | undefined)?.map((project) => (
        <Link key={project.id} className="project-card" to={project.route.path}>
          <img src={project.properties.image?.[0]?.url} alt="" />
          <h3>{project.name}</h3>
          <p>{project.properties.location}, {project.properties.year}</p>
        </Link>
      ))}
    </div>
  );
}
