import type { ToolLookupContext, VerbSpec } from "./types";
import {
  extractDomainFromUrl,
  formatCompactPath,
  getString,
  truncateText,
} from "./helpers";

function formatFileAndShellTool(
  toolName: string,
  args: Record<string, unknown> | null
): VerbSpec | null {
  switch (toolName) {
    case "bash": {
      const rawCmd = getString(args, "command");
      const firstLine = rawCmd?.split(/\r?\n/)[0]?.trim();
      return {
        present: "Running command",
        past: "Ran command",
        detail: truncateText(firstLine, 48),
        icon: "terminal",
        kind: "builtin",
      };
    }
    case "read":
    case "read_file":
      return {
        present: "Reading file",
        past: "Read file",
        detail: formatCompactPath(
          getString(args, "path") ?? getString(args, "filePath")
        ),
        icon: "file",
        kind: "builtin",
      };
    case "write":
    case "write_file":
      return {
        present: "Writing file",
        past: "Wrote file",
        detail: formatCompactPath(
          getString(args, "path") ?? getString(args, "filePath")
        ),
        icon: "file-edit",
        kind: "builtin",
      };
    case "edit":
    case "edit_file":
      return {
        present: "Editing file",
        past: "Edited file",
        detail: formatCompactPath(
          getString(args, "path") ?? getString(args, "filePath")
        ),
        icon: "file-edit",
        kind: "builtin",
      };
    case "grep":
    case "search_files":
      return {
        present: "Searching files",
        past: "Searched files",
        detail: truncateText(
          getString(args, "pattern") ?? getString(args, "query"),
          44
        ),
        icon: "search",
        kind: "builtin",
      };
    case "find":
      return {
        present: "Finding files",
        past: "Found files",
        detail:
          truncateText(getString(args, "pattern"), 44) ??
          formatCompactPath(getString(args, "path")),
        icon: "search",
        kind: "builtin",
      };
    case "ls":
    case "list_files":
      return {
        present: "Listing files",
        past: "Listed files",
        detail: formatCompactPath(getString(args, "path")),
        icon: "folder",
        kind: "builtin",
      };
    case "read_pdf_pages":
      return {
        present: "Reading PDF",
        past: "Read PDF",
        detail: formatCompactPath(
          getString(args, "path") ?? getString(args, "file")
        ),
        icon: "file",
        kind: "builtin",
      };
    case "list_skill_files":
      return {
        present: "Listing skill files",
        past: "Listed skill files",
        detail: truncateText(
          getString(args, "skillSlug") ?? getString(args, "skill"),
          40
        ),
        icon: "folder",
        kind: "builtin",
      };
    case "read_skill_file":
      return {
        present: "Reading skill file",
        past: "Read skill file",
        detail: formatCompactPath(getString(args, "path")),
        icon: "file",
        kind: "builtin",
      };
    default:
      return null;
  }
}

function formatDesktopTool(
  toolName: string,
  args: Record<string, unknown> | null
): VerbSpec | null {
  switch (toolName) {
    case "desktop_screenshot":
      return {
        present: "Taking screenshot",
        past: "Took screenshot",
        icon: "monitor",
        kind: "builtin",
      };
    case "desktop_click":
      return {
        present: "Clicking on screen",
        past: "Clicked on screen",
        icon: "monitor",
        kind: "builtin",
      };
    case "desktop_move":
      return {
        present: "Moving cursor",
        past: "Moved cursor",
        icon: "monitor",
        kind: "builtin",
      };
    case "desktop_drag":
      return {
        present: "Dragging on screen",
        past: "Dragged on screen",
        icon: "monitor",
        kind: "builtin",
      };
    case "desktop_type":
      return {
        present: "Typing text",
        past: "Typed text",
        detail: truncateText(getString(args, "text"), 36),
        icon: "monitor",
        kind: "builtin",
      };
    case "desktop_key":
      return {
        present: "Pressing key",
        past: "Pressed key",
        detail: truncateText(
          getString(args, "key") ?? getString(args, "keys"),
          30
        ),
        icon: "monitor",
        kind: "builtin",
      };
    case "desktop_scroll":
      return {
        present: "Scrolling screen",
        past: "Scrolled screen",
        icon: "monitor",
        kind: "builtin",
      };
    case "desktop_open_url":
      return {
        present: "Opening URL",
        past: "Opened URL",
        detail: extractDomainFromUrl(getString(args, "url")),
        icon: "globe",
        kind: "builtin",
      };
    default:
      return null;
  }
}

export function formatSandboxOrFileTool(
  toolName: string,
  ctx: ToolLookupContext
): VerbSpec | null {
  return (
    formatFileAndShellTool(toolName, ctx.args) ??
    formatDesktopTool(toolName, ctx.args)
  );
}
