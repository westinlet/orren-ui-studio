import { marked } from "marked";
import TurndownService from "turndown";

marked.setOptions({
  gfm: true,
  breaks: false,
});

const ALLOWED_HTML_TAGS = new Set([
  "p",
  "br",
  "hr",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "ins",
  "sub",
  "sup",
  "code",
  "pre",
  "blockquote",
  "ul",
  "ol",
  "li",
  "a",
  "img",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "mark",
  "span",
  "div",
  "dl",
  "dt",
  "dd",
  "details",
  "summary",
  "kbd",
  "abbr",
  "cite",
  "q",
  "small",
  "caption",
  "colgroup",
  "col",
]);

const VOID_HTML_TAGS = new Set(["br", "hr", "img", "col"]);

const DANGEROUS_CONTENT_TAGS = [
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "svg",
  "math",
  "form",
  "noscript",
  "template",
  "textarea",
  "title",
  "applet",
  "frame",
  "frameset",
];

const GLOBAL_ALLOWED_ATTRS = new Set(["class", "title", "dir", "lang"]);

const ALLOWED_CLASS_TOKEN_RE =
  /^(?:orren-review-mark(?:-(?:open|addressed|active))?|language-[a-z0-9_+-]{1,32})$/i;

const TAG_ALLOWED_ATTRS: Record<string, ReadonlySet<string>> = {
  a: new Set(["href", "target", "rel"]),
  img: new Set([
    "src",
    "alt",
    "width",
    "height",
    "loading",
    "data-orren-artifact-id",
  ]),
  ul: new Set(["data-type"]),
  li: new Set(["data-type", "data-checked"]),
  mark: new Set(["data-orren-comment-id"]),
  th: new Set(["colspan", "rowspan", "align"]),
  td: new Set(["colspan", "rowspan", "align"]),
  ol: new Set(["start", "type"]),
  details: new Set(["open"]),
};

function decodeHtmlEntitiesForValidation(raw: string): string {
  let current = raw;
  for (let i = 0; i < 3; i += 1) {
    const next = current
      .replace(/&#x([0-9a-f]+);?/gi, (_m, hex: string) => {
        const cp = Number.parseInt(hex, 16);
        return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff
          ? String.fromCodePoint(cp)
          : "";
      })
      .replace(/&#([0-9]+);?/g, (_m, dec: string) => {
        const cp = Number.parseInt(dec, 10);
        return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff
          ? String.fromCodePoint(cp)
          : "";
      })
      .replace(/&colon;?/gi, ":")
      .replace(/&tab;?/gi, "\t")
      .replace(/&newline;?/gi, "\n")
      .replace(/&amp;?/gi, "&")
      .replace(/&lt;?/gi, "<")
      .replace(/&gt;?/gi, ">")
      .replace(/&quot;?/gi, '"')
      .replace(/&#39;|&apos;?/gi, "'");
    if (next === current) break;
    current = next;
  }
  return current;
}

function escapeHtmlAttrValue(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function isSafeMarkdownHref(rawValue: string): boolean {
  const decoded = decodeHtmlEntitiesForValidation(rawValue).trim();
  if (!decoded || decoded.includes("\\")) return false;
  // Strip ASCII control characters and whitespace before scheme inspection
  const normalized = decoded.replace(/[\u0000-\u0020\u007f]+/g, "");
  if (!normalized || normalized.includes("\\")) return false;
  if (normalized.startsWith("//")) {
    return false;
  }
  if (
    normalized.startsWith("#") ||
    normalized.startsWith("/") ||
    normalized.startsWith("./") ||
    normalized.startsWith("../")
  ) {
    return !/[\u0000-\u001f\u007f]/.test(decoded);
  }
  const lower = normalized.toLowerCase();
  const schemeMatch = /^([a-z][a-z0-9+.-]*):/.exec(lower);
  if (!schemeMatch) {
    // Relative path without leading slash (e.g., "docs/guide.md")
    return !lower.includes(":") && !/[\u0000-\u001f\u007f]/.test(decoded);
  }
  const scheme = schemeMatch[1];
  return scheme === "https" || scheme === "http" || scheme === "mailto";
}

function isSafeMarkdownImageSrc(rawValue: string): boolean {
  const decoded = decodeHtmlEntitiesForValidation(rawValue).trim();
  if (!decoded || decoded.includes("\\")) return false;
  const normalized = decoded.replace(/[\u0000-\u0020\u007f]+/g, "");
  if (!normalized || normalized.includes("\\") || normalized.startsWith("//")) {
    return false;
  }
  if (
    normalized.startsWith("/") ||
    normalized.startsWith("./") ||
    normalized.startsWith("../")
  ) {
    return !/[\u0000-\u001f\u007f]/.test(decoded);
  }
  const lower = normalized.toLowerCase();
  if (lower.startsWith("orren-artifact://")) {
    return /^[a-z0-9_-]+$/i.test(normalized.slice("orren-artifact://".length));
  }
  if (lower.startsWith("data:")) {
    // Allow strictly safe raster data URIs; block data:text/html and data:image/svg+xml
    return /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=]+$/i.test(
      normalized
    );
  }
  const schemeMatch = /^([a-z][a-z0-9+.-]*):/.exec(lower);
  if (!schemeMatch) {
    return !lower.includes(":") && !/[\u0000-\u001f\u007f]/.test(decoded);
  }
  return schemeMatch[1] === "https" || schemeMatch[1] === "http";
}

