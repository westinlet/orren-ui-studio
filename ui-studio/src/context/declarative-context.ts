"use client";

import { createContext, useContext } from "react";
import type { OrrenDeclarativeContextStore } from "@westinlet/orren-core";

export const OrrenDeclarativeContextRegistry =
  createContext<OrrenDeclarativeContextStore | null>(null);

export function useDeclarativeContextRegistry(): OrrenDeclarativeContextStore | null {
  return useContext(OrrenDeclarativeContextRegistry);
}
