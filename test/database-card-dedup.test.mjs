import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import {
  buildDatabaseMetadataIndex,
  collectTurnDatabaseCards,
  formatDatabaseCardActionLabel,
} from "../core/dist/index.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

async function loadMessageItemTools() {
  const entry = path.join(
    rootDir,
    "ui-studio",
    "src",
    "components",
    "primitives",
    "parts",
    "message-item-tools.tsx"
  );
  const built = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
    jsx: "automatic",
    plugins: [
      {
        name: "stub-db-card-tests",
        setup(b) {
          b.onResolve(
            {
              filter:
                /^(react|react\/jsx-runtime|lucide-react|\.\.\/orren-.*|\.\/message-item-subagent|\.\.\/\.\.\/\.\.\/context\/orren-provider)$/,
            },
            (args) => ({ path: args.path, namespace: "db-stub" })
          );
          b.onLoad({ filter: /.*/, namespace: "db-stub" }, () => ({
            contents: `export const Fragment="Fragment",jsx=(t,p)=>({type:t,props:p}),jsxs=(t,p)=>({type:t,props:p}),Waypoints=()=>null,OrrenToolCallCard="OrrenToolCallCard",OrrenToolCallGroup="OrrenToolCallGroup",OrrenMcpConnectCard="OrrenMcpConnectCard",OrrenToolApprovalCard="OrrenToolApprovalCard",OrrenUserQuestionCard="OrrenUserQuestionCard",OrrenFeedbackCard="OrrenFeedbackCard",OrrenGeneratedImageCard="OrrenGeneratedImageCard",OrrenArtifactCard="OrrenArtifactCard",OrrenDatabaseCard="OrrenDatabaseCard",OrrenSubagentTraceCard="OrrenSubagentTraceCard";export default {Fragment};`,
            loader: "js",
          }));
        },
      },
    ],
  });
  const code = built.outputFiles[0].text;
  return await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

test("collectTurnDatabaseCards deduplicates repeated table modifications in one turn and resolves names", () => {
  const tools = [
    {
      toolCallId: "tc_desc",
      toolName: "db_describe_database",
      args: { databaseId: "db_gtm" },
      result: JSON.stringify({
        database: { _id: "db_gtm", name: "GTM Pipeline" },
        tables: [{ _id: "tbl_leads", name: "Leads", slug: "leads" }],
      }),
    },
    {
      toolCallId: "tc_dry",
      toolName: "db_alter_table",
      args: { databaseId: "db_gtm", tableId: "leads", dryRun: true },
      result: JSON.stringify({ dryRun: true, isLossy: false }),
    },
    {
      toolCallId: "tc_alter_1",
      toolName: "db_alter_table",
      args: { databaseId: "db_gtm", tableId: "leads" },
      result: JSON.stringify({ dryRun: false, isLossy: false }),
    },
    {
      toolCallId: "tc_alter_2",
      toolName: "db_alter_table",
      args: { databaseId: "db_gtm", tableId: "tbl_leads" },
      result: JSON.stringify({ dryRun: false, isLossy: false }),
    },
    {
      toolCallId: "tc_alter_3",
      toolName: "db_alter_table",
      args: { databaseId: "db_gtm", tableId: "tbl_leads" },
      result: JSON.stringify({ dryRun: false, isLossy: false }),
    },
    {
      toolCallId: "tc_alter_err",
      toolName: "db_alter_table",
      args: { databaseId: "db_gtm", tableId: "tbl_leads" },
      result: "Validation error",
      isError: true,
    },
  ];

  const cards = collectTurnDatabaseCards(tools);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].databaseId, "db_gtm");
  assert.equal(cards[0].databaseName, "GTM Pipeline");
  assert.equal(cards[0].tableId, "tbl_leads");
  assert.equal(cards[0].tableName, "Leads");
  assert.equal(cards[0].tableSlug, "leads");
  assert.equal(cards[0].action, "table_altered");
  assert.equal(cards[0].operationCount, 3);
  assert.equal(cards[0].subtitle, "Updated schema (3×)");
});

test("collectTurnDatabaseCards keeps distinct cards for distinct tables and folds bare db_create_database", () => {
  const tools = [
    {
      toolCallId: "tc_create_db",
      toolName: "db_create_database",
      args: { name: "CRM" },
      result: JSON.stringify({ databaseId: "db_1", name: "CRM" }),
    },
    {
      toolCallId: "tc_create_tbl_1",
      toolName: "db_create_table",
      args: { databaseId: "db_1", name: "Leads" },
      result: JSON.stringify({
        databaseId: "db_1",
        databaseName: "CRM",
        tableId: "tbl_1",
        tableName: "Leads",
        tableSlug: "leads",
        name: "Leads",
        slug: "leads",
      }),
    },
    {
      toolCallId: "tc_upsert_1",
      toolName: "db_bulk_upsert",
      args: { databaseId: "db_1", tableId: "tbl_1" },
      result: JSON.stringify({
        databaseId: "db_1",
        databaseName: "CRM",
        tableId: "tbl_1",
        tableName: "Leads",
        insertedCount: 5,
      }),
    },
    {
      toolCallId: "tc_create_tbl_2",
      toolName: "db_create_table",
      args: { databaseId: "db_1", name: "Companies" },
      result: JSON.stringify({
        databaseId: "db_1",
        databaseName: "CRM",
        tableId: "tbl_2",
        tableName: "Companies",
        tableSlug: "companies",
      }),
    },
  ];

  const cards = collectTurnDatabaseCards(tools);
  assert.equal(cards.length, 2);
  assert.equal(cards[0].databaseName, "CRM");
  assert.equal(cards[0].tableName, "Leads");
  assert.equal(cards[0].subtitle, "Created table · Updated rows");
  assert.equal(cards[1].databaseName, "CRM");
  assert.equal(cards[1].tableName, "Companies");
  assert.equal(cards[1].subtitle, "Created table");
});

