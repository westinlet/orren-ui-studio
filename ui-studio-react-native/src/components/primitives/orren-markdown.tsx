import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Linking,
  Pressable,
  ScrollView,
  Text,
  View,
  type StyleProp,
  type TextStyle,
} from "react-native";
import { isSafeExternalUrl } from "@westinlet/orren-core";
import { useOptionalOrren } from "../../context/orren-context";
import {
  DEFAULT_ORREN_CONFIG,
  resolveNativeTheme,
  type ResolvedOrrenTheme,
} from "../../theme";

async function defaultOpenUrl(url: string): Promise<void> {
  const trimmed = url.trim();
  if (!isSafeExternalUrl(trimmed)) return;
  try {
    await Linking.openURL(trimmed);
  } catch {
    // Prevent unhandled promise rejection if the OS cannot open the URL
  }
}

async function safeOpenUrl(
  openUrl: ((url: string) => Promise<void> | void) | undefined,
  url: string
): Promise<void> {
  if (!openUrl) return;
  try {
    await openUrl(url);
  } catch {
    // Prevent unhandled promise rejection when a URL handler rejects
  }
}

async function safeCopyToClipboard(
  copyToClipboard: ((text: string) => Promise<void> | void) | undefined,
  text: string
): Promise<boolean> {
  if (!copyToClipboard) return false;
  try {
    await copyToClipboard(text);
    return true;
  } catch {
    // Prevent unhandled promise rejection when clipboard access fails
    return false;
  }
}

interface OrrenMarkdownProps {
  content: string;
  textColor?: string;
  style?: StyleProp<TextStyle>;
}

interface Block {
  kind: "code" | "heading" | "blockquote" | "list" | "paragraph";
  lang?: string;
  level?: number;
  text: string;
  items?: string[];
}

function parseBlocks(raw: string): Block[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    const fenceMatch = line.match(/^```(\w*)/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || undefined;
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ kind: "code", lang, text: codeLines.join("\n") });
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Heading
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        kind: "heading",
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
      });
      i++;
      continue;
    }

    // Blockquote
    if (line.startsWith(">")) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].startsWith(">")) {
        qLines.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      blocks.push({ kind: "blockquote", text: qLines.join("\n") });
      continue;
    }

    // Bullet or numbered list
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*([-*+]|\d+\.)\s+/, ""));
        i++;
      }
      blocks.push({ kind: "list", text: "", items });
      continue;
    }

    // Paragraph
    const pLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].startsWith("```") &&
      !/^#{1,4}\s+/.test(lines[i]) &&
      !lines[i].startsWith(">") &&
      !/^\s*([-*+]|\d+\.)\s+/.test(lines[i])
    ) {
      pLines.push(lines[i]);
      i++;
    }
    blocks.push({ kind: "paragraph", text: pLines.join("\n") });
  }

  return blocks;
}

function renderInlineTokens(
  text: string,
  keyPrefix: string,
  color: string,
  theme: ResolvedOrrenTheme,
  openUrl?: (url: string) => Promise<void> | void
) {
  const tokenRegex =
    /(\*\*[^*]+\*\*|\*[^*]+\*|~~[^~]+~~|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    const key = `${keyPrefix}_${idx}`;
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <Text key={key} style={{ fontWeight: "700", color }}>
          {part.slice(2, -2)}
        </Text>
      );
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return (
        <Text key={key} style={{ fontStyle: "italic", color }}>
          {part.slice(1, -1)}
        </Text>
      );
    }
    if (part.startsWith("~~") && part.endsWith("~~")) {
      return (
        <Text
          key={key}
          style={{ textDecorationLine: "line-through", color: theme.colors.mutedText }}
        >
          {part.slice(2, -2)}
        </Text>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <Text
          key={key}
          style={{
            fontFamily: theme.monoFontFamily,
            fontSize: 13,
            backgroundColor: theme.colors.toolSurfaceBg,
            color,
          }}
        >
          {` ${part.slice(1, -1)} `}
        </Text>
      );
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const [, label, rawHref] = linkMatch;
      const href = rawHref.trim();
      const isSafeHref = isSafeExternalUrl(href);
      if (!isSafeHref) {
        return (
          <Text key={key} style={{ color }}>
            {label}
          </Text>
        );
      }
      return (
        <Text
          key={key}
          style={{ color: theme.colors.primary, textDecorationLine: "underline" }}
          onPress={() => {
            void safeOpenUrl(openUrl, href);
          }}
        >
          {label}
        </Text>
      );
    }
    return (
      <Text key={key} style={{ color }}>
        {part}
      </Text>
    );
  });
}

