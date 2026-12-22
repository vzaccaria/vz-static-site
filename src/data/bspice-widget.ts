// BetterSPICE circuit of the online notes. A ```book-widget block with `widget: bspice`
// reaches the site with `url:` already set by `vz mdbook` (the viewer with the circuit
// in its #c= fragment): the page shows a link that opens the viewer in its own tab.

const VIEWER = "https://bspicesim.com/view/#c=";
const CODE_RE = /^[A-Za-z0-9_-]+$/;

export type BspiceSpec = { url: string; caption: string };

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function parseBspiceSpec(raw: unknown): BspiceSpec {
  const { url, caption } = (raw ?? {}) as Record<string, unknown>;
  if (typeof url !== "string" || !url.startsWith(VIEWER) || !CODE_RE.test(url.slice(VIEWER.length))) {
    throw new Error(`bspice widget: url must be a BetterSPICE viewer link (${VIEWER}…), got ${String(url)}`);
  }
  if (typeof caption !== "string" || !caption.trim()) throw new Error("bspice widget: caption is required");
  return { url, caption };
}

/** Page markup: the caption as a link to the viewer, opened in a new tab. */
export function renderBspiceHost({ url, caption }: BspiceSpec) {
  return (
    `<p class="bspice-link"><a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(caption)}</a>` +
    ` <span>(simulatore <a href="https://bspicesim.com/" target="_blank" rel="noopener">BetterSPICE</a>, si apre in una nuova scheda)</span></p>`
  );
}