test("collectTurnDatabaseCards uses prior session metadata for legacy tool outputs without names", () => {
  const sessionMeta = buildDatabaseMetadataIndex([
    {
      toolCallId: "prev_1",
      toolName: "db_list_databases",
      result: JSON.stringify({
        databases: [{ _id: "db_gtm", name: "GTM Workspace" }],
      }),
    },
    {
      toolCallId: "prev_2",
      toolName: "db_create_table",
      args: { databaseId: "db_gtm", name: "Outbound Leads" },
      result: JSON.stringify({
        tableId: "tbl_outbound",
        name: "Outbound Leads",
        slug: "outbound_leads",
      }),
    },
  ]);

  const cards = collectTurnDatabaseCards(
    [
      {
        toolCallId: "cur_1",
        toolName: "db_update_row",
        args: { databaseId: "db_gtm", tableId: "outbound_leads", rowId: "row_1" },
        result: JSON.stringify({ row: { _id: "row_1", status: "Contacted" } }),
      },
      {
        toolCallId: "cur_2",
        toolName: "db_update_row",
        args: { databaseId: "db_gtm", tableId: "tbl_outbound", rowId: "row_2" },
        result: JSON.stringify({ row: { _id: "row_2", status: "Contacted" } }),
      },
    ],
    sessionMeta
  );

  assert.equal(cards.length, 1);
  assert.equal(cards[0].databaseName, "GTM Workspace");
  assert.equal(cards[0].tableId, "tbl_outbound");
  assert.equal(cards[0].tableName, "Outbound Leads");
  assert.equal(cards[0].subtitle, "Updated rows (2×)");
});

test("formatDatabaseCardActionLabel handles both canonical and legacy tool action names without repeating Database", () => {
  assert.equal(formatDatabaseCardActionLabel("alter_table"), "Updated schema");
  assert.equal(formatDatabaseCardActionLabel("table_altered"), "Updated schema");
  assert.equal(formatDatabaseCardActionLabel("create_table"), "Created table");
  assert.equal(formatDatabaseCardActionLabel("insert_row"), "Updated rows");
  assert.equal(formatDatabaseCardActionLabel("bulk_upsert"), "Updated rows");
  assert.equal(formatDatabaseCardActionLabel("create_database"), "Created database");
  assert.equal(formatDatabaseCardActionLabel("query", 1), "Queried · 1 row");
  assert.equal(formatDatabaseCardActionLabel("sql_query", 12), "SQL query · 12 rows");
  assert.equal(formatDatabaseCardActionLabel("unknown_action"), null);
});

