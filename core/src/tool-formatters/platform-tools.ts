import type { ToolLookupContext, VerbSpec } from "./types";
import { getString } from "./helpers";
import type { ActionSpec, PlatformActionContext } from "./platform-tools-shared";
import { PLATFORM_CORE_TABLES } from "./platform-tools-core";
import { PLATFORM_RESOURCE_TABLES } from "./platform-tools-resources";

function toPlatformVerb(
  spec: ActionSpec,
  ctx: PlatformActionContext
): VerbSpec {
  return {
    present: spec[0],
    past: spec[1],
    icon: spec[2],
    detail: spec[3]?.(ctx),
    kind: "platform",
  };
}

export function formatPlatformTool(
  toolName: string,
  ctx: ToolLookupContext
): VerbSpec | null {
  const table =
    PLATFORM_CORE_TABLES[toolName] ?? PLATFORM_RESOURCE_TABLES[toolName];
  if (!table) return null;
  const action = getString(ctx.args, "action") ?? "";
  const actionCtx: PlatformActionContext = { ...ctx, action };
  const entry = table.actions[action] ?? table.fallback;
  return toPlatformVerb(entry, actionCtx);
}
