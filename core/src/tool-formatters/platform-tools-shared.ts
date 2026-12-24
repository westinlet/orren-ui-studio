import type { OrrenToolCallIconKind, ToolLookupContext } from "./types";
import {
  formatCompactPath,
  getNestedString,
  getString,
  resolveAgentName,
  truncateText,
} from "./helpers";

export interface PlatformActionContext extends ToolLookupContext {
  action: string;
}

export type DetailFn = (ctx: PlatformActionContext) => string | undefined;

export type ActionSpec = readonly [
  present: string,
  past: string,
  icon: OrrenToolCallIconKind,
  detail?: DetailFn,
];

export interface PlatformToolTable {
  actions: Record<string, ActionSpec>;
  fallback: ActionSpec;
}

export const agentNameOf: DetailFn = (c) =>
  resolveAgentName(c.args, c.result, c.agentNamesById);

export const branchNameOf = (c: PlatformActionContext, allowNameArg = false) =>
  truncateText(
    (allowNameArg ? getString(c.args, "name") : undefined) ??
      getString(c.args, "branchName") ??
      getNestedString(c.result, "branch", "name"),
    44
  );

export const envNameOf = (c: PlatformActionContext, includeSlugArg = false) =>
  getNestedString(c.result, "environment", "name") ??
  getString(c.args, "environmentSlug") ??
  (includeSlugArg ? getString(c.args, "slug") : undefined);

export const kbDocDetailOf: DetailFn = (c) =>
  truncateText(getString(c.args, "title"), 44) ??
  formatCompactPath(getString(c.args, "path"));

export const namedOf =
  (nestedKeys: readonly string[]): DetailFn =>
  (c) => {
    let val = getString(c.args, "name");
    for (const key of nestedKeys) {
      val = val ?? getNestedString(c.result, key, "name");
    }
    return truncateText(val, 44);
  };
