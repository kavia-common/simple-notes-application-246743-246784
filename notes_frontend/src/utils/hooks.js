import { useEffect, useMemo, useRef, useState, useCallback } from "react";

/**
 * PUBLIC_INTERFACE
 * Debounce any value (e.g., search query) to reduce API calls.
 * @param {any} value
 * @param {number} delayMs
 * @returns {any}
 */
export function useDebouncedValue(value, delayMs) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(id);
  }, [value, delayMs]);

  return debounced;
}

/**
 * PUBLIC_INTERFACE
 * Stable callback that always calls the latest function (avoids stale closures in effects).
 * @param {Function} fn
 * @returns {Function}
 */
export function useEvent(fn) {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  }, [fn]);

  return useMemo(
    () =>
      (...args) =>
        ref.current?.(...args),
    []
  );
}

/**
 * PUBLIC_INTERFACE
 * Convenience helper for async actions with loading/error state.
 * @param {Function} action async function to execute
 * @returns {{ run: Function, loading: boolean, error: any, reset: Function }}
 */
export function useAsyncAction(action) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const run = useCallback(
    async (...args) => {
      setLoading(true);
      setError(null);
      try {
        return await action(...args);
      } catch (e) {
        setError(e);
        throw e;
      } finally {
        setLoading(false);
      }
    },
    [action]
  );

  const reset = useCallback(() => setError(null), []);

  return { run, loading, error, reset };
}
