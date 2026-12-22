import assert from "node:assert/strict";
import test from "node:test";
import { parseBspiceSpec, renderBspiceHost } from "../src/data/bspice-widget";

const url = "https://bspicesim.com/view/?embed#c=AbC_d-9";

test("bspice: the viewer is embedded with its caption and a full-screen link without ?embed", () => {
  const view = renderBspiceHost(parseBspiceSpec({ widget: "bspice", url, caption: "Ritardo <a(b+c)>", height: 700 }));
  assert.match(view, /<iframe src="https:\/\/bspicesim\.com\/view\/\?embed#c=AbC_d-9"[^>]* height="700"/);
  assert.match(view, /href="https:\/\/bspicesim\.com\/view\/#c=AbC_d-9"/);
  assert.match(view, /Ritardo &lt;a\(b\+c\)&gt;/);
});

test("bspice: only BetterSPICE viewer links with a share code are accepted", () => {
  for (const bad of ["https://evil.example/view/?embed#c=abc", "https://bspicesim.com/view/?embed#c=a\"onload=x", undefined]) {
    assert.throws(() => parseBspiceSpec({ url: bad, caption: "x" }), /url must be/);
  }
  assert.throws(() => parseBspiceSpec({ url }), /caption/);
  assert.throws(() => parseBspiceSpec({ url, caption: "x", height: 50 }), /height/);
});
