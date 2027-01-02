import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath, URL } from "node:url";
import { Buffer } from "node:buffer";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [
    fileURLToPath(
      new URL("../ui-studio/src/lib/artifacts-picker.ts", import.meta.url)
    ),
  ],
  bundle: true,
  format: "esm",
  write: false,
});

const {
  collectSessionReferencedArtifactIds,
  collectSessionReferencedDatabaseTables,
  isArtifactInSession,
  formatArtifactFolder,
  formatDatabaseRowCount,
  formatRelativeArtifactTime,
  formatArtifactImageDims,
  partitionArtifactsForPicker,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].contents).toString("base64")
);

function makeArtifact(overrides = {}) {
  return {
    _id: "art_1",
    organizationId: "org_1",
    ownerUserId: "user_1",
    ownerUserKind: "internal_user",
    ownerName: "Owner",
    ownerEmail: null,
    folderId: null,
    type: "page",
    title: "Untitled",
    path: "/Untitled.md",
    tags: [],
    revision: 1,
    lineCount: 10,
    mimeType: null,
    width: null,
    height: null,
    imagePrompt: null,
    imageModel: null,
    aspectRatio: null,
    previewUrl: null,
    byteSize: 100,
    totalVersionBytes: 100,
    orgShareRole: "none",
    publicAccess: "off",
    publicShareToken: null,
    createdByKind: "agent",
    lastEditedByKind: null,
    lastEditedByName: null,
    sourceSessionId: null,
    sourceAgentId: null,
    sourceAgentName: null,
    deletedAt: null,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    effectiveRole: "owner",
    ...overrides,
  };
}

test("collectSessionReferencedArtifactIds gathers activeArtifactId, artifact tool calls, and generated images", () => {
  const ids = collectSessionReferencedArtifactIds({
    activeArtifactId: "art_open",
    steps: [
      {
        _id: "s1",
        kind: "tool_call",
        toolName: "artifact_edit_page",
        toolResult: JSON.stringify({
          type: "orren_artifact",
          action: "updated",
          artifactId: "art_edited_page",
          artifactType: "page",
          title: "Roadmap",
          revision: 4,
        }),
      },
      {
        _id: "s2",
        kind: "tool_call",
        toolName: "generate_image",
        toolResult: JSON.stringify({
          type: "orren_generated_images",
          prompt: "Serene hills",
          images: [
            { fileId: "f1", artifactId: "art_gen_img_1" },
            { fileId: "f2", artifactId: "art_gen_img_2" },
            { fileId: "f3" },
          ],
        }),
      },
      {
        _id: "s3",
        kind: "assistant_text",
        content: "Ignored",
      },
    ],
    liveTools: [
      {
        toolCallId: "tc_live",
        toolName: "artifact_create_page",
        args: {},
        result: JSON.stringify({
          type: "orren_artifact",
          action: "created",
          artifactId: "art_live_page",
          artifactType: "page",
          title: "Live Draft",
          revision: 1,
        }),
        done: true,
      },
    ],
  });

  assert.deepEqual(
    [...ids].sort(),
    [
      "art_edited_page",
      "art_gen_img_1",
      "art_gen_img_2",
      "art_live_page",
      "art_open",
    ]
  );
});

