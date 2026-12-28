import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const requirePeer = createRequire(new URL("../ui-studio/package.json", import.meta.url));
const React = requirePeer("react");
const { renderToStaticMarkup } = requirePeer("react-dom/server");

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const coreDistEsm = path.join(rootDir, "core", "dist", "index.mjs");
const webDistEsm = path.join(rootDir, "ui-studio", "dist", "index.mjs");

test("@westinlet/orren-core extractContextTextFromTree handles text, interpolations, nested elements, and ignores nullish/booleans", async () => {
  const { extractContextTextFromTree } = await import(
    pathToFileURL(coreDistEsm).href
  );

  assert.equal(
    extractContextTextFromTree(["User ", "Ada", " has ", 3, " open invoices", false, null, undefined]),
    "User Ada has 3 open invoices"
  );

  const nested = React.createElement(
    React.Fragment,
    null,
    "Account: ",
    React.createElement("strong", null, "Acme Corp"),
    " · Tier ",
    2
  );
  assert.equal(extractContextTextFromTree(nested), "Account: Acme Corp · Tier 2");
  assert.equal(extractContextTextFromTree(NaN), "");
  assert.equal(extractContextTextFromTree(Infinity), "");
});

test("@westinlet/orren-core canonicalStringifyContext is invariant to key insertion order across nested objects", async () => {
  const { canonicalStringifyContext } = await import(
    pathToFileURL(coreDistEsm).href
  );

  const a = { z: 1, a: { d: 4, c: 3 }, m: [{ b: 2, a: 1 }] };
  const b = { m: [{ a: 1, b: 2 }], a: { c: 3, d: 4 }, z: 1 };
  assert.equal(canonicalStringifyContext(a), canonicalStringifyContext(b));
  assert.equal(
    canonicalStringifyContext(a),
    '{"a":{"c":3,"d":4},"m":[{"a":1,"b":2}],"z":1}'
  );
});

test("@westinlet/orren-core mergeDeclarativeClientContexts merges single, labeled, multiple, and base prop contexts deterministically", async () => {
  const { createDeclarativeContextStore, mergeDeclarativeClientContexts } =
    await import(pathToFileURL(coreDistEsm).href);

  const store = createDeclarativeContextStore();

  // Empty store preserves base untouched
  assert.equal(mergeDeclarativeClientContexts(undefined, store.snapshot()), undefined);
  assert.deepEqual(
    mergeDeclarativeClientContexts({ page: "billing" }, store.snapshot()),
    { page: "billing" }
  );

  // Single unlabeled text entry passes through cleanly
  store.upsert({ id: "c1", content: "  Viewing Invoice #1042  " });
  assert.equal(
    mergeDeclarativeClientContexts(null, store.snapshot()),
    "Viewing Invoice #1042"
  );

  // Single unlabeled object entry preserves structured object
  store.upsert({ id: "c1", content: { invoiceId: "1042", overdue: true } });
  assert.deepEqual(mergeDeclarativeClientContexts(undefined, store.snapshot()), {
    invoiceId: "1042",
    overdue: true,
  });

  // Multiple entries combine in mount order with optional labels
  store.upsert({ id: "c1", label: "Current Invoice", content: "Invoice #1042 ($4,200)" });
  store.upsert({ id: "c2", label: "Filters", content: { status: "overdue", days: 5 } });
  assert.equal(
    mergeDeclarativeClientContexts("Workspace: Summit", store.snapshot()),
    [
      "Workspace: Summit",
      "## Current Invoice\nInvoice #1042 ($4,200)",
      '## Filters\n{"days":5,"status":"overdue"}',
    ].join("\n\n")
  );

  // Removal cleans up entry immediately
  store.remove("c1");
  assert.equal(
    mergeDeclarativeClientContexts(undefined, store.snapshot()),
    '## Filters\n{"days":5,"status":"overdue"}'
  );
  store.clear();
  assert.equal(mergeDeclarativeClientContexts(undefined, store.snapshot()), undefined);
});

test("@westinlet/orren-ui-studio <OrrenContext> is strictly headless and renders zero markup", async () => {
  const { OrrenContext } = await import(pathToFileURL(webDistEsm).href);

  const html = renderToStaticMarkup(
    React.createElement(
      "div",
      { id: "host" },
      React.createElement(
        OrrenContext,
        { label: "Invoice" },
        "Secret UI context text #1042"
      ),
      React.createElement(OrrenContext, {
        value: { accountId: "acct_99", plan: "pro" },
      }),
      React.createElement("span", null, "Visible host UI")
    )
  );

  assert.equal(html, '<div id="host"><span>Visible host UI</span></div>');
  assert.doesNotMatch(html, /Secret UI context/);
  assert.doesNotMatch(html, /acct_99/);
});
