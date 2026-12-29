import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDistEsm = path.resolve(__dirname, "../ui-studio/dist/index.mjs");

test("parseGeneratedImagesToolResult accepts canonical fileId and legacy _id payloads while stripping internal/unsafe fields", async () => {
  const webMod = await import(pathToFileURL(webDistEsm).href);

  const canonical = JSON.stringify({
    type: "orren_generated_images",
    prompt: "Minimalist diagram",
    aspectRatio: "16:9",
    model: "google/gemini-nano-banana-3",
    modelName: "Google: Nano Banana 3",
    images: [
      {
        fileId: "file_canon_1",
        artifactId: "art_canon_1",
        virtualPath: "/generated/abc-generated.jpg",
        filename: "abc-generated.jpg",
        mimeType: "image/jpeg",
        width: 1344,
        height: 756,
        sizeBytes: 512000,
      },
    ],
  });
  const parsedCanonical = webMod.parseGeneratedImagesToolResult(
    canonical,
    "generate_image"
  );
  assert.ok(parsedCanonical);
  assert.equal(parsedCanonical.modelName, "Google: Nano Banana 3");
  assert.equal(parsedCanonical.images.length, 1);
  assert.equal(parsedCanonical.images[0].fileId, "file_canon_1");
  assert.equal(parsedCanonical.images[0].artifactId, "art_canon_1");
  assert.equal(parsedCanonical.images[0].width, 1344);
  assert.equal(parsedCanonical.images[0].height, 756);

  const legacy = JSON.stringify({
    type: "orren_generated_images",
    prompt: "Editorial diagram",
    aspectRatio: "16:9",
    model: "google/gemini-nano-banana-3",
    images: [
      {
        _id: "sf_legacy_001",
        organizationId: "org_sample_001",
        storageId: "storage_sample_001",
        downloadUrl: "https://cdn.example.com/api/storage/sample-blob",
        filename: "legacy-generated.jpg",
        virtualPath: "/generated/legacy-generated.jpg",
        mimeType: "image/jpeg",
        width: 1344,
        height: 756,
        sizeBytes: 593486,
        previewUrl: "javascript:alert(1)",
      },
    ],
  });
  const parsedLegacy = webMod.parseGeneratedImagesToolResult(
    legacy,
    "generate_image"
  );
  assert.ok(parsedLegacy);
  assert.equal(parsedLegacy.images.length, 1);
  assert.equal(parsedLegacy.images[0].fileId, "sf_legacy_001");
  assert.equal(parsedLegacy.images[0].filename, "legacy-generated.jpg");
  assert.equal(parsedLegacy.images[0].virtualPath, "/generated/legacy-generated.jpg");
  assert.equal(parsedLegacy.images[0].mimeType, "image/jpeg");
  assert.equal(parsedLegacy.images[0].width, 1344);
  assert.equal(parsedLegacy.images[0].height, 756);
  assert.equal(parsedLegacy.images[0].sizeBytes, 593486);
  assert.equal(parsedLegacy.images[0].previewUrl, undefined);
  assert.equal("_id" in parsedLegacy.images[0], false);
  assert.equal("downloadUrl" in parsedLegacy.images[0], false);
  assert.equal("storageId" in parsedLegacy.images[0], false);
  assert.equal("organizationId" in parsedLegacy.images[0], false);

  // Still fails closed for non-generate_image tools even on legacy payloads
  assert.equal(
    webMod.parseGeneratedImagesToolResult(legacy, "web_fetch"),
    null
  );
});