test("partitionArtifactsForPicker defaults cleanly to This chat, hides unrelated Shared, and separates Pages vs Images", () => {
  const pageInSession = makeArtifact({
    _id: "p_session",
    type: "page",
    title: "Blog Roadmap",
    path: "/Blog/Blog Roadmap.md",
    sourceSessionId: "sess_current",
    updatedAt: 5000,
    revision: 22,
  });
  const pageReferenced = makeArtifact({
    _id: "p_ref",
    type: "page",
    title: "Bedrock Comparison",
    path: "/Blog/Comparisons/Bedrock.md",
    sourceSessionId: "sess_old",
    updatedAt: 8000,
    revision: 3,
  });
  const pageOther = makeArtifact({
    _id: "p_other",
    type: "page",
    title: "Q1 Checklist",
    path: "/Marketing/Q1.md",
    sourceSessionId: "sess_other",
    updatedAt: 9000,
  });
  const imgInSession = makeArtifact({
    _id: "img_session",
    type: "image",
    title: "Serene wallpaper",
    path: "/Images/wallpaper.png",
    sourceSessionId: "sess_current",
    previewUrl: "https://example.com/wall.png",
    width: 1344,
    height: 756,
    updatedAt: 6000,
  });
  const imgOther = makeArtifact({
    _id: "img_other",
    type: "image",
    title: "Old diagram",
    path: "/Images/old.png",
    sourceSessionId: "sess_other",
    updatedAt: 7000,
  });
  const sharedUnrelated = makeArtifact({
    _id: "sh_unrelated",
    type: "page",
    title: "Launch Brief",
    ownerName: "Maya Lin",
    effectiveRole: "editor",
    updatedAt: 4000,
  });
  const sharedReferenced = makeArtifact({
    _id: "sh_ref",
    type: "page",
    title: "Security FAQ",
    ownerName: "David Park",
    effectiveRole: "commenter",
    updatedAt: 4500,
  });

  const referencedIds = new Set(["p_ref", "sh_ref"]);

  const sessionView = partitionArtifactsForPicker({
    artifacts: [pageInSession, pageReferenced, pageOther, imgInSession, imgOther],
    shared: [sharedUnrelated, sharedReferenced],
    scope: "session",
    query: "",
    activeSessionId: "sess_current",
    referencedIds,
  });

  assert.equal(sessionView.sessionTotalCount, 4);
  assert.equal(sessionView.allTotalCount, 7);
  // Pages sorted by updatedAt desc
  assert.deepEqual(
    sessionView.pages.map((a) => a._id),
    ["p_ref", "p_session"]
  );
  // Images separated cleanly
  assert.deepEqual(
    sessionView.images.map((a) => a._id),
    ["img_session"]
  );
  // Only referenced shared artifact appears in "This chat"
  assert.deepEqual(
    sessionView.shared.map((a) => a._id),
    ["sh_ref"]
  );

  // Switching to "all" reveals all pages, images, and shared items
  const allView = partitionArtifactsForPicker({
    artifacts: [pageInSession, pageReferenced, pageOther, imgInSession, imgOther],
    shared: [sharedUnrelated, sharedReferenced],
    scope: "all",
    query: "",
    activeSessionId: "sess_current",
    referencedIds,
  });
  assert.deepEqual(
    allView.pages.map((a) => a._id),
    ["p_other", "p_ref", "p_session"]
  );
  assert.deepEqual(
    allView.images.map((a) => a._id),
    ["img_other", "img_session"]
  );
  assert.deepEqual(
    allView.shared.map((a) => a._id),
    ["sh_ref", "sh_unrelated"]
  );

  // Search filters across title, owner, and path while preserving totals
  const searched = partitionArtifactsForPicker({
    artifacts: [pageInSession, pageReferenced, pageOther, imgInSession, imgOther],
    shared: [sharedUnrelated, sharedReferenced],
    scope: "all",
    query: "maya",
    activeSessionId: "sess_current",
    referencedIds,
  });
  assert.equal(searched.pages.length, 0);
  assert.equal(searched.images.length, 0);
  assert.deepEqual(
    searched.shared.map((a) => a._id),
    ["sh_unrelated"]
  );
  assert.equal(searched.allTotalCount, 7);
});

test("formatting helpers produce clean folder, time, and image dimension labels", () => {
  assert.equal(formatArtifactFolder("/Blog/Comparisons/Bedrock.md"), "Blog / Comparisons");
  assert.equal(formatArtifactFolder("/Roadmap.md"), "Root");
  assert.equal(formatArtifactFolder(null), "Root");

  const now = 1_750_000_000_000;
  assert.equal(formatRelativeArtifactTime(now - 20_000, now), "Just now");
  assert.equal(formatRelativeArtifactTime(now - 5 * 60_000, now), "5m ago");
  assert.equal(formatRelativeArtifactTime(now - 3 * 3_600_000, now), "3h ago");
  assert.equal(formatRelativeArtifactTime(now - 30 * 3_600_000, now), "Yesterday");
  assert.equal(formatRelativeArtifactTime(now - 4 * 86_400_000, now), "4d ago");

  assert.equal(
    formatArtifactImageDims(makeArtifact({ width: 1344, height: 756 })),
    "1344×756"
  );
  assert.equal(
    formatArtifactImageDims(makeArtifact({ aspectRatio: "16:9" })),
    "16:9"
  );
  assert.equal(formatArtifactImageDims(makeArtifact()), null);
  assert.equal(
    isArtifactInSession(makeArtifact({ _id: "x", sourceSessionId: "s1" }), "s1", new Set()),
    true
  );
  assert.equal(formatDatabaseRowCount(1), "1 row");
  assert.equal(formatDatabaseRowCount(1250), "1,250 rows");
  assert.equal(formatDatabaseRowCount(undefined), null);
});

