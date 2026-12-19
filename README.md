# vz-static-site

Public static website for Vittorio Zaccaria.

## Commands

```bash
npm install
npm run dev
npm run content:check
npm run check
npm run build
npm run preview
```

Use Node.js 22.12 or newer.

`npm run dev` starts the local Astro development server. `npm run build`
produces static files in `dist/`; no runtime server is required for deployment.
The build also syncs public blog image assets from `data/imported/blog/images/`
to the generated static asset tree used by rendered Markdown posts.

## Environment

The default build target is the preview domain:
`https://preview.vittoriozaccaria.net`.

Set `SITE_URL` during CI or deployment to change the canonical site URL:

```bash
SITE_URL=https://www.vittoriozaccaria.net npm run build
```

`SITE_URL` controls canonical URLs, OpenGraph URLs, `feed.xml`, and
`sitemap.xml`. `SITE_BASE` controls subpath deployments and static asset paths.

For the temporary GitHub Pages project URL, the deployment workflow builds with:

```bash
SITE_URL=https://vzaccaria.github.io SITE_BASE=/vz-static-site npm run build
```

After a push to `main`, the `Deploy GitHub Pages` workflow publishes the test
site at:

```text
https://vzaccaria.github.io/vz-static-site/
```

Private source data must stay outside this repository. Only the sanitized public
export under `data/imported/` should be committed here.

## Public Data

With `../vz-personal-store` and `../materiale-corsi` checked out as siblings,
refresh both the sanitized public export and course-manifest snapshots with:

```bash
make sync
```

The target runs the existing personal-store `export-site` workflow first, then
`npm run courses:sync`; either failure stops the combined sync.

The private repo `../vz-personal-store` exports sanitized public data into
`data/imported/`. Validate the imported tree:

```bash
npm run data:check
```

After running the private exporter, use strict validation:

```bash
npm run data:check:strict
npm run content:check
```

The canonical export allowlist lives in
`../vz-personal-store/pm/website/export-allowlist.yaml`. This repository should
not maintain a second sanitizer.

`npm run check` requires `data/imported/` and validates the public content model
defined in `src/data/content-model.ts`.

## Course Manifests

The canonical course manifests live in `../materiale-corsi/<course>/courses/<year>/website.yaml`
(courses `aos` and `pac`, listed in `scripts/sync-course-manifests.ts`); the JSON
Schema lives in `../materiale-corsi/aos/website/schema/`. Each edition is served at
`/courses/<course>/<year>/`, with page labels chosen from `site.locale` (`en`, `it`).
Manifests with `site.draft: true` are validated but not synced; set
`COURSES_INCLUDE_DRAFTS=1` for a local preview only. Synchronize validated,
build-local snapshots with:

```bash
npm run courses:sync
```

Set `MATERIALE_CORSI_ROOT` when the source repository is not available at the
default sibling path. Commit `data/course-manifests/`; CI reads only these
snapshots and does not fetch or require `materiale-corsi`. `npm run
courses:check` validates schema, references, publication URLs, academic years,
and event times. The check is also part of `npm run check`.

A manifest with a `book` section (title, chapter ids) also publishes online
notes: the sync copies the chapters built by the course makefile (`make book`,
`vz mdbook build -f html`) from `book/` next to `website.yaml` into
`data/course-manifests/<course>/<year>.book/`, re-encoding large embedded
rasters as WebP and optimising SVG figures with svgo. Each chapter is a page at
`/courses/<course>/<year>/dispense/<chapter>/` with the book's table of
contents on the left; math is rendered with KaTeX at build time, and links to
chapters not listed in the manifest are reduced to their text. `assets:sync`
copies the figures to `public/courses/` (ignored).
