import {
  getNestedString,
  getNumber,
  getString,
  truncateText,
} from "./helpers";
import type { PlatformToolTable } from "./platform-tools-shared";
import { agentNameOf, branchNameOf, envNameOf } from "./platform-tools-shared";

export const PLATFORM_CORE_TABLES: Record<string, PlatformToolTable> = {
  workspace_read: {
    actions: {
      whoami: ["Checking workspace identity", "Checked workspace identity", "sliders"],
      org_overview: [
        "Inspecting workspace",
        "Inspected workspace",
        "sliders",
        (c) => truncateText(getNestedString(c.result, "organization", "name"), 44),
      ],
      list_providers: ["Listing LLM providers", "Listed LLM providers", "sliders"],
      get_provider: [
        "Inspecting LLM provider",
        "Inspected LLM provider",
        "sliders",
        (c) => {
          const pid = getString(c.args, "providerId");
          return truncateText(
            getNestedString(c.result, "provider", "name") ??
              (pid === "orren" ? "Orren" : undefined),
            44
          );
        },
      ],
      list_models: ["Listing available models", "Listed available models", "sparkles"],
      get_model: [
        "Inspecting model",
        "Inspected model",
        "sparkles",
        (c) =>
          truncateText(
            getNestedString(c.result, "model", "name") ??
              getString(c.args, "modelId"),
            44
          ),
      ],
      list_computer_types: ["Listing computer tiers", "Listed computer tiers", "monitor"],
      get_computer_type: [
        "Inspecting computer tier",
        "Inspected computer tier",
        "monitor",
        (c) =>
          truncateText(
            getNestedString(c.result, "computerType", "name") ??
              getString(c.args, "computerTypeSlug"),
            44
          ),
      ],
      list_members: ["Listing workspace members", "Listed workspace members", "sliders"],
      get_member: [
        "Inspecting member",
        "Inspected member",
        "sliders",
        (c) =>
          truncateText(
            getNestedString(c.result, "member", "name") ??
              getNestedString(c.result, "member", "email"),
            44
          ),
      ],
      list_invitations: ["Listing invitations", "Listed invitations", "sliders"],
      list_otel_destinations: [
        "Listing observability destinations",
        "Listed observability destinations",
        "chart",
      ],
      list_otel_deliveries: [
        "Listing observability deliveries",
        "Listed observability deliveries",
        "chart",
      ],
    },
    fallback: ["Inspecting workspace", "Inspected workspace", "sliders"],
  },

  agents_read: {
    actions: {
      list_agents: ["Listing agents", "Listed agents", "bot"],
      get_agent: ["Inspecting agent", "Inspected agent", "bot", agentNameOf],
      list_versions: [
        "Listing agent versions",
        "Listed agent versions",
        "bot",
        agentNameOf,
      ],
      get_version: [
        "Inspecting agent version",
        "Inspected agent version",
        "bot",
        (c) => {
          const agent = agentNameOf(c);
          const v = getNumber(c.args, "versionNumber");
          return agent && v !== undefined
            ? `${agent} v${v}`
            : v !== undefined
              ? `v${v}`
              : agent;
        },
      ],
      diff_versions: [
        "Comparing agent versions",
        "Compared agent versions",
        "branch",
        (c) => {
          const agent = agentNameOf(c);
          const fromV = getNumber(c.args, "fromVersionNumber");
          const toV = getNumber(c.args, "toVersionNumber");
          const range =
            fromV !== undefined && toV !== undefined
              ? `v${fromV} → v${toV}`
              : undefined;
          return agent && range ? `${agent} (${range})` : range ?? agent;
        },
      ],
    },
    fallback: ["Inspecting agents", "Inspected agents", "bot", agentNameOf],
  },

  agents_write: {
    actions: {
      create_agent: ["Creating agent", "Created agent", "bot", agentNameOf],
      update_agent: ["Modifying agent", "Modified agent", "bot", agentNameOf],
      set_mcp_servers: [
        "Updating agent tools",
        "Updated agent tools",
        "plug",
        agentNameOf,
      ],
      revert_version: [
        "Reverting agent",
        "Reverted agent",
        "bot",
        (c) => {
          const agent = agentNameOf(c);
          const v = getNumber(c.args, "versionNumber");
          return agent && v !== undefined
            ? `${agent} to v${v}`
            : v !== undefined
              ? `v${v}`
              : agent;
        },
      ],
    },
    fallback: ["Modifying agent", "Modified agent", "bot", agentNameOf],
  },

  branches_read: {
    actions: {
      list_branches: ["Listing branches", "Listed branches", "branch", agentNameOf],
      get_branch: [
        "Inspecting branch",
        "Inspected branch",
        "branch",
        (c) => branchNameOf(c),
      ],
      get_merge_preview: [
        "Previewing branch merge",
        "Previewed branch merge",
        "branch",
        (c) => branchNameOf(c) ?? agentNameOf(c),
      ],
    },
    fallback: [
      "Inspecting branches",
      "Inspected branches",
      "branch",
      (c) => branchNameOf(c) ?? agentNameOf(c),
    ],
  },

  branches_write: {
    actions: {
      create_branch: [
        "Creating branch",
        "Created branch",
        "branch",
        (c) => branchNameOf(c, true),
      ],
      commit_branch: [
        "Committing to branch",
        "Committed to branch",
        "branch",
        (c) => branchNameOf(c) ?? agentNameOf(c),
      ],
      merge_branch: [
        "Merging branch",
        "Merged branch",
        "branch",
        (c) =>
          truncateText(getNestedString(c.result, "sourceBranch", "name"), 44) ??
          branchNameOf(c) ??
          agentNameOf(c),
      ],
    },
    fallback: [
      "Updating branch",
      "Updated branch",
      "branch",
      (c) => branchNameOf(c) ?? agentNameOf(c),
    ],
  },

  governance_read: {
    actions: {
      get_org_governance: [
        "Reading governance policy",
        "Read governance policy",
        "shield",
      ],
      get_agent_protection: [
        "Checking agent protection",
        "Checked agent protection",
        "shield",
        agentNameOf,
      ],
      list_change_requests: [
        "Listing change requests",
        "Listed change requests",
        "branch",
        agentNameOf,
      ],
      get_change_request: [
        "Inspecting change request",
        "Inspected change request",
        "branch",
        (c) => truncateText(getNestedString(c.result, "changeRequest", "title"), 44),
      ],
      list_merge_queue: [
        "Checking merge queue",
        "Checked merge queue",
        "branch",
        agentNameOf,
      ],
      list_release_queue: [
        "Checking release queue",
        "Checked release queue",
        "rocket",
        agentNameOf,
      ],
    },
    fallback: ["Checking governance", "Checked governance", "shield"],
  },

  governance_write: {
    actions: {
      create_change_request: [
        "Creating change request",
        "Created change request",
        "branch",
        (c) =>
          truncateText(
            getString(c.args, "title") ??
              getNestedString(c.result, "changeRequest", "title"),
            44
          ),
      ],
      update_change_request: [
        "Updating change request",
        "Updated change request",
        "branch",
        (c) =>
          truncateText(
            getString(c.args, "title") ??
              getNestedString(c.result, "changeRequest", "title"),
            44
          ),
      ],
      add_comment: [
        "Commenting on change request",
        "Commented on change request",
        "message",
      ],
      submit_review: ["Submitting review", "Submitted review", "shield"],
      dismiss_review: ["Dismissing review", "Dismissed review", "shield"],
      enqueue_merge: [
        "Queueing branch merge",
        "Queued branch merge",
        "branch",
        agentNameOf,
      ],
      cancel_merge_queue: [
        "Cancelling queued merge",
        "Cancelled queued merge",
        "branch",
      ],
      enqueue_release: [
        "Queueing release",
        "Queued release",
        "rocket",
        agentNameOf,
      ],
      cancel_release_queue: [
        "Cancelling queued release",
        "Cancelled queued release",
        "rocket",
      ],
      update_agent_protection: [
        "Updating agent protection",
        "Updated agent protection",
        "shield",
        agentNameOf,
      ],
      update_org_governance: [
        "Updating governance policy",
        "Updated governance policy",
        "shield",
      ],
    },
    fallback: ["Updating governance", "Updated governance", "shield"],
  },

  environments_read: {
    actions: {
      list_environments: ["Listing environments", "Listed environments", "rocket"],
      get_environment: [
        "Inspecting environment",
        "Inspected environment",
        "rocket",
        (c) => truncateText(envNameOf(c), 44),
      ],
      list_release_history: [
        "Listing release history",
        "Listed release history",
        "rocket",
        (c) => truncateText(envNameOf(c) ?? agentNameOf(c), 44),
      ],
      get_rollout: [
        "Inspecting rollout",
        "Inspected rollout",
        "rocket",
        (c) => truncateText(agentNameOf(c) ?? envNameOf(c), 44),
      ],
      get_rollout_comparison: [
        "Comparing rollout versions",
        "Compared rollout versions",
        "chart",
        (c) => truncateText(agentNameOf(c) ?? envNameOf(c), 44),
      ],
    },
    fallback: ["Inspecting environments", "Inspected environments", "rocket"],
  },

  releases_write: {
    actions: {
      create_environment: [
        "Creating environment",
        "Created environment",
        "rocket",
        (c) => truncateText(getString(c.args, "name") ?? envNameOf(c, true), 44),
      ],
      update_environment: [
        "Updating environment",
        "Updated environment",
        "rocket",
        (c) => truncateText(getString(c.args, "name") ?? envNameOf(c, true), 44),
      ],
      publish_version: [
        "Publishing agent",
        "Published agent",
        "rocket",
        (c) => {
          const v = getNumber(c.args, "versionNumber");
          const env = envNameOf(c, true);
          const parts = [
            agentNameOf(c),
            v !== undefined ? `v${v}` : undefined,
            env ? `to ${env}` : undefined,
          ].filter(Boolean);
          return truncateText(parts.join(" "), 48);
        },
      ],
      unpublish_agent: [
        "Unpublishing agent",
        "Unpublished agent",
        "rocket",
        (c) => truncateText(agentNameOf(c) ?? envNameOf(c, true), 44),
      ],
      create_release_tag: [
        "Tagging release",
        "Tagged release",
        "rocket",
        (c) => truncateText(getString(c.args, "name"), 44),
      ],
      update_rollout: [
        "Updating rollout",
        "Updated rollout",
        "rocket",
        (c) => truncateText(agentNameOf(c) ?? envNameOf(c, true), 44),
      ],
    },
    fallback: [
      "Updating release",
      "Updated release",
      "rocket",
      (c) => truncateText(agentNameOf(c) ?? envNameOf(c, true), 44),
    ],
  },

  sessions_read: {
    actions: {
      list_sessions: ["Listing sessions", "Listed sessions", "message", agentNameOf],
      get_session: [
        "Reading session",
        "Read session",
        "message",
        (c) => truncateText(getNestedString(c.result, "session", "title"), 44),
      ],
      list_runs: ["Listing runs", "Listed runs", "message"],
      get_run: ["Inspecting run", "Inspected run", "message"],
    },
    fallback: ["Reading sessions", "Read sessions", "message"],
  },

  sessions_write: {
    actions: {
      create_session: [
        "Starting session",
        "Started session",
        "message",
        (c) => truncateText(getString(c.args, "title") ?? agentNameOf(c), 44),
      ],
      set_reasoning_effort: [
        "Updating reasoning effort",
        "Updated reasoning effort",
        "sliders",
        (c) => getString(c.args, "reasoningEffort"),
      ],
      send_message: ["Sending session message", "Sent session message", "message"],
      steer_session: ["Steering session", "Steered session", "message"],
      cancel_run: ["Cancelling run", "Cancelled run", "message"],
      compact_session: ["Compacting session", "Compacted session", "message"],
      pause_session: ["Pausing computer", "Paused computer", "monitor"],
      archive_session: ["Archiving session", "Archived session", "message"],
      unarchive_session: ["Restoring session", "Restored session", "message"],
    },
    fallback: ["Updating session", "Updated session", "message"],
  },
};
