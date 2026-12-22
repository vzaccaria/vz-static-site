// BetterSPICE circuit of the online notes. A ```book-widget block with `widget: bspice`
// reaches the site with `url:` already set by `vz mdbook` (the viewer with the circuit
// in its #c= fragment), so the page only embeds the viewer: nothing runs at build time.

const VIEWER = "https://bspicesim.com/view/?embed#c=";
const CODE_RE = /^[A-Za-z0-9_-]+$/;

export type BspiceSpec = { url: string; caption: string; height: number };

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function parseBspiceSpec(raw: unknown): BspiceSpec {
  const spec = (raw ?? {}) as Record<string, unknown>;
  const { url, caption, height = 640 } = spec;
  if (typeof url !== "string" || !url.startsWith(VIEWER) || !CODE_RE.test(url.slice(VIEWER.length))) {
    throw new Error(`bspice widget: url must be a BetterSPICE viewer link (${VIEWER}…), got ${String(url)}`);
  }
  if (typeof caption !== "string" || !caption.trim()) throw new Error("bspice widget: caption is required");
  if (typeof height !== "number" || height < 300 || height > 1200) {
    throw new Error(`bspice widget: height must be a number of pixels between 300 and 1200, got ${String(height)}`);
  }
  return { url, caption, height };
}

/** Page markup: the viewer in an iframe, with a link that opens it in its own tab. */
export function renderBspiceHost({ url, caption, height }: BspiceSpec) {
  const full = url.replace("?embed#", "#");
  return (
    `<figure class="bspice-widget">` +
    `<iframe src="${escapeHtml(url)}" title="${escapeHtml(caption)}" height="${height}" loading="lazy" allow="fullscreen"></iframe>` +
    `<figcaption>${escapeHtml(caption)} · <a href="${escapeHtml(full)}" target="_blank" rel="noopener">apri a tutto schermo</a> · simulatore <a href="https://bspicesim.com/" target="_blank" rel="noopener">BetterSPICE</a></figcaption>` +
    `</figure>`
  );
}
