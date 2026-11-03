import { FIELD_ATTRIBUTE } from "./attributes.js";
import { identify } from "./element-ids.js";

const TITLE_LIMIT = 60;
const DESCRIPTION_LIMIT = 160;
const VAGUE_LINK_TEXT = new Set(["click here", "here", "read more", "more", "learn more", "link"]);

export type PageIssue = { severity: "error" | "warning"; message: string; elementId?: string };

function checkMetadata(page: Document): Array<PageIssue> {
  const issues: Array<PageIssue> = [];
  const title = page.title.trim();
  const description = page.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ?? "";

  if (!title) {
    issues.push({ severity: "error", message: "The page has no title." });
  } else if (title.length > TITLE_LIMIT) {
    issues.push({ severity: "warning", message: `The page title is ${title.length} characters, and search results cut it at about ${TITLE_LIMIT}.` });
  }

  if (!description) {
    issues.push({ severity: "warning", message: "The page has no meta description." });
  } else if (description.length > DESCRIPTION_LIMIT) {
    issues.push({ severity: "warning", message: `The meta description is ${description.length} characters, and search results cut it at about ${DESCRIPTION_LIMIT}.` });
  }

  return issues;
}

function checkHeadings(page: Document): Array<PageIssue> {
  const issues: Array<PageIssue> = [];
  const headings = [...page.body.querySelectorAll("h1, h2, h3, h4, h5, h6")];
  const mainHeadings = headings.filter((heading) => heading.localName === "h1");

  if (mainHeadings.length === 0) {
    issues.push({ severity: "error", message: "The page has no main heading (h1)." });
  }
  for (const extra of mainHeadings.slice(1)) {
    issues.push({ severity: "warning", message: `There is more than one main heading: "${extra.textContent?.trim()}".`, elementId: identify(extra) });
  }

  let previousLevel = 0;
  for (const heading of headings) {
    const level = Number(heading.localName[1]);
    if (!heading.textContent?.trim()) {
      issues.push({ severity: "error", message: "A heading is empty.", elementId: identify(heading) });
    } else if (previousLevel && level > previousLevel + 1) {
      issues.push({ severity: "warning", message: `"${heading.textContent.trim()}" skips from h${previousLevel} to h${level}.`, elementId: identify(heading) });
    }
    previousLevel = level;
  }

  return issues;
}

function checkImages(page: Document): Array<PageIssue> {
  const issues: Array<PageIssue> = [];

  for (const image of page.body.querySelectorAll("img")) {
    const alt = image.getAttribute("alt");
    if (alt === null) {
      issues.push({ severity: "error", message: "An image has no alt text.", elementId: identify(image) });
    } else if (!alt.trim() && image.closest(`[${FIELD_ATTRIBUTE}]`)) {
      issues.push({ severity: "warning", message: "An image editors choose has empty alt text, so screen readers skip it.", elementId: identify(image) });
    }
  }

  return issues;
}

function checkLinks(page: Document): Array<PageIssue> {
  const issues: Array<PageIssue> = [];

  for (const link of page.body.querySelectorAll("a")) {
    const text = link.textContent?.trim() ?? "";
    const named = text || link.getAttribute("aria-label") || link.querySelector("img[alt]:not([alt=''])");
    const href = link.getAttribute("href");

    if (!named) {
      issues.push({ severity: "error", message: "A link has no text.", elementId: identify(link) });
    } else if (VAGUE_LINK_TEXT.has(text.toLowerCase())) {
      issues.push({ severity: "warning", message: `"${text}" does not say where the link goes.`, elementId: identify(link) });
    }

    if (!href || href === "#") {
      issues.push({ severity: "error", message: `The link "${text}" goes nowhere.`, elementId: identify(link) });
    }
  }

  return issues;
}

/** Checks the page as rendered, so it covers what the templates add as well as the content. */
export function checkPage(page: Document): Array<PageIssue> {
  const issues = [...checkMetadata(page), ...checkHeadings(page), ...checkImages(page), ...checkLinks(page)];
  return issues.sort((a, b) => Number(a.severity === "warning") - Number(b.severity === "warning"));
}
