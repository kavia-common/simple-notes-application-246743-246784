/**
 * PUBLIC_INTERFACE
 * Format an ISO date/time or timestamp into a short friendly string.
 * @param {string|number|Date|null|undefined} value
 * @returns {string}
 */
export function formatDateTime(value) {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";

  // Example: "Mar 19, 14:05"
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

/**
 * PUBLIC_INTERFACE
 * Return a debounced version of a value (hook-friendly).
 * @param {any} value
 * @param {number} delayMs
 * @returns {any}
 */
export function debounceValueFactory() {
  throw new Error("Use useDebouncedValue hook from utils/hooks.js");
}
