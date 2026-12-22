import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { api, messageOf } from "./api";

/** Loads `path` each time the screen comes into view, keeping what it showed before while it refreshes. */
export function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    setError(null);
    try {
      const got = await api<T>("GET", path);
      if (mine === latest.current) setData(got);
    } catch (e) {
      if (mine === latest.current) setError(messageOf(e));
    }
  }, [path]);
  useFocusEffect(
    useCallback(() => {
      void load();
      return () => void latest.current++;
    }, [load]),
  );
  return { data, error, reload: load };
}