function sanitizeAttribute(
  tagName: string,
  attrName: string,
  rawVal: string
): [string, string] | null {
  const name = attrName.toLowerCase();
  // Explicitly reject all event handlers and dangerous attributes
  if (
    name.startsWith("on") ||
    name === "srcdoc" ||
    name === "style" ||
    name === "action" ||
    name === "formaction" ||
    name === "xlink:href" ||
    name === "xmlns"
  ) {
    return null;
  }
  const tagSpecific = TAG_ALLOWED_ATTRS[tagName];
  if (!GLOBAL_ALLOWED_ATTRS.has(name) && !tagSpecific?.has(name)) {
    return null;
  }

  const decoded = decodeHtmlEntitiesForValidation(rawVal).trim();

  if (tagName === "a" && name === "href") {
    return isSafeMarkdownHref(rawVal) ? ["href", decoded] : null;
  }
  if (tagName === "a" && name === "target") {
    return decoded === "_blank" ? ["target", "_blank"] : null;
  }
  if (tagName === "a" && name === "rel") {
    return ["rel", "noopener noreferrer"];
  }
  if (tagName === "img" && name === "src") {
    return isSafeMarkdownImageSrc(rawVal) ? ["src", decoded] : null;
  }
  if (name === "class") {
    const allowedTokens = decoded
      .split(/\s+/)
      .filter((token) => ALLOWED_CLASS_TOKEN_RE.test(token));
    return allowedTokens.length > 0 ? ["class", allowedTokens.join(" ")] : null;
  }
  if (name === "data-type") {
    if (tagName === "ul" && decoded === "taskList") return [name, "taskList"];
    if (tagName === "li" && decoded === "taskItem") return [name, "taskItem"];
    return null;
  }
  if (name === "data-checked") {
    return decoded === "true" || decoded === "false" ? [name, decoded] : null;
  }
  if (name === "align") {
    const lower = decoded.toLowerCase();
    return lower === "left" || lower === "center" || lower === "right"
      ? [name, lower]
      : null;
  }
  if (name === "width" || name === "height" || name === "colspan" || name === "rowspan" || name === "start") {
    return /^\d{1,5}$/.test(decoded) ? [name, decoded] : null;
  }
  if (name === "loading") {
    return decoded === "lazy" || decoded === "eager" ? [name, decoded] : null;
  }
  if (name === "data-orren-comment-id" || name === "data-orren-artifact-id") {
    return /^[a-zA-Z0-9_:-]{1,128}$/.test(decoded) ? [name, decoded] : null;
  }
  if (name === "open") {
    return ["open", ""];
  }
  return [name, decoded];
}

function parseAndSanitizeTagAttributes(
  tagName: string,
  attrSource: string
): string {
  const attrs = new Map<string, string>();
  const attrRe =
    /([a-zA-Z][a-zA-Z0-9_:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(attrSource)) !== null) {
    const attrName = match[1];
    if (!attrName) continue;
    const rawVal = match[2] ?? match[3] ?? match[4] ?? match[5] ?? "";
    const sanitized = sanitizeAttribute(tagName, attrName, rawVal);
    if (sanitized) {
      attrs.set(sanitized[0], sanitized[1]);
    }
  }
  if (tagName === "a" && attrs.get("target") === "_blank") {
    attrs.set("rel", "noopener noreferrer");
  }
  const serialized: string[] = [];
  for (const [k, v] of attrs.entries()) {
    serialized.push(
      k === "open" ? "open" : `${k}="${escapeHtmlAttrValue(v)}"`
    );
  }
  return serialized.length > 0 ? ` ${serialized.join(" ")}` : "";
}

