/** Filters live in localStorage so they last until removed. The open file lasts for the browser tab, so a new visit starts on the newest file. */
const viewKey = (userId: string) => `leadtrack:view:${userId}`;
const fileKey = (userId: string) => `leadtrack:file:${userId}`;

export type SavedView<F> = { statusFilter: string; filters: F[] };

// Storage can be blocked or full. The app then works as before, without remembering.
export function loadView<F>(userId?: string): SavedView<F> {
  try {
    const saved = userId && JSON.parse(localStorage.getItem(viewKey(userId)) || "null");
    if (saved && typeof saved.statusFilter === "string" && Array.isArray(saved.filters)) return saved;
  } catch {}
  return { statusFilter: "All", filters: [] };
}

export function saveView<F>(userId: string, view: SavedView<F>) {
  try { localStorage.setItem(viewKey(userId), JSON.stringify(view)); } catch {}
}

export function loadOpenFile(userId: string): string | null {
  try { return sessionStorage.getItem(fileKey(userId)); } catch { return null; }
}

export function saveOpenFile(userId: string, fileId: string | null) {
  try {
    if (fileId) sessionStorage.setItem(fileKey(userId), fileId);
    else sessionStorage.removeItem(fileKey(userId));
  } catch {}
}

export function clearSavedView(userId: string) {
  try {
    localStorage.removeItem(viewKey(userId));
    sessionStorage.removeItem(fileKey(userId));
  } catch {}
}
