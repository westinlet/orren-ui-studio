import type { ComponentPropsWithoutRef, CSSProperties } from "react";
import { Box, CodeXml, Globe, TestTubeDiagonal } from "lucide-react";

const environments = {
  development: { Icon: CodeXml, color: "var(--orren-env-development, currentColor)" },
  staging: { Icon: TestTubeDiagonal, color: "var(--orren-env-staging, currentColor)" },
  production: { Icon: Globe, color: "var(--orren-env-production, currentColor)" },
  custom: { Icon: Box, color: "var(--orren-env-custom, currentColor)" },
};

// Some historical records only contain a display name. Never guess from a
// substring like "EU Production" or override a custom slug with a display name.
export function environmentKind(slug?: string | null, name?: string | null) {
  const key = (slug || name)?.trim().toLowerCase();
  return key === "development" || key === "staging" || key === "production" ? key : "custom";
}

type Props = {
  slug?: string | null;
  name?: string | null;
  size?: number;
  spaced?: boolean;
  inheritColor?: boolean;
  style?: CSSProperties;
};

export function EnvironmentIcon({ slug, name, size = 15, spaced, inheritColor, style }: Props) {
  const kind = environmentKind(slug, name);
  const { Icon, color } = environments[kind];
  return <Icon aria-hidden="true" data-environment-icon={kind} size={size}
    style={{ display: "inline-block", verticalAlign: "middle", flexShrink: 0, width: size, height: size,
      color: inheritColor ? "currentColor" : color, marginInlineEnd: spaced ? "0.34em" : undefined, ...style }} />;
}

// Native option menus only support text consistently across browsers. Keep the
// native control, keyboard handling and mobile picker with an overlaid glyph.
export function EnvironmentSelect({ slug, wrapperClassName, style, ...props }:
  ComponentPropsWithoutRef<"select"> & { slug?: string | null; wrapperClassName?: string }) {
  return <span className={wrapperClassName} data-environment-select=""
    style={{ position: "relative", display: "inline-grid", minWidth: 0, alignItems: "center" }}>
    {slug && <EnvironmentIcon slug={slug} size={14}
      style={{ position: "absolute", insetInlineStart: 10, pointerEvents: "none", zIndex: 1 }} />}
    <select {...props} style={{ minWidth: 0, maxWidth: "100%", paddingInlineStart: slug ? 30 : undefined, ...style }} />
  </span>;
}