function MarkdownCodeBlock({
  block,
  theme,
  canCopy,
  copied,
  onCopy,
}: {
  block: Block;
  theme: ResolvedOrrenTheme;
  canCopy: boolean;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <View
      style={{
        borderRadius: theme.radiusSm,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.isDark ? "#0d1117" : "#18181b",
        overflow: "hidden",
      }}
    >
      {(block.lang || canCopy) && (
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderBottomWidth: 1,
            borderBottomColor: "rgba(255,255,255,0.08)",
          }}
        >
          <Text
            style={{
              fontSize: 11,
              color: "#a1a1aa",
              fontFamily: theme.monoFontFamily,
            }}
          >
            {block.lang || "code"}
          </Text>
          {canCopy && (
            <Pressable onPress={onCopy}>
              <Text style={{ fontSize: 11, color: "#e4e4e7", fontWeight: "600" }}>
                {copied ? "Copied" : "Copy"}
              </Text>
            </Pressable>
          )}
        </View>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Text
          selectable
          style={{
            padding: 10,
            fontSize: 12.5,
            lineHeight: 19,
            color: "#f4f4f5",
            fontFamily: theme.monoFontFamily,
          }}
        >
          {block.text}
        </Text>
      </ScrollView>
    </View>
  );
}

function MarkdownBlock({
  block,
  index,
  color,
  theme,
  style,
  canCopy,
  copied,
  onCopyCode,
  openUrl,
}: {
  block: Block;
  index: number;
  color: string;
  theme: ResolvedOrrenTheme;
  style?: StyleProp<TextStyle>;
  canCopy: boolean;
  copied: boolean;
  onCopyCode: () => void;
  openUrl?: (url: string) => Promise<void> | void;
}) {
  if (block.kind === "code") {
    return (
      <MarkdownCodeBlock
        block={block}
        theme={theme}
        canCopy={canCopy}
        copied={copied}
        onCopy={onCopyCode}
      />
    );
  }

  if (block.kind === "heading") {
    const fontSize =
      block.level === 1 ? 20 : block.level === 2 ? 17 : block.level === 3 ? 15.5 : 14.5;
    return (
      <Text
        selectable
        style={[
          {
            fontSize,
            fontWeight: "700",
            color,
            lineHeight: fontSize * 1.35,
            fontFamily: theme.fontFamily,
          },
          style,
        ]}
      >
        {renderInlineTokens(block.text, `h_${index}`, color, theme, openUrl)}
      </Text>
    );
  }

  if (block.kind === "blockquote") {
    return (
      <View
        style={{
          borderLeftWidth: 3,
          borderLeftColor: theme.colors.primary,
          paddingLeft: 10,
          paddingVertical: 2,
        }}
      >
        <Text
          selectable
          style={[
            {
              fontSize: 14,
              lineHeight: 20,
              color: theme.colors.mutedText,
              fontFamily: theme.fontFamily,
            },
            style,
          ]}
        >
          {renderInlineTokens(block.text, `q_${index}`, color, theme, openUrl)}
        </Text>
      </View>
    );
  }

  if (block.kind === "list" && block.items) {
    return (
      <View style={{ gap: 4, paddingLeft: 4 }}>
        {block.items.map((item, j) => (
          <View key={j} style={{ flexDirection: "row", gap: 8 }}>
            <Text style={{ color: theme.colors.mutedText, fontSize: 14, lineHeight: 21 }}>
              •
            </Text>
            <Text
              selectable
              style={[
                {
                  flex: 1,
                  fontSize: 14.5,
                  lineHeight: 21,
                  color,
                  fontFamily: theme.fontFamily,
                },
                style,
              ]}
            >
              {renderInlineTokens(item, `li_${index}_${j}`, color, theme, openUrl)}
            </Text>
          </View>
        ))}
      </View>
    );
  }

  return (
    <Text
      selectable
      style={[
        {
          fontSize: 14.5,
          lineHeight: 21,
          color,
          fontFamily: theme.fontFamily,
        },
        style,
      ]}
    >
      {renderInlineTokens(block.text, `p_${index}`, color, theme, openUrl)}
    </Text>
  );
}

export function OrrenMarkdown({ content, textColor, style }: OrrenMarkdownProps) {
  const orrenCtx = useOptionalOrren();
  const theme = useMemo(
    () =>
      orrenCtx?.theme ??
      resolveNativeTheme(DEFAULT_ORREN_CONFIG.theme, "light"),
    [orrenCtx?.theme]
  );
  const adapters = orrenCtx?.adapters;
  const openUrl = adapters?.openUrl ?? defaultOpenUrl;
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const isMountedRef = useRef(true);
  const copyResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const blocks = useMemo(() => parseBlocks(content || ""), [content]);
  const color = textColor || theme.colors.text;
  const canCopy = Boolean(adapters?.copyToClipboard);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (copyResetTimerRef.current) {
        clearTimeout(copyResetTimerRef.current);
        copyResetTimerRef.current = null;
      }
    };
  }, []);

  return (
    <View style={{ gap: 8 }}>
      {blocks.map((block, idx) => (
        <MarkdownBlock
          key={idx}
          block={block}
          index={idx}
          color={color}
          theme={theme}
          style={style}
          canCopy={canCopy}
          copied={copiedIndex === idx}
          onCopyCode={() => {
            void safeCopyToClipboard(adapters?.copyToClipboard, block.text).then(
              (copied) => {
                if (!copied || !isMountedRef.current) return;
                setCopiedIndex(idx);
                if (copyResetTimerRef.current) {
                  clearTimeout(copyResetTimerRef.current);
                }
                copyResetTimerRef.current = setTimeout(() => {
                  if (isMountedRef.current) setCopiedIndex(null);
                }, 1500);
              }
            );
          }}
          openUrl={openUrl}
        />
      ))}
    </View>
  );
}
