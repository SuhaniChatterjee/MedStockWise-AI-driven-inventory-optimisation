/**
 * Predictions and cost-optimization runs append a new row per item on every
 * run, so the tables hold the full history. Summary views must use only each
 * item's most recent row -- otherwise totals and counts grow with every run.
 */
export function latestPerItem<T extends { item_id: string | null }>(
  rows: T[],
  dateOf: (row: T) => string | null | undefined
): T[] {
  const latest = new Map<string, T>();
  for (const row of rows) {
    if (!row.item_id) continue;
    const current = latest.get(row.item_id);
    if (!current || (dateOf(row) ?? "") > (dateOf(current) ?? "")) {
      latest.set(row.item_id, row);
    }
  }
  return [...latest.values()].sort((a, b) => (dateOf(b) ?? "").localeCompare(dateOf(a) ?? ""));
}
