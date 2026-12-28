"use client";

import type React from "react";
import { useEffect, useId, useLayoutEffect } from "react";
import {
  canonicalStringifyContext,
  extractContextTextFromTree,
} from "@westinlet/orren-core";
import { useDeclarativeContextRegistry } from "../../context/declarative-context";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export interface OrrenContextProps {
  /** Text or JSX whose extracted text is supplied to the agent as clientContext. Always renders null. */
  children?: React.ReactNode;
  /** Optional structured JSON object supplied as context instead of (or alongside) text children. */
  value?: Record<string, unknown> | null;
  /** Optional heading label used when combining multiple mounted <OrrenContext> blocks. */
  label?: string;
  /** Disable registering this context block without unmounting. */
  disabled?: boolean;
}

/**
 * Strictly headless React component that registers contextual text or structured
 * data into the enclosing <OrrenProvider>'s outgoing clientContext while mounted.
 * Always returns null — never renders anything into the host DOM or chat UI.
 */
export function OrrenContext({
  children,
  value,
  label,
  disabled = false,
}: OrrenContextProps): null {
  const registry = useDeclarativeContextRegistry();
  const id = useId();
  const text = disabled ? "" : extractContextTextFromTree(children).trim();
  const serializedValue =
    !disabled &&
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length > 0
      ? canonicalStringifyContext(value)
      : "";

  useIsomorphicLayoutEffect(() => {
    if (!registry) return;
    if (disabled || (!text && !serializedValue)) {
      registry.remove(id);
      return;
    }
    const content: string | Record<string, unknown> =
      text && serializedValue
        ? `${text}\n\n${serializedValue}`
        : serializedValue
          ? (JSON.parse(serializedValue) as Record<string, unknown>)
          : text;
    registry.upsert({ id, label, content });
    return () => {
      registry.remove(id);
    };
  }, [registry, id, label, disabled, text, serializedValue]);

  return null;
}
