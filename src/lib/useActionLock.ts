"use client";

import { useCallback, useRef, useState } from "react";

/**
 * Prevents rapid double-clicks synchronously (0ms race window via useRef Set)
 * while also updating React state so buttons render disabled/spinner states cleanly.
 */
export function useActionLock() {
  const activeSetRef = useRef<Set<string>>(new Set());
  const [lockedKeys, setLockedKeys] = useState<string[]>([]);

  const runLocked = useCallback(async <T,>(key: string, fn: () => Promise<T>): Promise<T | undefined> => {
    if (activeSetRef.current.has(key)) {
      return undefined;
    }
    activeSetRef.current.add(key);
    setLockedKeys(Array.from(activeSetRef.current));
    try {
      return await fn();
    } finally {
      activeSetRef.current.delete(key);
      setLockedKeys(Array.from(activeSetRef.current));
    }
  }, []);

  const isLocked = useCallback(
    (key: string) => lockedKeys.includes(key),
    [lockedKeys]
  );

  return {
    runLocked,
    isLocked,
    anyLocked: lockedKeys.length > 0,
  };
}
