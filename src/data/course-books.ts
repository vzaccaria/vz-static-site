import { readFile } from "node:fs/promises";
import path from "node:path";
import katex from "katex";
import { createHighlighter } from "shiki";
import { parse as parseYaml } from "yaml";
import { parseBspiceSpec, renderBspiceHost } from "./bspice-widget";
import { parseKmapSpec, renderKmapHost } from "./kmap-widget";
import type { CourseManifestRecord } from "./course-manifests";
import { withBasePath } from "./site";

// Online course notes: HTML fragments built by `vz mdbook build -f html` and
// snapshotted by courses:sync into data/course-manifests/<course>/<year>.book/.

export type CourseBookChapter = { id: string; title: string; part: string | null };

export type CourseBook = { title: string; chapters: CourseBookChapter[] };

export type CourseBookHeading = { id: string; level: number; number?: string; text: string };

export type CourseBookPage = { headings: CourseBookHeading[]; html: string };

export const courseBookHref = (record: CourseManifestRecord, chapter: string) =>
  `${record.href}dispense/${chapter}/`;

export async function loadCourseBook(record: CourseManifestRecord): Promise<CourseBook | null> {
  if (!record.manifest.book) return null;
  const dir = path.join(path.dirname(record.filePath), `${record.academicYear}.book`);
  return JSON.parse(await readFile(path.join(dir, "book.json"), "utf8"));
}

/** Chapters grouped by consecutive part, in book order. */
export function courseBookParts(book: CourseBook) {
  const parts: Array<{ title: string | null; chapters: CourseBookChapter[] }> = [];
  for (const chapter of book.chapters) {
    const last = parts[parts.length - 1];
    if (last && last.title === chapter.part) last.chapters.push(chapter);
    else parts.push({ title: chapter.part, chapters: [chapter] });
  }
  return parts;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };
const ENTITY_RE = /&(amp|lt|gt|quot|#39);/g;

// Code blocks arrive unhighlighted (`<pre class="lang"><code>`); the notes' `asm` is RISC-V.
const CODE_LANGUAGES: Record<string, string> = { asm: "riscv", c: "c", cpp: "cpp" };
const CODE_RE = /<pre\s+class="([\w-]+)"><code>([\s\S]*?)<\/code><\/pre>/g;
const highlighter = createHighlighter({ themes: ["github-light"], langs: [...new Set(Object.values(CODE_LANGUAGES))] });
// Interactive exercises: ```book-widget blocks (YAML naming the widget), absent from the PDF.
const WIDGET_RE = /<pre\s+class="book-widget"><code>([\s\S]*?)<\/code><\/pre>/g;

function renderWidget(spec: Record<string, unknown>) {
  if (spec?.widget === "bspice") return renderBspiceHost(parseBspiceSpec(spec));
  return renderKmapHost(parseKmapSpec(spec));
}

// Pandoc wraps long lines, also between a tag name and its attributes.
const MATH_RE = /<span\s+class="math (inline|display)">([\s\S]*?)<\/span>/g;
// Online pages carry no section numbers: heading prefixes and the "(§2.2.3)" after section links.
const SECTION_NUMBER_RE = /<span\s+class="book-secnum">[^<]*<\/span>|\s*\(§<a\s+href="[^"]*">[^<]*<\/a>\)/g;
// Links to chapter pages (`<id>.html#target`) written by mdbook for chapters outside the build.
const CHAPTER_LINK_RE = /<a\s+href="([^"#/]+)\.html(#[^"]*)?"([^>]*)>([\s\S]*?)<\/a>/g;

/**
 * Site HTML of a chapter fragment: section numbers removed, widgets rendered, math
 * rendered with KaTeX and code highlighted with Shiki at build time, links to published chapters
 * pointing to their pages, links to unpublished chapters (exercises) reduced to
 * their text, figures under the book assets.
 */
export async function renderCourseBookHtml(fragment: string, record: CourseManifestRecord, book: CourseBook) {
  const published = new Set(book.chapters.map(({ id }) => id));
  const assets = withBasePath(`${record.href}dispense/assets/`);
  const shiki = await highlighter;
  const decode = (text: string) => text.replace(ENTITY_RE, (_e, name: string) => ENTITIES[name]);
  return fragment
    .replace(SECTION_NUMBER_RE, "")
    .replace(WIDGET_RE, (_m, body: string) => renderWidget(parseYaml(decode(body))))
    .replace(CODE_RE, (whole, lang: string, code: string) =>
      CODE_LANGUAGES[lang] ? shiki.codeToHtml(decode(code), { lang: CODE_LANGUAGES[lang], theme: "github-light" }) : whole)
    .replace(MATH_RE, (_m, mode, tex) =>
      katex.renderToString(decode(tex), { displayMode: mode === "display", throwOnError: false }))
    .replace(CHAPTER_LINK_RE, (_m, id, hash = "", attrs, text) =>
      published.has(id) ? `<a href="${withBasePath(courseBookHref(record, id))}${hash}"${attrs}>${text}</a>` : text)
    .replace(/src="assets\//g, `src="${assets}`);
}

export async function loadCourseBookPage(
  record: CourseManifestRecord,
  book: CourseBook,
  chapter: string,
): Promise<CourseBookPage> {
  const dir = path.join(path.dirname(record.filePath), `${record.academicYear}.book`);
  const [fragment, toc] = await Promise.all([
    readFile(path.join(dir, `${chapter}.html`), "utf8"),
    readFile(path.join(dir, `${chapter}.json`), "utf8"),
  ]);
  try {
    return { headings: JSON.parse(toc).headings, html: await renderCourseBookHtml(fragment, record, book) };
  } catch (error) {
    throw new Error(`${record.courseSlug}/${record.academicYear} ${chapter}: ${(error as Error).message}`);
  }
}
