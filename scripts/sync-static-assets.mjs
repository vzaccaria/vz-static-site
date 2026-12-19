import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

const importedBlogImages = path.join(process.cwd(), "data/imported/blog/images");
const publicBlogImages = path.join(process.cwd(), "public/static/blog/images");

if (!existsSync(importedBlogImages)) {
  console.log("No imported blog images found; skipped blog image sync.");
} else {
  rmSync(publicBlogImages, { recursive: true, force: true });
  mkdirSync(path.dirname(publicBlogImages), { recursive: true });
  cpSync(importedBlogImages, publicBlogImages, { recursive: true, force: true });
  console.log("Synced imported blog images to public/static/blog/images.");
}

// Figures of the online course notes: data/course-manifests/<course>/<year>.book/assets
// → public/courses/<course>/<year>/dispense/assets (served next to the chapter pages).
const manifests = path.join(process.cwd(), "data/course-manifests");
const publicCourses = path.join(process.cwd(), "public/courses");
rmSync(publicCourses, { recursive: true, force: true });
let books = 0;
for (const course of existsSync(manifests) ? readdirSync(manifests, { withFileTypes: true }) : []) {
  if (!course.isDirectory() || course.name === "schema") continue;
  for (const entry of readdirSync(path.join(manifests, course.name), { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.endsWith(".book")) continue;
    const assets = path.join(manifests, course.name, entry.name, "assets");
    if (!existsSync(assets)) continue;
    const year = entry.name.slice(0, -".book".length);
    cpSync(assets, path.join(publicCourses, course.name, year, "dispense/assets"), { recursive: true });
    books++;
  }
}
console.log(`Synced figures of ${books} course book(s) to public/courses.`);
