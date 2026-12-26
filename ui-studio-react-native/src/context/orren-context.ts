import { createContext, useContext } from "react";
import type { OrrenContextValue } from "./provider-types";

export const OrrenContext = createContext<OrrenContextValue | null>(null);

export function useOrren(): OrrenContextValue {
  const ctx = useContext(OrrenContext);
  if (!ctx) throw new Error("useOrren must be used inside <OrrenProvider>.");
  return ctx;
}

export function useOptionalOrren(): OrrenContextValue | null {
  return useContext(OrrenContext);
}
