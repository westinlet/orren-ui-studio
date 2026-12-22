import { marked } from "marked";
import TurndownService from "turndown";

marked.setOptions({
  gfm: true,
  breaks: false,
});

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
      const alt = (el.getAttribute("alt") || "").replace(/[\[\]]/g, "");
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

  // Convert GFM checkbox lists into Tiptap TaskList markup
  html = html
    .replace(/<ul>\s*(<li>\s*<input[^>]*type="checkbox")/g, '<ul data-type="taskList">$1')
    .replace(
      /<li>\s*<input[^>]*type="checkbox"([^>]*)>\s*/g,
      (_match, attrs: string) => {
        const checked = /checked/i.test(attrs) ? "true" : "false";
        return `<li data-type="taskItem" data-checked="${checked}">`;
      }
    );

  // Resolve `orren-artifact://<id>` image URIs
  if (resolveArtifactImageUrl) {
    html = html.replace(
      /<img([^>]*?)src="orren-artifact:\/\/([^"]+)"([^>]*?)>/g,
      (_match, before: string, id: string, after: string) => {
        const safeUrl = resolveArtifactImageUrl(id);
        return `<img${before}src="${safeUrl}" data-orren-artifact-id="${id}"${after}>`;
      }
    );
  }

  return html;
}

export function artifactHtmlToMarkdown(html: string): string {
  if (!html || html === "<p></p>") return "";
  return turndownSingleton.turndown(html).trim();
}
