/** Shows our own messages, and hides database errors, which carry a code and internal names. */
export function userError(error: unknown, fallback: string): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "42501") return "You don't have permission to do that.";
  if (code !== undefined && code !== null) return fallback;
  return error instanceof Error && error.message ? error.message : fallback;
}
