import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type {
  OrrenBorderRadius,
  OrrenFontFamily,
  OrrenThemeConfig,
} from "../types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatTokens(n?: number | null): string {
  if (!n || !Number.isFinite(n)) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

export function formatTime(ts?: number): string {
  if (!ts) return "";
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function formatRelativeTime(ts?: number): string {
  if (!ts) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString();
}

export function getInitials(name: string, fallback = "AI"): string {
  const clean = name.trim();
  if (!clean) return fallback;
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

const RADIUS_MAP: Record<OrrenBorderRadius, string> = {
  none: "0px",
  sm: "6px",
  md: "10px",
  lg: "14px",
  xl: "20px",
};

const FONT_MAP: Record<OrrenFontFamily, string> = {
  system:
    'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  inter: '"Inter", ui-sans-serif, system-ui, -apple-system, sans-serif',
  geist: '"Geist", "Inter", ui-sans-serif, system-ui, sans-serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  serif: 'Georgia, Cambria, "Times New Roman", Times, serif',
};

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback (e.g. non-HTTPS LAN origin or iframe without clipboard-write)
    }
  }

  if (typeof document === "undefined") return false;
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "0";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";

    const activeEl =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const selection = document.getSelection();
    const prevRange =
      selection && selection.rangeCount > 0
        ? selection.getRangeAt(0).cloneRange()
        : null;

    document.body.appendChild(textarea);
    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, text.length);

    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);

    if (prevRange && selection) {
      selection.removeAllRanges();
      selection.addRange(prevRange);
    }
    if (activeEl) {
      activeEl.focus({ preventScroll: true });
    }
    return ok;
  } catch {
    return false;
  }
}

export function themeToCssVariables(
  theme: OrrenThemeConfig
): Record<string, string> {
  const c = theme.colors;
  return {
    "--orren-bg": c.background,
    "--orren-surface": c.surface,
    "--orren-border": c.border,
    "--orren-primary": c.primary,
    "--orren-primary-fg": c.primaryForeground,
    "--orren-text": c.text,
    "--orren-muted": c.mutedText,
    "--orren-user-bubble-bg": c.userBubbleBg,
    "--orren-user-bubble-fg": c.userBubbleText,
    "--orren-agent-bubble-bg": c.agentBubbleBg,
    "--orren-agent-bubble-fg": c.agentBubbleText,
    "--orren-tool-bg": c.toolSurfaceBg,
    "--orren-radius": RADIUS_MAP[theme.radius] ?? "14px",
    "--orren-font": FONT_MAP[theme.fontFamily] ?? FONT_MAP.system,
  };
}