test("buildVisibleToolNodes keeps a single unified OrrenToolCallGroup and emits one deduplicated OrrenDatabaseCard", async () => {
  const { buildVisibleToolNodes } = await loadMessageItemTools();
  const opened = [];
  const nodes = buildVisibleToolNodes({
    allTools: [
      {
        toolCallId: "t1",
        toolName: "db_describe_database",
        args: { databaseId: "db_1" },
        result: JSON.stringify({
          database: { _id: "db_1", name: "Sales CRM" },
          tables: [{ _id: "tbl_1", name: "Leads", slug: "leads" }],
        }),
        done: true,
      },
      {
        toolCallId: "t2",
        toolName: "db_alter_table",
        args: { databaseId: "db_1", tableId: "leads" },
        result: JSON.stringify({ dryRun: false, isLossy: false }),
        done: true,
      },
      {
        toolCallId: "t3",
        toolName: "db_query",
        args: { databaseId: "db_1", tableId: "tbl_1" },
        result: JSON.stringify({ rows: [{ _id: "r1" }], rowCount: 1 }),
        done: true,
      },
      {
        toolCallId: "t4",
        toolName: "db_alter_table",
        args: { databaseId: "db_1", tableId: "tbl_1" },
        result: JSON.stringify({ dryRun: false, isLossy: false }),
        done: true,
      },
    ],
    behavior: {
      toolCallsDisplay: "summary",
      reasoningDisplay: "summary",
      streamingMode: "stream",
      tokenUsageDisplay: "hidden",
    },
    subagentDisplay: "hidden",
    shouldGroupTools: true,
    orrenCtx: {
      closeArtifact: () => opened.push("closeArtifact"),
      openDatabase: (dId, tId) => opened.push([dId, tId]),
    },
  });

  // 1 unified tool group (all 4 tool calls, NOT fragmented) + 1 deduplicated database card
  assert.equal(nodes.length, 2);
  assert.equal(nodes[0].type, "OrrenToolCallGroup");
  assert.equal(nodes[0].props.tools.length, 4);
  assert.equal(nodes[1].type, "OrrenDatabaseCard");
  assert.equal(nodes[1].props.databaseName, "Sales CRM");
  assert.equal(nodes[1].props.tableName, "Leads");
  assert.equal(nodes[1].props.tableId, "tbl_1");
  assert.equal(nodes[1].props.subtitle, "Updated schema (2×)");

  nodes[1].props.onOpen("db_1", "tbl_1");
  assert.deepEqual(opened, ["closeArtifact", ["db_1", "tbl_1"]]);

  // Even when toolCallsDisplay is hidden, the deduplicated database card still renders
  const hiddenNodes = buildVisibleToolNodes({
    allTools: [
      {
        toolCallId: "t5",
        toolName: "db_insert_row",
        args: { databaseId: "db_1", tableId: "tbl_1" },
        result: JSON.stringify({
          databaseId: "db_1",
          databaseName: "Sales CRM",
          tableId: "tbl_1",
          tableName: "Leads",
          row: { _id: "r2" },
        }),
        done: true,
      },
    ],
    behavior: {
      toolCallsDisplay: "hidden",
      reasoningDisplay: "hidden",
      streamingMode: "stream",
      tokenUsageDisplay: "hidden",
    },
    subagentDisplay: "hidden",
    shouldGroupTools: true,
    orrenCtx: null,
  });
  assert.equal(hiddenNodes.length, 1);
  assert.equal(hiddenNodes[0].type, "OrrenDatabaseCard");
  assert.equal(hiddenNodes[0].props.databaseName, "Sales CRM");
  assert.equal(hiddenNodes[0].props.tableName, "Leads");
  assert.equal(hiddenNodes[0].props.subtitle, "Updated rows");
});

test("OrrenDatabaseDataGrid helpers resolve sortable columns and typed filter trees", async () => {
  const entry = path.join(
    rootDir,
    "ui-studio",
    "src",
    "components",
    "primitives",
    "orren-database-data-grid.tsx"
  );
  const built = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
    jsx: "automatic",
    plugins: [
      {
        name: "stub-grid-helper-tests",
        setup(b) {
          b.onResolve({ filter: /^(react|react\/jsx-runtime|lucide-react)$/ }, (args) => ({
            path: args.path,
            namespace: "grid-stub",
          }));
          b.onLoad({ filter: /.*/, namespace: "grid-stub" }, () => ({
            contents: `export const jsx=(t,p)=>({type:t,props:p}),jsxs=(t,p)=>({type:t,props:p}),Fragment="Fragment",useState=(v)=>[v,()=>{}],Download=()=>null,Filter=()=>null,Hash=()=>null,Loader2=()=>null,Plus=()=>null,RefreshCw=()=>null,Trash2=()=>null,Upload=()=>null;export default {Fragment};`,
            loader: "js",
          }));
        },
      },
    ],
  });
  const mod = await import(
    `data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`
  );
  const cols = [
    { columnId: "c1", name: "stage", displayName: "Stage", type: "select", options: ["New", "Won"] },
    { columnId: "c2", name: "amount", displayName: "Amount", type: "number" },
  ];
  assert.equal(mod.resolveDatabaseSortColumn(cols, "stage"), "stage");
  assert.equal(mod.resolveDatabaseSortColumn(cols, "_id"), "_id");
  assert.equal(mod.resolveDatabaseSortColumn(cols, "nonexistent"), "_created_at");
  assert.deepEqual(
    mod.buildDatabaseWhereClause(
      [
        { id: "f1", column: "amount", op: "gte", value: "250" },
        { id: "f2", column: "stage", op: "is_not_null", value: "" },
      ],
      "and",
      cols
    ),
    {
      op: "and",
      conditions: [
        { column: "amount", op: "gte", value: 250 },
        { column: "stage", op: "is_not_null" },
      ],
    }
  );

  // Linkification in string/url columns: safe http/https URLs, balanced parens, trailing punctuation stripped, unsafe schemes rejected
  assert.deepEqual(mod.splitTextWithLinks("https://orren.ai/docs"), [
    { type: "link", text: "https://orren.ai/docs", href: "https://orren.ai/docs" },
  ]);
  assert.deepEqual(
    mod.splitTextWithLinks("See (https://en.wikipedia.org/wiki/Rust_(programming_language)), ok?"),
    [
      { type: "text", text: "See (" },
      {
        type: "link",
        text: "https://en.wikipedia.org/wiki/Rust_(programming_language)",
        href: "https://en.wikipedia.org/wiki/Rust_(programming_language)",
      },
      { type: "text", text: "), ok?" },
    ]
  );
  assert.deepEqual(mod.splitTextWithLinks("javascript:alert(1)"), [
    { type: "text", text: "javascript:alert(1)" },
  ]);
});
