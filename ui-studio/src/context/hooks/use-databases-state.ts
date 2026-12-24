import { useCallback, useRef, useState } from "react";

export function useDatabasesState() {
  const [activeDatabaseId, setActiveDatabaseId] = useState<string | null>(null);
  const [activeTableId, setActiveTableId] = useState<string | null>(null);
  const [databaseOpenSignal, setDatabaseOpenSignal] = useState(0);
  const [databaseRefreshSignal, setDatabaseRefreshSignal] = useState(0);
  const activeDatabaseIdRef = useRef<string | null>(activeDatabaseId);
  activeDatabaseIdRef.current = activeDatabaseId;
  const activeTableIdRef = useRef<string | null>(activeTableId);
  activeTableIdRef.current = activeTableId;

  const openDatabase = useCallback(
    (databaseId: string, tableId?: string | null) => {
      setDatabaseOpenSignal((n) => n + 1);
      setActiveDatabaseId(databaseId);
      setActiveTableId(tableId ?? null);
    },
    []
  );

  const closeDatabase = useCallback(() => {
    setActiveDatabaseId(null);
    setActiveTableId(null);
  }, []);

  return {
    activeDatabaseId,
    setActiveDatabaseId,
    activeTableId,
    setActiveTableId,
    activeDatabaseIdRef,
    activeTableIdRef,
    databaseOpenSignal,
    databaseRefreshSignal,
    setDatabaseRefreshSignal,
    openDatabase,
    closeDatabase,
  };
}
