import {
  formatCompactPath,
  formatRepoSlug,
  getNestedString,
  getString,
  truncateText,
} from "./helpers";
import type { PlatformToolTable } from "./platform-tools-shared";
import { agentNameOf, kbDocDetailOf, namedOf } from "./platform-tools-shared";

export const PLATFORM_RESOURCE_TABLES: Record<string, PlatformToolTable> = {
  feedback_read: {
    actions: {
      list_feedback: ["Listing feedback", "Listed feedback", "message", agentNameOf],
      get_feedback: ["Reading feedback", "Read feedback", "message"],
      agent_summary: [
        "Summarizing agent feedback",
        "Summarized agent feedback",
        "chart",
        agentNameOf,
      ],
    },
    fallback: ["Reading feedback", "Read feedback", "message"],
  },

  feedback_write: {
    actions: {
      update_triage: [
        "Triaging feedback",
        "Triaged feedback",
        "message",
        (c) => getString(c.args, "status"),
      ],
      bulk_triage: [
        "Bulk triaging feedback",
        "Bulk triaged feedback",
        "message",
        (c) => getString(c.args, "status"),
      ],
    },
    fallback: ["Updating feedback", "Updated feedback", "message"],
  },

  usage_read: {
    actions: {
      get_dashboard: ["Checking usage analytics", "Checked usage analytics", "chart"],
      get_budget_status: ["Checking budget status", "Checked budget status", "chart"],
      tool_audit: ["Searching tool audit logs", "Searched tool audit logs", "search"],
    },
    fallback: ["Checking usage", "Checked usage", "chart"],
  },

  knowledge_bases_read: {
    actions: {
      list_knowledge_bases: ["Listing knowledge bases", "Listed knowledge bases", "book"],
      get_knowledge_base: [
        "Inspecting knowledge base",
        "Inspected knowledge base",
        "book",
        (c) => truncateText(getNestedString(c.result, "knowledgeBase", "name"), 44),
      ],
      list_entries: [
        "Listing knowledge base documents",
        "Listed knowledge base documents",
        "book",
        (c) => formatCompactPath(getString(c.args, "prefix")),
      ],
      get_entry: [
        "Reading knowledge base document",
        "Read knowledge base document",
        "book",
        (c) =>
          truncateText(getNestedString(c.result, "entry", "title"), 44) ??
          formatCompactPath(getString(c.args, "path")),
      ],
      search_entries: [
        "Searching knowledge base",
        "Searched knowledge base",
        "search",
        (c) => truncateText(getString(c.args, "query"), 44),
      ],
      list_entry_versions: [
        "Listing document versions",
        "Listed document versions",
        "book",
        (c) => formatCompactPath(getString(c.args, "path")),
      ],
    },
    fallback: ["Reading knowledge base", "Read knowledge base", "book"],
  },

  knowledge_bases_write: {
    actions: {
      create_knowledge_base: [
        "Creating knowledge base",
        "Created knowledge base",
        "book",
        namedOf(["knowledgeBase"]),
      ],
      update_knowledge_base: [
        "Updating knowledge base",
        "Updated knowledge base",
        "book",
        namedOf(["knowledgeBase"]),
      ],
      upsert_document: ["Saving document", "Saved document", "file-edit", kbDocDetailOf],
      batch_sync_documents: [
        "Syncing documents",
        "Synced documents",
        "book",
        (c) => {
          const count = Array.isArray(c.args?.entries)
            ? c.args.entries.length
            : undefined;
          return count !== undefined
            ? `${count} document${count === 1 ? "" : "s"}`
            : undefined;
        },
      ],
      rename_entry: [
        "Renaming document",
        "Renamed document",
        "file-edit",
        (c) =>
          formatCompactPath(getString(c.args, "newPath")) ??
          formatCompactPath(getString(c.args, "path")),
      ],
      restore_entry_version: [
        "Restoring document version",
        "Restored document version",
        "book",
        kbDocDetailOf,
      ],
      restore_trashed_entry: [
        "Restoring document",
        "Restored document",
        "book",
        kbDocDetailOf,
      ],
    },
    fallback: [
      "Updating knowledge base",
      "Updated knowledge base",
      "book",
      (c) => truncateText(namedOf(["knowledgeBase"])(c) ?? kbDocDetailOf(c), 44),
    ],
  },

  skills_read: {
    actions: {
      list_skills: ["Listing skills", "Listed skills", "sparkles"],
      get_skill: [
        "Inspecting skill",
        "Inspected skill",
        "sparkles",
        (c) => truncateText(getNestedString(c.result, "skill", "name"), 44),
      ],
      list_plugins: ["Listing plugins", "Listed plugins", "plug"],
      get_plugin: [
        "Inspecting plugin",
        "Inspected plugin",
        "plug",
        (c) => truncateText(getNestedString(c.result, "plugin", "name"), 44),
      ],
    },
    fallback: ["Inspecting skills", "Inspected skills", "sparkles"],
  },

  skills_write: {
    actions: {
      create_skill: ["Creating skill", "Created skill", "sparkles", namedOf(["skill"])],
      save_skill_version: [
        "Updating skill",
        "Updated skill",
        "sparkles",
        namedOf(["skill"]),
      ],
      revert_skill: ["Reverting skill", "Reverted skill", "sparkles", namedOf(["skill"])],
      import_skill_github: [
        "Importing skill from GitHub",
        "Imported skill from GitHub",
        "sparkles",
        (c) => formatRepoSlug(getString(c.args, "repoUrl")),
      ],
      pull_skill_github: [
        "Pulling skill from GitHub",
        "Pulled skill from GitHub",
        "sparkles",
        namedOf(["skill"]),
      ],
      archive_skill: ["Archiving skill", "Archived skill", "sparkles", namedOf(["skill"])],
      create_plugin: ["Creating plugin", "Created plugin", "plug", namedOf(["plugin"])],
      save_plugin_version: [
        "Updating plugin",
        "Updated plugin",
        "plug",
        namedOf(["plugin"]),
      ],
      revert_plugin: ["Reverting plugin", "Reverted plugin", "plug", namedOf(["plugin"])],
      archive_plugin: ["Archiving plugin", "Archived plugin", "plug", namedOf(["plugin"])],
    },
    fallback: ["Updating skill", "Updated skill", "sparkles", namedOf(["skill"])],
  },

  evals_read: {
    actions: {
      list_evals: ["Listing evaluations", "Listed evaluations", "chart"],
      get_eval: [
        "Inspecting evaluation",
        "Inspected evaluation",
        "chart",
        (c) => truncateText(getNestedString(c.result, "evaluation", "name"), 44),
      ],
      list_test_cases: ["Listing test cases", "Listed test cases", "chart"],
      get_test_case: [
        "Inspecting test case",
        "Inspected test case",
        "chart",
        (c) => truncateText(getNestedString(c.result, "testCase", "name"), 44),
      ],
      list_runs: ["Listing evaluation runs", "Listed evaluation runs", "chart"],
      get_run: ["Inspecting evaluation run", "Inspected evaluation run", "chart"],
    },
    fallback: ["Inspecting evaluations", "Inspected evaluations", "chart"],
  },

  evals_write: {
    actions: {
      create_eval: [
        "Creating evaluation",
        "Created evaluation",
        "chart",
        namedOf(["evaluation"]),
      ],
      update_eval: [
        "Updating evaluation",
        "Updated evaluation",
        "chart",
        namedOf(["evaluation"]),
      ],
      create_test_case: [
        "Creating test case",
        "Created test case",
        "chart",
        namedOf(["testCase"]),
      ],
      update_test_case: [
        "Updating test case",
        "Updated test case",
        "chart",
        namedOf(["testCase"]),
      ],
      derive_test_case_from_session: [
        "Deriving test case",
        "Derived test case",
        "chart",
        namedOf(["testCase"]),
      ],
      run_eval: [
        "Running evaluation",
        "Ran evaluation",
        "chart",
        (c) =>
          truncateText(
            getNestedString(c.result, "evaluation", "name") ?? agentNameOf(c),
            44
          ),
      ],
      cancel_eval_run: [
        "Cancelling evaluation run",
        "Cancelled evaluation run",
        "chart",
      ],
    },
    fallback: [
      "Updating evaluation",
      "Updated evaluation",
      "chart",
      namedOf(["evaluation"]),
    ],
  },

  benchmarks_read: {
    actions: {
      list_benchmarks: ["Listing benchmarks", "Listed benchmarks", "chart"],
      get_benchmark: [
        "Inspecting benchmark",
        "Inspected benchmark",
        "chart",
        (c) => truncateText(getNestedString(c.result, "benchmark", "name"), 44),
      ],
      list_runs: ["Listing benchmark runs", "Listed benchmark runs", "chart"],
      get_run: ["Inspecting benchmark run", "Inspected benchmark run", "chart"],
    },
    fallback: ["Inspecting benchmarks", "Inspected benchmarks", "chart"],
  },

  benchmarks_write: {
    actions: {
      create_benchmark: [
        "Creating benchmark",
        "Created benchmark",
        "chart",
        namedOf(["benchmark"]),
      ],
      update_benchmark: [
        "Updating benchmark",
        "Updated benchmark",
        "chart",
        namedOf(["benchmark"]),
      ],
      duplicate_benchmark: [
        "Duplicating benchmark",
        "Duplicated benchmark",
        "chart",
        namedOf(["benchmark"]),
      ],
      run_benchmark: [
        "Running benchmark",
        "Ran benchmark",
        "chart",
        namedOf(["benchmark"]),
      ],
      cancel_benchmark_run: [
        "Cancelling benchmark run",
        "Cancelled benchmark run",
        "chart",
      ],
    },
    fallback: [
      "Updating benchmark",
      "Updated benchmark",
      "chart",
      namedOf(["benchmark"]),
    ],
  },

  mcp_servers_read: {
    actions: {
      list_mcp_servers: ["Listing MCP servers", "Listed MCP servers", "plug"],
      get_mcp_server: [
        "Inspecting MCP server",
        "Inspected MCP server",
        "plug",
        (c) =>
          truncateText(
            getNestedString(c.result, "server", "name") ??
              getNestedString(c.result, "mcpServer", "name"),
            44
          ),
      ],
      list_cli_bundles: ["Listing CLI bundles", "Listed CLI bundles", "terminal"],
      get_cli_bundle: [
        "Inspecting CLI bundle",
        "Inspected CLI bundle",
        "terminal",
        (c) =>
          truncateText(
            getNestedString(c.result, "bundle", "name") ??
              getNestedString(c.result, "cliBundle", "name"),
            44
          ),
      ],
    },
    fallback: ["Inspecting MCP servers", "Inspected MCP servers", "plug"],
  },

  mcp_servers_write: {
    actions: {
      create_mcp_server: [
        "Adding MCP server",
        "Added MCP server",
        "plug",
        namedOf(["server", "mcpServer"]),
      ],
      update_mcp_server: [
        "Updating MCP server",
        "Updated MCP server",
        "plug",
        namedOf(["server", "mcpServer"]),
      ],
      discover_mcp_tools: [
        "Discovering MCP tools",
        "Discovered MCP tools",
        "plug",
        namedOf(["server", "mcpServer"]),
      ],
      create_cli_bundle: [
        "Creating CLI bundle",
        "Created CLI bundle",
        "terminal",
        namedOf(["bundle", "cliBundle"]),
      ],
      update_cli_bundle: [
        "Updating CLI bundle",
        "Updated CLI bundle",
        "terminal",
        namedOf(["bundle", "cliBundle"]),
      ],
      revert_cli_bundle: [
        "Reverting CLI bundle",
        "Reverted CLI bundle",
        "terminal",
        namedOf(["bundle", "cliBundle"]),
      ],
    },
    fallback: [
      "Updating MCP server",
      "Updated MCP server",
      "plug",
      namedOf(["server", "mcpServer", "bundle", "cliBundle"]),
    ],
  },

  ui_studio_read: {
    actions: {
      list_embed_configs: [
        "Listing UI Studio setups",
        "Listed UI Studio setups",
        "sliders",
      ],
      get_embed_config: [
        "Inspecting UI Studio setup",
        "Inspected UI Studio setup",
        "sliders",
        (c) =>
          truncateText(
            getNestedString(c.result, "config", "name") ??
              getNestedString(c.result, "embedConfig", "name"),
            44
          ),
      ],
    },
    fallback: ["Inspecting UI Studio", "Inspected UI Studio", "sliders"],
  },

  ui_studio_write: {
    actions: {
      create_embed_config: [
        "Creating UI Studio setup",
        "Created UI Studio setup",
        "sliders",
        namedOf(["config", "embedConfig"]),
      ],
      update_embed_config: [
        "Updating UI Studio setup",
        "Updated UI Studio setup",
        "sliders",
        namedOf(["config", "embedConfig"]),
      ],
      duplicate_embed_config: [
        "Duplicating UI Studio setup",
        "Duplicated UI Studio setup",
        "sliders",
        namedOf(["config", "embedConfig"]),
      ],
    },
    fallback: [
      "Updating UI Studio setup",
      "Updated UI Studio setup",
      "sliders",
      namedOf(["config", "embedConfig"]),
    ],
  },

  org_write: {
    actions: {
      rename_org: [
        "Renaming workspace",
        "Renamed workspace",
        "sliders",
        (c) => truncateText(getString(c.args, "name"), 44),
      ],
      update_staging_external_users: [
        "Updating staging allowlist",
        "Updated staging allowlist",
        "shield",
      ],
      invite_member: [
        "Inviting member",
        "Invited member",
        "sliders",
        (c) => truncateText(getString(c.args, "email"), 44),
      ],
      revoke_invitation: ["Revoking invitation", "Revoked invitation", "sliders"],
      update_member_role: [
        "Updating member role",
        "Updated member role",
        "shield",
        (c) => getString(c.args, "role"),
      ],
      remove_member: ["Removing member", "Removed member", "trash"],
      update_spend_limit: ["Updating spend limits", "Updated spend limits", "chart"],
      acknowledge_budget_alert: [
        "Acknowledging budget alert",
        "Acknowledged budget alert",
        "chart",
      ],
      acknowledge_all_budget_alerts: [
        "Acknowledging budget alerts",
        "Acknowledged budget alerts",
        "chart",
      ],
      update_model_allowlist: [
        "Updating model allowlist",
        "Updated model allowlist",
        "sparkles",
      ],
      update_system_models: [
        "Updating system models",
        "Updated system models",
        "sparkles",
      ],
      update_computer_type_policy: [
        "Updating computer policies",
        "Updated computer policies",
        "monitor",
      ],
      create_otel_destination: [
        "Adding observability destination",
        "Added observability destination",
        "chart",
        (c) =>
          truncateText(
            getString(c.args, "name") ?? getString(c.args, "preset"),
            44
          ),
      ],
      update_otel_destination: [
        "Updating observability destination",
        "Updated observability destination",
        "chart",
        (c) => truncateText(getString(c.args, "name"), 44),
      ],
      delete_otel_destination: [
        "Deleting observability destination",
        "Deleted observability destination",
        "trash",
      ],
      test_otel_destination: [
        "Testing observability destination",
        "Tested observability destination",
        "chart",
      ],
      export_session_otel: [
        "Exporting session trace",
        "Exported session trace",
        "chart",
      ],
    },
    fallback: ["Updating workspace settings", "Updated workspace settings", "sliders"],
  },

  platform_delete: {
    actions: {
      delete_agent: ["Deleting agent", "Deleted agent", "trash", agentNameOf],
      delete_branch: ["Deleting branch", "Deleted branch", "trash"],
      delete_environment: ["Deleting environment", "Deleted environment", "trash"],
      delete_feedback: ["Deleting feedback", "Deleted feedback", "trash"],
      delete_knowledge_base: [
        "Deleting knowledge base",
        "Deleted knowledge base",
        "trash",
      ],
      soft_delete_kb_entry: [
        "Deleting document",
        "Deleted document",
        "trash",
        (c) => formatCompactPath(getString(c.args, "path")),
      ],
      purge_kb_entry: [
        "Deleting document",
        "Deleted document",
        "trash",
        (c) => formatCompactPath(getString(c.args, "path")),
      ],
      delete_skill: ["Deleting skill", "Deleted skill", "trash"],
      delete_plugin: ["Deleting plugin", "Deleted plugin", "trash"],
      delete_eval: ["Deleting evaluation", "Deleted evaluation", "trash"],
      delete_test_case: ["Deleting test case", "Deleted test case", "trash"],
      delete_benchmark: ["Deleting benchmark", "Deleted benchmark", "trash"],
      delete_mcp_server: ["Deleting MCP server", "Deleted MCP server", "trash"],
      delete_cli_bundle: ["Deleting CLI bundle", "Deleted CLI bundle", "trash"],
      delete_embed_config: [
        "Deleting UI Studio setup",
        "Deleted UI Studio setup",
        "trash",
      ],
      delete_member: ["Removing member", "Removed member", "trash"],
      delete_invitation: ["Revoking invitation", "Revoked invitation", "trash"],
      archive_session: ["Archiving session", "Archived session", "message"],
    },
    fallback: ["Deleting resource", "Deleted resource", "trash"],
  },
};
