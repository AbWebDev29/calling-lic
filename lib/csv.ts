/** Quotes a CSV cell. A leading =, +, - or @ would run as a formula in Excel, so it gets a quote mark. */
export function csvCell(value: unknown): string {
  const text = String(value ?? "");
  const isNumber = /^[+-]?\d+(\.\d+)?$/.test(text);
  const safe = /^[\s]*[=+\-@]/.test(text) && !isNumber ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}
