import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View, type StyleProp, type TextStyle } from "react-native";
import { useOrren } from "../../context/orren-provider";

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

export function OrrenMarkdown({ content, textColor, style }: OrrenMarkdownProps) {
  const { theme, adapters } = useOrren();
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const blocks = useMemo(() => parseBlocks(content || ""), [content]);
  const color = textColor || theme.colors.text;

  const renderInline = (text: string, keyPrefix: string) => {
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
        const isSafeHref = /^(?:https?:\/\/|mailto:)/i.test(href);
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
              void adapters.openUrl?.(href);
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
  };

  return (
    <View style={{ gap: 8 }}>
      {blocks.map((block, idx) => {
        if (block.kind === "code") {
          const canCopy = Boolean(adapters.copyToClipboard);
          return (
            <View
              key={idx}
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
                    <Pressable
                      onPress={() => {
                        void adapters.copyToClipboard?.(block.text);
                        setCopiedIndex(idx);
                        setTimeout(() => setCopiedIndex(null), 1500);
                      }}
                    >
                      <Text style={{ fontSize: 11, color: "#e4e4e7", fontWeight: "600" }}>
                        {copiedIndex === idx ? "Copied" : "Copy"}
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

        if (block.kind === "heading") {
          const fontSize =
            block.level === 1 ? 20 : block.level === 2 ? 17 : block.level === 3 ? 15.5 : 14.5;
          return (
            <Text
              key={idx}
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
              {renderInline(block.text, `h_${idx}`)}
            </Text>
          );
        }

        if (block.kind === "blockquote") {
          return (
            <View
              key={idx}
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
                {renderInline(block.text, `q_${idx}`)}
              </Text>
            </View>
          );
        }

        if (block.kind === "list" && block.items) {
          return (
            <View key={idx} style={{ gap: 4, paddingLeft: 4 }}>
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
                    {renderInline(item, `li_${idx}_${j}`)}
                  </Text>
                </View>
              ))}
            </View>
          );
        }

        return (
          <Text
            key={idx}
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
            {renderInline(block.text, `p_${idx}`)}
          </Text>
        );
      })}
    </View>
  );
}
