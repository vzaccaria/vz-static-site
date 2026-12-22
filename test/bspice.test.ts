import assert from "node:assert/strict";
import test from "node:test";
import { parseBspiceSpec, renderBspiceHost } from "../src/data/bspice-widget";

const url = "https://bspicesim.com/view/#c=AbC_d-9";

test("bspice: the caption links to the viewer in a new tab, escaped", () => {
  const view = renderBspiceHost(parseBspiceSpec({ widget: "bspice", url, caption: "Ritardo <a(b+c)>" }));
  assert.match(view, /<a href="https:\/\/bspicesim\.com\/view\/#c=AbC_d-9" target="_blank" rel="noopener">Ritardo &lt;a\(b\+c\)&gt;<\/a>/);
  assert.doesNotMatch(view, /<iframe/);
});

test("bspice: only BetterSPICE viewer links with a share code are accepted", () => {
  for (const bad of ["https://evil.example/view/#c=abc", "https://bspicesim.com/view/#c=a\"onload=x", undefined]) {
    assert.throws(() => parseBspiceSpec({ url: bad, caption: "x" }), /url must be/);
  }
  assert.throws(() => parseBspiceSpec({ url }), /caption/);
});
