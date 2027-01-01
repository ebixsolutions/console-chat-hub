export function hkBoundary(day: string, next = false) {
  const time = Date.parse(day + "T00:00:00Z");
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== day)
    throw new Error("invalid_date");
  return new Date(time + (next ? 16 : -8) * 3600000).toISOString();
}