test("collectSessionReferencedDatabaseTables collects modified and queried tables, drops deleted ones, and supports recreate", () => {
  const tables = collectSessionReferencedDatabaseTables({
    steps: [
      {
        _id: "s0",
        kind: "tool_call",
        toolName: "db_describe_database",
        toolArgs: { databaseId: "db_gtm" },
        toolResult: JSON.stringify({
          database: { _id: "db_gtm", name: "GTM Pipeline" },
          tables: [
            { _id: "tbl_leads", name: "Leads", slug: "leads" },
            { _id: "tbl_temp", name: "Temp", slug: "temp" },
          ],
        }),
        createdAt: 1000,
      },
      {
        _id: "s1",
        kind: "tool_call",
        toolName: "db_alter_table",
        toolArgs: { databaseId: "db_gtm", tableId: "leads", dryRun: true },
        toolResult: JSON.stringify({ dryRun: true }),
        createdAt: 1500,
      },
      {
        _id: "s2",
        kind: "tool_call",
        toolName: "db_bulk_upsert",
        toolArgs: { databaseId: "db_gtm", tableId: "leads" },
        toolResult: JSON.stringify({
          databaseId: "db_gtm",
          tableId: "tbl_leads",
          insertedCount: 4,
        }),
        createdAt: 2000,
      },
      {
        _id: "s3",
        kind: "tool_call",
        toolName: "db_create_table",
        toolArgs: { databaseId: "db_gtm", name: "Temp" },
        toolResult: JSON.stringify({
          databaseId: "db_gtm",
          tableId: "tbl_temp",
          name: "Temp",
          slug: "temp",
        }),
        createdAt: 2500,
      },
      {
        _id: "s4",
        kind: "tool_call",
        toolName: "db_delete_table",
        toolArgs: { databaseId: "db_gtm", tableId: "temp" },
        toolResult: JSON.stringify({ deleted: true }),
        createdAt: 3000,
      },
      {
        _id: "s5",
        kind: "tool_call",
        toolName: "db_query",
        toolArgs: { databaseId: "db_gtm", tableId: "tbl_accounts" },
        toolResult: JSON.stringify({
          databaseId: "db_gtm",
          databaseName: "GTM Pipeline",
          tableId: "tbl_accounts",
          tableName: "Accounts",
          rowsReturned: 3,
        }),
        createdAt: 3500,
      },
    ],
    liveTools: [
      {
        toolCallId: "tc_live_recreate",
        toolName: "db_create_table",
        args: { databaseId: "db_gtm", name: "Temp" },
        result: JSON.stringify({
          databaseId: "db_gtm",
          tableId: "tbl_temp_v2",
          name: "Temp",
          slug: "temp",
        }),
        startedAt: 4000,
        finishedAt: 4500,
        done: true,
      },
    ],
  });

  assert.deepEqual(
    tables.map((t) => ({
      databaseId: t.databaseId,
      tableId: t.tableId,
      tableName: t.tableName,
      subtitle: t.subtitle,
      wasModified: t.wasModified,
    })),
    [
      {
        databaseId: "db_gtm",
        tableId: "tbl_temp_v2",
        tableName: "Temp",
        subtitle: "Created table",
        wasModified: true,
      },
      {
        databaseId: "db_gtm",
        tableId: "tbl_accounts",
        tableName: "Accounts",
        subtitle: "Queried · 3 rows",
        wasModified: false,
      },
      {
        databaseId: "db_gtm",
        tableId: "tbl_leads",
        tableName: "Leads",
        subtitle: "Updated rows",
        wasModified: true,
      },
    ]
  );

  // Active panel table not yet touched by a tool is included without a fake action subtitle
  const withActive = collectSessionReferencedDatabaseTables({
    steps: [],
    activeDatabaseId: "db_org",
    activeTableId: "tbl_open",
  });
  assert.equal(withActive.length, 1);
  assert.equal(withActive[0].databaseId, "db_org");
  assert.equal(withActive[0].tableId, "tbl_open");
  assert.equal(withActive[0].subtitle, "");
});

