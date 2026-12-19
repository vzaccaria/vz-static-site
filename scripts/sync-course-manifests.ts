#!/usr/bin/env tsx

import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import sharp from "sharp";
import { optimize } from "svgo";
import { parse as parseYaml } from "yaml";
import {
  createCourseManifestValidator,
  type CourseManifest,
} from "../src/data/course-manifests";

// Course slug (URL and snapshot directory) -> canonical source directory.
const COURSES = [
  { slug: "aos", root: "aos/courses" },
  { slug: "pac", root: "pac/courses" },
];

const sourceRoot = path.resolve(
  process.cwd(),
  process.env.MATERIALE_CORSI_ROOT ?? "../materiale-corsi",
);
const sourceSchemaPath = path.join(
  sourceRoot,
  "aos/website/schema/website-manifest-v1.schema.json",
);
const destinationRoot = path.join(process.cwd(), "data/course-manifests");
// Local preview only: never set by the deploy script, so drafts stay unpublished.
const includeDrafts = process.env.COURSES_INCLUDE_DRAFTS === "1";

async function academicYears(courseRoot: string) {
  return (await readdir(courseRoot, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && /^\d{4}-\d{4}$/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
}

// Embedded rasters above this size (photos inside PDF figures) are re-encoded as WebP.
const RASTER_REENCODE_BYTES = 100_000;
const DATA_PNG_RE = /data:image\/png;base64,([A-Za-z0-9+/=\s]+)/g;

/** SVG for the web: WebP instead of large embedded PNGs, then svgo. */
async function optimizeSvg(svg: string) {
  const rasters = [...svg.matchAll(DATA_PNG_RE)].filter((m) => m[1].length * 0.75 > RASTER_REENCODE_BYTES);
  for (const [whole, base64] of rasters) {
    const webp = await sharp(Buffer.from(base64, "base64")).webp({ quality: 85 }).toBuffer();
    svg = svg.replace(whole, `data:image/webp;base64,${webp.toString("base64")}`);
  }
  return optimize(svg, { multipass: true, floatPrecision: 2 }).data;
}

/**
 * Snapshot of the online notes built by the course makefile (`make book`) into
 * book/ next to website.yaml: the chapters listed in the manifest, their
 * headings and the figures they reference, optimised for the web.
 */
async function snapshotBook(manifest: CourseManifest, sourceDir: string, destination: string) {
  const book = manifest.book!;
  const index = JSON.parse(await readFile(path.join(sourceDir, "book.json"), "utf8"));
  const built = (index.chapters as Array<{ id: string }>).map(({ id }) => id).join(",");
  if (built !== book.chapters.join(",")) {
    throw new Error(`${sourceDir}: built chapters (${built}) differ from book.chapters; run make book`);
  }
  await mkdir(path.join(destination, "assets"), { recursive: true });
  await writeFile(path.join(destination, "book.json"), `${JSON.stringify(index, null, 2)}\n`);
  const assets = new Set<string>();
  for (const id of book.chapters) {
    const html = await readFile(path.join(sourceDir, `${id}.html`), "utf8");
    for (const [, name] of html.matchAll(/src="assets\/([^"]+)"/g)) assets.add(name);
    await writeFile(path.join(destination, `${id}.html`), html);
    await copyFile(path.join(sourceDir, `${id}.json`), path.join(destination, `${id}.json`));
  }
  let bytes = 0;
  for (const name of [...assets].sort()) {
    const from = path.join(sourceDir, "assets", name);
    const to = path.join(destination, "assets", name);
    if (name.endsWith(".svg")) {
      const svg = await optimizeSvg(await readFile(from, "utf8"));
      await writeFile(to, svg);
      bytes += Buffer.byteLength(svg);
    } else {
      await copyFile(from, to);
      bytes += (await readFile(to)).length;
    }
  }
  return `${book.chapters.length} chapters, ${assets.size} figures, ${(bytes / 1e6).toFixed(1)} MB`;
}

async function main() {
  const schemaSource = await readFile(sourceSchemaPath, "utf8");
  const validate = createCourseManifestValidator(JSON.parse(schemaSource));
  const snapshots: Array<{ slug: string; academicYear: string; source: string; manifest: CourseManifest }> = [];
  const skippedDrafts: string[] = [];

  for (const { slug, root } of COURSES) {
    const courseRoot = path.join(sourceRoot, root);
    for (const academicYear of await academicYears(courseRoot)) {
      const manifestPath = path.join(courseRoot, academicYear, "website.yaml");
      let source: string;
      try {
        source = await readFile(manifestPath, "utf8");
      } catch (error) {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") continue;
        throw error;
      }
      const manifest: CourseManifest = validate(parseYaml(source), manifestPath, academicYear);
      if (manifest.site.draft && !includeDrafts) {
        skippedDrafts.push(`${slug} ${academicYear}`);
        continue;
      }
      snapshots.push({ slug, academicYear, source, manifest });
    }
  }

  if (snapshots.length === 0) {
    throw new Error(`No publishable course manifests found under ${sourceRoot}`);
  }

  await rm(destinationRoot, { recursive: true, force: true });
  await mkdir(path.join(destinationRoot, "schema"), { recursive: true });
  await writeFile(
    path.join(destinationRoot, "schema/website-manifest-v1.schema.json"),
    schemaSource,
  );

  const books: string[] = [];
  for (const { slug, academicYear, source, manifest } of snapshots) {
    await mkdir(path.join(destinationRoot, slug), { recursive: true });
    await writeFile(path.join(destinationRoot, slug, `${academicYear}.yaml`), source);
    if (manifest.book) {
      const root = COURSES.find((course) => course.slug === slug)!.root;
      const summary = await snapshotBook(
        manifest,
        path.join(sourceRoot, root, academicYear, "book"),
        path.join(destinationRoot, slug, `${academicYear}.book`),
      );
      books.push(`${slug} ${academicYear}: ${summary}`);
    }
  }

  console.log(
    `Synced ${snapshots.length} course manifests (${snapshots.map(({ slug, academicYear }) => `${slug} ${academicYear}`).join(", ")})` +
      (skippedDrafts.length > 0 ? `; skipped drafts: ${skippedDrafts.join(", ")}` : ""),
  );
  for (const line of books) console.log(`Book ${line}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
