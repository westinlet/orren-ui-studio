import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webDir = path.join(rootDir, "ui-studio");
const rnDir = path.join(rootDir, "ui-studio-react-native");

test("@westinlet/orren-ui-studio build outputs, exports, and security helpers", async () => {
  const esmPath = path.join(webDir, "dist", "index.mjs");
  const cjsPath = path.join(webDir, "dist", "index.cjs");
  const dtsPath = path.join(webDir, "dist", "index.d.ts");
  const cssPath = path.join(webDir, "dist", "styles.css");

  for (const p of [esmPath, cjsPath, dtsPath, cssPath]) {
    assert.ok(fs.existsSync(p), `Missing build artifact: ${p}`);
  }

  // Ensure no dangling .d.ts.map files when src/ is not packaged
  const distEntries = fs.readdirSync(path.join(webDir, "dist"), {
    recursive: true,
  });
  const mapFiles = distEntries.filter((f) => String(f).endsWith(".d.ts.map"));
  assert.equal(mapFiles.length, 0, "Expected no .d.ts.map files in ui-studio/dist");

  const webMod = await import(pathToFileURL(esmPath).href);
  for (const sym of [
    "OrrenProvider",
    "useOrren",
    "OrrenRestClient",
    "OrrenChatPanel",
    "OrrenAgentWorkspace",
    "OrrenPersistentWorkspace",
    "OrrenFloatingWidget",
    "OrrenMemoryDrawer",
    "OrrenGeneratedImageCard",
    "EnvironmentIcon",
    "EnvironmentSelect",
    "isSafeMcpConnectUrl",
    "parseMcpConnectToolResult",
  ]) {
    assert.equal(typeof webMod[sym], "function", `Missing export: ${sym}`);
  }

  // isSafeMcpConnectUrl checks
  assert.equal(
    webMod.isSafeMcpConnectUrl("https://orren.so/api/mcp-oauth/connect?token=abc"),
    false
  );
  assert.equal(
    webMod.isSafeMcpConnectUrl("https://orren.so/api/mcp-oauth/connect?token=abc", {
      allowedOrigins: ["https://orren.so"],
    }),
    true
  );
  assert.equal(
    webMod.isSafeMcpConnectUrl("/api/mcp-oauth/connect?token=abc"),
    true
  );
  assert.equal(
    webMod.isSafeMcpConnectUrl("javascript:alert(1)"),
    false
  );
  assert.equal(
    webMod.isSafeMcpConnectUrl("//evil.example/api/mcp-oauth/connect"),
    false
  );
  assert.equal(
    webMod.isSafeMcpConnectUrl("https://user:pass@orren.so/api/mcp-oauth/connect", {
      allowedOrigins: ["https://orren.so"],
    }),
    false
  );
  assert.equal(
    webMod.isSafeMcpConnectUrl("https://orren.so/not-oauth", {
      allowedOrigins: ["https://orren.so"],
    }),
    false
  );

  // parseMcpConnectToolResult restricts to connect_mcp_server
  const validPayload = JSON.stringify({
    type: "orren_mcp_oauth_connect",
    mcpServerId: "srv_1",
    serverName: "Linear",
    connectUrl: "https://orren.so/api/mcp-oauth/connect?token=xyz",
  });
  assert.equal(
    webMod.parseMcpConnectToolResult(validPayload, "connect_mcp_server"),
    null
  );
  assert.ok(
    webMod.parseMcpConnectToolResult(validPayload, "connect_mcp_server", {
      allowedOrigins: ["https://orren.so"],
    })
  );
  assert.equal(
    webMod.parseMcpConnectToolResult(validPayload, "web_fetch", {
      allowedOrigins: ["https://orren.so"],
    }),
    null
  );

  // Ensure CSS memory drawer rules are scoped under .orren-ui
  const css = fs.readFileSync(cssPath, "utf8");
  assert.ok(css.includes(".orren-ui .orren-memory-backdrop"));
  assert.equal(/^\.orren-memory-/m.test(css), false);
});

