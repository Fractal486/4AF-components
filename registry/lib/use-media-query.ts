"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

/**
 * Use the server value through hydration, then follow the query. A custom snapshot
 * can return a related value (such as display density) instead of the match flag.
 */
export function useMediaQuery(query: string, serverValue: boolean): boolean;
export function useMediaQuery<T>(query: string, serverValue: T, read: (media: MediaQueryList) => T): T;
export function useMediaQuery<T>(query: string, serverValue: T, read?: (media: MediaQueryList) => T) {
  const media = useMemo(() => typeof window === "undefined" ? undefined : window.matchMedia?.(query), [query]);
  const subscribe = useCallback((change: () => void) => {
    media?.addEventListener("change", change);
    return () => media?.removeEventListener("change", change);
  }, [media]);

  return useSyncExternalStore(
    subscribe,
    () => media ? (read ? read(media) : media.matches) : serverValue,
    () => serverValue,
  );
}