const RAW_TEXT_DANGEROUS_TAGS = [
  "script",
  "style",
  "iframe",
  "noscript",
  "template",
  "textarea",
  "title",
];

function stripDangerousContentBlocks(input: string): string {
  let current = input;
  const tagPattern = DANGEROUS_CONTENT_TAGS.join("|");
  const rawTextPattern = RAW_TEXT_DANGEROUS_TAGS.join("|");
  const blockRe = new RegExp(
    `<(${tagPattern})(?:[\\s/][^>]*)?>[\\s\\S]*?<\\/\\s*\\1(?:[\\s/][^>]*)?>`,
    "gi"
  );
  const unclosedRawRe = new RegExp(
    `<(${rawTextPattern})(?:[\\s/][^>]*)?>[\\s\\S]*$`,
    "gi"
  );
  const residualTagRe = new RegExp(
    `<\\/?\\s*(?:${tagPattern})(?:[\\s/][^>]*)?>`,
    "gi"
  );
  const commentRe = /<!--[\s\S]*?-->/g;
  const unclosedCommentRe = /<!--[\s\S]*$/g;

  for (let i = 0; i < 32; i += 1) {
    const next = current
      .replace(commentRe, "")
      .replace(unclosedCommentRe, "")
      .replace(blockRe, "")
      .replace(unclosedRawRe, "")
      .replace(residualTagRe, "");
    if (next === current) break;
    current = next;
  }
  return current;
}

/**
 * Pure allowlist-based HTML sanitizer for Markdown-rendered HTML.
 * Strips dangerous elements (`script`, `iframe`, `object`, `embed`, `svg`, `math`,
 * `style`, `form`, `meta`, `base`, etc.), all `on*` event handler attributes,
 * `srcdoc`, inline `style`, and unsafe URL schemes (`javascript:`, `vbscript:`,
 * `data:text/html`, `data:image/svg+xml`).
 */
export function sanitizeMarkdownHtml(html: string): string {
  if (!html) return "";
  const withoutDangerous = stripDangerousContentBlocks(html);

  let out = "";
  let idx = 0;
  const len = withoutDangerous.length;

  while (idx < len) {
    const lt = withoutDangerous.indexOf("<", idx);
    if (lt === -1) {
      out += withoutDangerous.slice(idx);
      break;
    }
    if (lt > idx) {
      out += withoutDangerous.slice(idx, lt);
    }

    // Find tag end while respecting quoted attribute values
    let cursor = lt + 1;
    let quote: string | null = null;
    while (cursor < len) {
      const ch = withoutDangerous[cursor];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === ">") {
        break;
      }
      cursor += 1;
    }

    if (cursor >= len) {
      // Unclosed `<...` or unclosed quote at EOF — escape ONLY this `<` and continue sanitizing the remainder
      out += "&lt;";
      idx = lt + 1;
      continue;
    }

    const inner = withoutDangerous.slice(lt + 1, cursor).trim();
    idx = cursor + 1;

    if (!inner || inner.startsWith("!") || inner.startsWith("?")) {
      continue;
    }

    const isClosing = inner.startsWith("/");
    const tagBody = isClosing ? inner.slice(1).trim() : inner;
    const tagMatch = /^([a-zA-Z][a-zA-Z0-9-]*)(?:[\s/]+([\s\S]*))?$/.exec(tagBody);
    if (!tagMatch) continue;

    const tagName = tagMatch[1]!.toLowerCase();
    if (!ALLOWED_HTML_TAGS.has(tagName)) continue;

    if (isClosing) {
      if (!VOID_HTML_TAGS.has(tagName)) {
        out += `</${tagName}>`;
      }
      continue;
    }

    const attrPart = (tagMatch[2] ?? "").replace(/\/\s*$/, "");
    const safeAttrs = parseAndSanitizeTagAttributes(tagName, attrPart);
    out += `<${tagName}${safeAttrs}>`;
  }

  return out;
}