test("partitionArtifactsForPicker merges session and workspace DB tables across This chat, All, search, and feature flags", () => {
  const pageInSession = makeArtifact({
    _id: "p_1",
    title: "Q4 Plan",
    sourceSessionId: "sess_1",
    updatedAt: 5000,
  });

  const databases = [
    {
      _id: "db_gtm",
      name: "GTM Pipeline",
      slug: "gtm_pipeline",
      scope: "personal",
      tableCount: 2,
      totalStorageBytes: 4096,
      updatedAt: 6000,
      tables: [
        {
          _id: "tbl_leads",
          databaseId: "db_gtm",
          name: "Leads",
          slug: "leads",
          schemaVersion: 2,
          rowCountEstimate: 42,
          storageBytes: 2048,
          updatedAt: 6000,
        },
        {
          _id: "tbl_other",
          databaseId: "db_gtm",
          name: "Archive Deals",
          slug: "archive_deals",
          schemaVersion: 1,
          rowCountEstimate: 10,
          storageBytes: 2048,
          updatedAt: 4000,
        },
      ],
    },
    {
      _id: "db_org",
      name: "Org Analytics",
      slug: "org_analytics",
      scope: "organization",
      tableCount: 1,
      totalStorageBytes: 8192,
      updatedAt: 7000,
      tables: [
        {
          _id: "tbl_audit",
          databaseId: "db_org",
          name: "Audit Events",
          slug: "audit_events",
          schemaVersion: 1,
          rowCountEstimate: 500,
          storageBytes: 8192,
          updatedAt: 7000,
        },
      ],
    },
  ];

  const sessionTables = [
    {
      key: "db_gtm\0tbl_leads",
      databaseId: "db_gtm",
      databaseName: "GTM Pipeline",
      tableId: "tbl_leads",
      tableName: "Leads",
      tableSlug: "leads",
      action: "rows_changed",
      actions: ["rows_changed"],
      subtitle: "Updated rows",
      lastTouchedAt: 6500,
      wasModified: true,
    },
  ];

  const sessionView = partitionArtifactsForPicker({
    artifacts: [pageInSession],
    shared: [],
    databases,
    sessionTables,
    scope: "session",
    query: "",
    activeSessionId: "sess_1",
    referencedIds: new Set(),
  });

  assert.equal(sessionView.sessionTotalCount, 2);
  assert.equal(sessionView.allTotalCount, 4);
  assert.equal(sessionView.tables.length, 1);
  assert.equal(sessionView.tables[0].tableId, "tbl_leads");
  assert.equal(sessionView.tables[0].rowCountEstimate, 42);
  assert.equal(sessionView.tables[0].sessionSubtitle, "Updated rows");
  assert.equal(sessionView.tables[0].inSession, true);

  const allView = partitionArtifactsForPicker({
    artifacts: [pageInSession],
    shared: [],
    databases,
    sessionTables,
    scope: "all",
    query: "",
    activeSessionId: "sess_1",
    referencedIds: new Set(),
  });
  assert.deepEqual(
    allView.tables.map((t) => t.tableId),
    ["tbl_audit", "tbl_leads", "tbl_other"]
  );

  const searched = partitionArtifactsForPicker({
    artifacts: [pageInSession],
    shared: [],
    databases,
    sessionTables,
    scope: "all",
    query: "analytics",
    activeSessionId: "sess_1",
    referencedIds: new Set(),
  });
  assert.equal(searched.pages.length, 0);
  assert.deepEqual(
    searched.tables.map((t) => t.tableId),
    ["tbl_audit"]
  );

  // Respects allowArtifacts: false (tables-only mode) and allowDatabases: false
  const tablesOnly = partitionArtifactsForPicker({
    artifacts: [pageInSession],
    shared: [],
    databases,
    sessionTables,
    allowArtifacts: false,
    allowDatabases: true,
    scope: "session",
    query: "",
    activeSessionId: "sess_1",
    referencedIds: new Set(),
  });
  assert.equal(tablesOnly.pages.length, 0);
  assert.equal(tablesOnly.tables.length, 1);
  assert.equal(tablesOnly.sessionTotalCount, 1);

  const artifactsOnly = partitionArtifactsForPicker({
    artifacts: [pageInSession],
    shared: [],
    databases,
    sessionTables,
    allowArtifacts: true,
    allowDatabases: false,
    scope: "all",
    query: "",
    activeSessionId: "sess_1",
    referencedIds: new Set(),
  });
  assert.equal(artifactsOnly.tables.length, 0);
  assert.equal(artifactsOnly.allTotalCount, 1);
});

test("artifacts picker popover uses opaque surface backgrounds even when host sets --orren-bg transparent", () => {
  const css = readFileSync(
    fileURLToPath(new URL("../ui-studio/src/styles.css", import.meta.url)),
    "utf8"
  );

  function extractRuleBody(selector) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
    assert.ok(match, `Expected CSS rule for ${selector}`);
    return match[1];
  }

  const popoverBase = extractRuleBody(".orren-ui .orren-files-popover");
  const zIndexMatch = popoverBase.match(/z-index:\s*(\d+)\s*;/);
  assert.ok(zIndexMatch && Number(zIndexMatch[1]) >= 50, "Expected .orren-files-popover z-index >= 50");

  for (const selector of [
    ".orren-ui .orren-artifacts-picker",
    ".orren-ui .orren-artifacts-search-field",
    '.orren-ui .orren-artifacts-scope-toggle button[aria-pressed="true"]',
    ".orren-ui .orren-artifacts-shelf-col.is-pages",
    ".orren-ui .orren-artifacts-shelf-col.is-images",
    ".orren-ui .orren-artifacts-img-tile",
  ]) {
    const body = extractRuleBody(selector);
    assert.ok(
      !body.includes("--orren-bg"),
      `${selector} must not rely on --orren-bg (hosts may set it to transparent)`
    );
    assert.ok(
      body.includes("--orren-surface"),
      `${selector} must use opaque --orren-surface`
    );
  }
});
