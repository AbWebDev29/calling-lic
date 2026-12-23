/** The profile name, or a readable name from the email when the profile has none. */
export function displayName(name: string | null | undefined, email: string | null | undefined): string {
  const saved = (name ?? "").trim();
  const source = saved || (email ?? "").split("@")[0].replace(/\d+/g, " ").replace(/[._+-]+/g, " ").trim();
  return source.split(/\s+/).filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join(" ");
}