function createTurndown(): TurndownService {
  const td = new TurndownService({
    headingStyle: "atx",
    codeBlockStyle: "fenced",
    bulletListMarker: "-",
    emDelimiter: "*",
    strongDelimiter: "**",
    hr: "---",
  });

  // Preserve GFM task lists from Tiptap (<ul data-type="taskList"><li data-checked="true">...)
  td.addRule("tiptapTaskItem", {
    filter: (node) =>
      node.nodeName === "LI" &&
      (node.getAttribute("data-type") === "taskItem" ||
        node.querySelector('input[type="checkbox"]') !== null),
    replacement: (content, node) => {
      const el = node as HTMLElement;
      const checkedAttr = el.getAttribute("data-checked");
      const checkbox = el.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
      const isChecked = checkedAttr === "true" || Boolean(checkbox?.checked);
      const clean = content
        .replace(/^\n+/, "")
        .replace(/\n+$/, "")
        .replace(/\n/gm, "\n  ");
      return `- [${isChecked ? "x" : " "}] ${clean}\n`;
    },
  });

  // Preserve GFM tables cleanly
  td.addRule("gfmTable", {
    filter: "table",
    replacement: (_content, node) => {
      const table = node as HTMLTableElement;
      const rows = Array.from(table.querySelectorAll("tr"));
      if (rows.length === 0) return "";
      const matrix = rows.map((tr) =>
        Array.from(tr.querySelectorAll("th,td")).map((cell) =>
          (cell.textContent || "").trim().replace(/\|/g, "\\|").replace(/\n+/g, " ")
        )
      );
      const colCount = Math.max(...matrix.map((r) => r.length), 1);
      const pad = (r: string[]) => {
        const out = [...r];
        while (out.length < colCount) out.push("");
        return out;
      };
      const header = pad(matrix[0] || []);
      const sep = header.map(() => "---");
      const body = matrix.slice(1).map(pad);
      const lines = [
        `| ${header.join(" | ")} |`,
        `| ${sep.join(" | ")} |`,
        ...body.map((r) => `| ${r.join(" | ")} |`),
      ];
      return `\n\n${lines.join("\n")}\n\n`;
    },
  });

  // Restore canonical `orren-artifact://<id>` when data-orren-artifact-id is present
  td.addRule("orrenArtifactImage", {
    filter: (node) =>
      node.nodeName === "IMG" &&
      Boolean(node.getAttribute("data-orren-artifact-id")),
    replacement: (_content, node) => {
      const el = node as HTMLElement;
      const id = el.getAttribute("data-orren-artifact-id");
      const alt = (el.getAttribute("alt") || "").replace(/[[\]]/g, "");
      return `![${alt}](orren-artifact://${id})`;
    },
  });

  return td;
}

const turndownSingleton = createTurndown();

export function artifactMarkdownToHtml(
  markdown: string,
  resolveArtifactImageUrl?: (artifactId: string) => string
): string {
  const src = (markdown || "").replace(/\r\n/g, "\n");
  if (!src.trim()) return "<p></p>";
  let html = marked.parse(src, { async: false }) as string;

  // Convert GFM checkbox lists into Tiptap TaskList markup BEFORE sanitizing
  html = html
    .replace(/<ul>\s*(<li>\s*<input[^>]*type="checkbox")/g, '<ul data-type="taskList">$1')
    .replace(
      /<li>\s*(<input[^>]*type="checkbox"[^>]*>)\s*/g,
      (_match, inputTag: string) => {
        const checked = /\bchecked\b/i.test(inputTag) ? "true" : "false";
        return `<li data-type="taskItem" data-checked="${checked}">`;
      }
    );

  // Resolve `orren-artifact://<id>` image URIs
  if (resolveArtifactImageUrl) {
    html = html.replace(
      /<img([^>]*?)src="orren-artifact:\/\/([^"]+)"([^>]*?)>/g,
      (_match, before: string, id: string, after: string) => {
        const safeUrl = resolveArtifactImageUrl(id);
        return `<img${before}src="${escapeHtmlAttrValue(safeUrl)}" data-orren-artifact-id="${escapeHtmlAttrValue(id)}"${after}>`;
      }
    );
  }

  return sanitizeMarkdownHtml(html);
}

export function artifactHtmlToMarkdown(html: string): string {
  if (!html || html === "<p></p>") return "";
  return turndownSingleton.turndown(html).trim();
}
