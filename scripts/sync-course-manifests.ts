#!/usr/bin/env tsx

import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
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

async function main() {
  const schemaSource = await readFile(sourceSchemaPath, "utf8");
  const validate = createCourseManifestValidator(JSON.parse(schemaSource));
  const snapshots: Array<{ slug: string; academicYear: string; source: string }> = [];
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
      snapshots.push({ slug, academicYear, source });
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

  for (const { slug, academicYear, source } of snapshots) {
    await mkdir(path.join(destinationRoot, slug), { recursive: true });
    await writeFile(path.join(destinationRoot, slug, `${academicYear}.yaml`), source);
  }

  console.log(
    `Synced ${snapshots.length} course manifests (${snapshots.map(({ slug, academicYear }) => `${slug} ${academicYear}`).join(", ")})` +
      (skippedDrafts.length > 0 ? `; skipped drafts: ${skippedDrafts.join(", ")}` : ""),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
