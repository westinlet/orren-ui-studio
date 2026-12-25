import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, URL } from "node:url";
import { Buffer } from "node:buffer";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [
    fileURLToPath(
      new URL(
        "../ui-studio/src/lib/session-lifecycle-guards.ts",
        import.meta.url
      )
    ),
  ],
  format: "esm",
  write: false,
});

const { shouldFetchGatewaySessionList, shouldRunPersistentAutoSelect } =
  await import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].contents).toString("base64")
  );

test("shouldFetchGatewaySessionList skips GET /v1/sessions in persistent mode and when credentials are unready", () => {
  assert.equal(
    shouldFetchGatewaySessionList({
      persistentMode: true,
      hasHostList: false,
      hasClient: true,
      hasLiveCredentials: true,
    }),
    false
  );
  assert.equal(
    shouldFetchGatewaySessionList({
      persistentMode: false,
      hasHostList: false,
      hasClient: true,
      hasLiveCredentials: false,
    }),
    false
  );
  assert.equal(
    shouldFetchGatewaySessionList({
      persistentMode: false,
      hasHostList: true,
      hasClient: true,
      hasLiveCredentials: true,
    }),
    false
  );
  assert.equal(
    shouldFetchGatewaySessionList({
      persistentMode: false,
      hasHostList: false,
      hasClient: false,
      hasLiveCredentials: true,
    }),
    false
  );
  assert.equal(
    shouldFetchGatewaySessionList({
      persistentMode: false,
      hasHostList: false,
      hasClient: true,
      hasLiveCredentials: true,
    }),
    true
  );
});

test("shouldRunPersistentAutoSelect waits for live credentials but runs in preview mode", () => {
  assert.equal(
    shouldRunPersistentAutoSelect({
      mode: "live",
      persistentMode: true,
      hasLiveCredentials: false,
    }),
    false
  );
  assert.equal(
    shouldRunPersistentAutoSelect({
      mode: "live",
      persistentMode: true,
      hasLiveCredentials: true,
    }),
    true
  );
  assert.equal(
    shouldRunPersistentAutoSelect({
      mode: "preview",
      persistentMode: true,
      hasLiveCredentials: false,
    }),
    true
  );
  assert.equal(
    shouldRunPersistentAutoSelect({
      mode: "live",
      persistentMode: false,
      hasLiveCredentials: true,
    }),
    false
  );
});

test("useSessionSyncEffects reacts when hasLiveCredentials transitions from false to true", () => {
  const lifecycleSrc = fs.readFileSync(
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "../ui-studio/src/context/hooks/use-sessions-lifecycle.ts"
    ),
    "utf8"
  );
  assert.match(
    lifecycleSrc,
    /params\.mode,\s*\n\s*params\.hasLiveCredentials,/
  );
});
