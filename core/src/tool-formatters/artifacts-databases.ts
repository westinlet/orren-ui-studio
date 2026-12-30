import type { ToolLookupContext, VerbSpec } from "./types";

function formatArtifactTool(
  toolName: string,
  args: Record<string, unknown> | null
): VerbSpec | null {
  switch (toolName) {
    case "artifact_list":
      return {
        present: "Browsing artifacts",
        past: "Browsed artifacts",
        detail: typeof args?.folderPath === "string" ? args.folderPath : undefined,
        icon: "file",
        kind: "builtin",
      };
    case "artifact_search":
      return {
        present: "Searching artifacts",
        past: "Searched artifacts",
        detail: typeof args?.query === "string" ? args.query : undefined,
        icon: "search",
        kind: "builtin",
      };
    case "artifact_read":
      return {
        present: "Reading artifact",
        past: "Read artifact",
        icon: "file",
        kind: "builtin",
      };
    case "artifact_create_page":
      return {
        present: "Creating page",
        past: "Created page",
        detail: typeof args?.title === "string" ? args.title : undefined,
        icon: "file-edit",
        kind: "builtin",
      };
    case "artifact_edit_page":
      return {
        present: "Editing page",
        past: "Edited page",
        detail: typeof args?.title === "string" ? args.title : undefined,
        icon: "file-edit",
        kind: "builtin",
      };
    case "artifact_mkdir":
      return {
        present: "Creating folder",
        past: "Created folder",
        detail: typeof args?.path === "string" ? args.path : undefined,
        icon: "file-edit",
        kind: "builtin",
      };
    case "artifact_move":
      return {
        present: "Moving artifact",
        past: "Moved artifact",
        detail:
          typeof args?.newName === "string"
            ? args.newName
            : typeof args?.targetFolderPath === "string"
              ? args.targetFolderPath
              : undefined,
        icon: "file-edit",
        kind: "builtin",
      };
    case "artifact_tag":
      return {
        present: "Tagging artifact",
        past: "Tagged artifact",
        icon: "file-edit",
        kind: "builtin",
      };
    case "artifact_trash":
      return {
        present: args?.restore ? "Restoring artifact" : "Trashing artifact",
        past: args?.restore ? "Restored artifact" : "Trashed artifact",
        icon: "file-edit",
        kind: "builtin",
      };
    case "artifact_list_comments":
      return {
        present: "Reading review comments",
        past: "Read review comments",
        icon: "message",
        kind: "builtin",
      };
    case "artifact_reply_comment":
    case "artifact_address_comment":
      return {
        present: "Replying to review comment",
        past: "Replied to review comment",
        icon: "message",
        kind: "builtin",
      };
    case "artifact_save_image":
      return {
        present: "Saving image artifact",
        past: "Saved image artifact",
        detail: typeof args?.title === "string" ? args.title : undefined,
        icon: "image",
        kind: "builtin",
      };
    default:
      return null;
  }
}

const STATIC_DB_TOOLS: Record<string, readonly [present: string, past: string]> = {
  db_list_databases: ["Listing databases", "Listed databases"],
  db_delete_database: ["Deleting database", "Deleted database"],
  db_describe_database: ["Inspecting database schema", "Inspected database schema"],
  db_delete_table: ["Deleting table", "Deleted table"],
  db_list_snapshots: ["Listing table snapshots", "Listed table snapshots"],
  db_restore_snapshot: ["Restoring table snapshot", "Restored table snapshot"],
  db_query: ["Querying table", "Queried table"],
  db_sql_query: ["Running read-only SQL", "Ran read-only SQL"],
  db_get_row: ["Reading row", "Read row"],
  db_insert_row: ["Inserting row", "Inserted row"],
  db_update_row: ["Updating row", "Updated row"],
  db_delete_row: ["Deleting row", "Deleted row"],
  db_bulk_upsert: ["Updating rows", "Updated rows"],
  db_bulk_update: ["Updating rows", "Updated rows"],
  db_bulk_delete: ["Bulk deleting rows", "Bulk deleted rows"],
  db_import_file: ["Importing rows", "Imported rows"],
};

function formatDatabaseTool(
  toolName: string,
  args: Record<string, unknown> | null
): VerbSpec | null {
  if (toolName === "db_create_database") {
    return {
      present: "Creating database",
      past: "Created database",
      detail: typeof args?.name === "string" ? args.name : undefined,
      icon: "database",
      kind: "builtin",
    };
  }
  if (toolName === "db_create_table") {
    return {
      present: "Creating table",
      past: "Created table",
      detail: typeof args?.name === "string" ? args.name : undefined,
      icon: "database",
      kind: "builtin",
    };
  }
  if (toolName === "db_alter_table") {
    return {
      present: args?.dryRun ? "Previewing schema change" : "Updating table schema",
      past: args?.dryRun ? "Previewed schema change" : "Updated table schema",
      icon: "database",
      kind: "builtin",
    };
  }
  const entry = STATIC_DB_TOOLS[toolName];
  if (!entry) return null;
  return {
    present: entry[0],
    past: entry[1],
    icon: "database",
    kind: "builtin",
  };
}

const STATIC_BLOG_TOOLS: Record<
  string,
  readonly [present: string, past: string, icon: "file" | "file-edit" | "image"]
> = {
  blog_list_posts: ["Listing blog posts", "Listed blog posts", "file"],
  blog_get_post: ["Reading blog post", "Read blog post", "file"],
  blog_create_post: ["Creating blog post", "Created blog post", "file-edit"],
  blog_update_post: ["Updating blog post", "Updated blog post", "file-edit"],
  blog_publish_post: ["Publishing blog post", "Published blog post", "file-edit"],
  blog_unpublish_post: ["Unpublishing blog post", "Unpublished blog post", "file-edit"],
  blog_delete_post: ["Deleting blog post", "Deleted blog post", "file-edit"],
  blog_upload_image: ["Uploading blog image", "Uploaded blog image", "image"],
  blog_list_media: ["Listing blog media", "Listed blog media", "image"],
};

function formatBlogTool(
  toolName: string,
  args: Record<string, unknown> | null
): VerbSpec | null {
  const entry = STATIC_BLOG_TOOLS[toolName];
  if (!entry) return null;
  const detail =
    typeof args?.title === "string"
      ? args.title
      : typeof args?.slug === "string"
        ? args.slug
        : typeof args?.filename === "string"
          ? args.filename
          : undefined;
  return {
    present: entry[0],
    past: entry[1],
    detail,
    icon: entry[2],
    kind: "builtin",
  };
}

export function formatArtifactOrDatabaseTool(
  toolName: string,
  ctx: ToolLookupContext
): VerbSpec | null {
  return (
    formatArtifactTool(toolName, ctx.args) ??
    formatDatabaseTool(toolName, ctx.args) ??
    formatBlogTool(toolName, ctx.args)
  );
}