test("@westinlet/orren-ui-studio-react-native build outputs, native manifests, and config", () => {
  for (const p of [
    path.join(rnDir, "dist", "index.mjs"),
    path.join(rnDir, "dist", "index.cjs"),
    path.join(rnDir, "dist", "index.d.ts"),
    path.join(rnDir, "LICENSE"),
    path.join(rnDir, "README.md"),
    path.join(rnDir, "ios", "OrrenAttestation.podspec"),
    path.join(rnDir, "ios", "OrrenAttestationModule.swift"),
    path.join(rnDir, "ios", "OrrenAttestationBridge.m"),
    path.join(rnDir, "android", "build.gradle"),
    path.join(rnDir, "android", "src", "main", "AndroidManifest.xml"),
    path.join(
      rnDir,
      "android",
      "src",
      "main",
      "java",
      "so",
      "orren",
      "uistudio",
      "OrrenAttestationModule.kt"
    ),
    path.join(
      rnDir,
      "android",
      "src",
      "main",
      "java",
      "so",
      "orren",
      "uistudio",
      "OrrenAttestationPackage.kt"
    ),
  ]) {
    assert.ok(fs.existsSync(p), `Missing RN file: ${p}`);
  }

  // AndroidManifest must not carry deprecated AGP 8+ package attribute
  const manifest = fs.readFileSync(
    path.join(rnDir, "android", "src", "main", "AndroidManifest.xml"),
    "utf8"
  );
  assert.equal(manifest.includes("package="), false);

  const gradle = fs.readFileSync(path.join(rnDir, "android", "build.gradle"), "utf8");
  assert.ok(gradle.includes('namespace "so.orren.uistudio"'));
  assert.ok(gradle.includes("safeExtGet"));

  // No Math.random() fallback in PoP attestation module
  const attestationSrc = fs.readFileSync(
    path.join(rnDir, "src", "attestation", "native-attestation.ts"),
    "utf8"
  );
  assert.equal(attestationSrc.includes("Math.random"), false);

  // Expo config plugin uses valid withEntitlementsPlist API
  const pluginSrc = fs.readFileSync(
    path.join(rnDir, "plugin", "withOrrenAttestation.js"),
    "utf8"
  );
  assert.ok(pluginSrc.includes("withEntitlementsPlist"));
  assert.equal(pluginSrc.includes("withEntitlementsPlugin"), false);
});

test("Both packages ship LICENSE and use canonical orren.so domain", () => {
  for (const dir of [webDir, rnDir]) {
    assert.ok(fs.existsSync(path.join(dir, "LICENSE")));
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    assert.ok(pkg.files.includes("LICENSE"), `${pkg.name} missing LICENSE in files`);
    assert.ok(pkg.scripts.prepublishOnly, `${pkg.name} missing prepublishOnly`);
    assert.equal(pkg.publishConfig?.access, "public");
  }
});

test("subscribeDatabaseStream and subscribeArtifactStream resolve cleanly on AbortError", async () => {
  const { OrrenRestClient } = await import(path.join(webDir, "dist", "index.mjs"));
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    const err = new Error("The operation was aborted.");
    err.name = "AbortError";
    if (init?.signal?.aborted) throw err;
    return await new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(err), { once: true });
    });
  };
  try {
    const client = new OrrenRestClient({
      baseUrl: "https://gateway.orren.so",
      token: "orren_emb_test",
    });
    const ac1 = new AbortController();
    const p1 = client.subscribeDatabaseStream("db_1", () => {}, ac1.signal);
    ac1.abort();
    await p1;

    const ac2 = new AbortController();
    const p2 = client.subscribeArtifactStream("art_1", () => {}, ac2.signal);
    ac2.abort();
    await p2;
  } finally {
    globalThis.fetch = originalFetch;
  }
});
