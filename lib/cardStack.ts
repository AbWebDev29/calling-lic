/** Scroll distance between two scroll events that counts as a flick. */
const FLICK_PX = 28;

const fullHeight = (row: HTMLElement) => row.scrollHeight + row.offsetHeight - row.clientHeight;

/**
 * Drives the stacked lead cards on phones. One card is always opened by scroll position, and a tap
 * keeps any other card open until it is tapped again.
 *
 * The scrolled card is worked out from collapsed heights, never from live positions, so the page
 * does not jump as one card closes and the next opens. State lives on the rows as `data-open`,
 * which keeps scrolling from re-rendering the whole table.
 */
export function attachCardStack(body: HTMLTableSectionElement): () => void {
  const pinned = new Set<HTMLTableRowElement>();
  const open = new Set<HTMLTableRowElement>();
  let active: HTMLTableRowElement | null = null;
  let dismissed: HTMLTableRowElement | null = null;
  let frame = 0;
  let settle = 0;
  let lastY = scrollY;

  const isStacked = () => getComputedStyle(body).getPropertyValue("--card-stack").trim() === "1";

  const setOpen = (row: HTMLTableRowElement, value: boolean) => {
    if (value) {
      open.add(row);
      row.dataset.open = "true";
      row.style.height = `${fullHeight(row)}px`;
    } else {
      open.delete(row);
      delete row.dataset.open;
      row.style.height = "";
    }
    row.querySelector(".lead-card-toggle")?.setAttribute("aria-expanded", String(value));
  };

  const rowAtFocus = () => {
    const rows = body.rows;
    const sample = getComputedStyle(rows[rows.length - 1]);
    const height = parseFloat(sample.minHeight);
    const pitch = height + (rows.length > 1 ? parseFloat(sample.marginTop) : 0);
    const box = body.getBoundingClientRect();
    const scale = box.width / body.offsetWidth || 1;

    // The focus line sits near the top, then slides to the bottom so the last cards get a turn.
    const base = innerHeight * 0.3;
    const max = document.documentElement.scrollHeight - innerHeight;
    const tail = Math.min(max, innerHeight - base);
    const slide = tail > 0 ? Math.min(1, Math.max(0, 1 - (max - scrollY) / tail)) : 0;
    let offset = (base + (innerHeight - base) * slide - box.top) / scale;

    const pinnedRows = [...pinned].sort((a, b) => a.sectionRowIndex - b.sectionRowIndex);
    for (const row of pinnedRows) {
      const extra = fullHeight(row) - height;
      const top = row.sectionRowIndex * pitch;
      if (offset < top) break;
      if (offset < top + pitch + extra) return row;
      offset -= extra;
    }
    return rows[Math.min(rows.length - 1, Math.max(0, Math.floor(offset / pitch)))];
  };

  const update = () => {
    frame = 0;
    for (const row of [...pinned, ...open]) if (!row.isConnected) { pinned.delete(row); open.delete(row); }
    if (!body.rows.length || !body.offsetWidth) return;
    if (!isStacked()) {
      open.forEach(row => setOpen(row, false));
      pinned.clear();
      active = dismissed = null;
      return;
    }
    active = rowAtFocus();
    if (dismissed !== active) dismissed = null;
    const wanted = new Set(pinned);
    if (!dismissed) wanted.add(active);
    for (const row of [...open]) if (!wanted.has(row)) setOpen(row, false);
    for (const row of wanted) if (!open.has(row)) setOpen(row, true);
  };
  const schedule = () => { frame ||= requestAnimationFrame(update); };

  // During a fast flick cards stay closed until the scroll slows, which keeps long lists smooth.
  const onScroll = () => {
    const fast = Math.abs(scrollY - lastY) > FLICK_PX;
    lastY = scrollY;
    clearTimeout(settle);
    if (fast) settle = window.setTimeout(schedule, 90);
    else schedule();
  };

  const onResize = () => {
    if (isStacked()) open.forEach(row => { row.style.height = ""; row.style.height = `${fullHeight(row)}px`; });
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    const row = target.closest("tr");
    if (!row || !isStacked()) return;
    if (open.has(row) && !target.closest(".lead-card-title")) return;
    if (open.has(row)) {
      pinned.delete(row);
      if (row === active) dismissed = row;
    } else {
      pinned.add(row);
      if (row === dismissed) dismissed = null;
    }
    update();
  };

  const observer = new MutationObserver(schedule);
  observer.observe(body, { childList: true });
  body.addEventListener("click", onClick);
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", onResize);
  schedule();

  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(settle);
    observer.disconnect();
    body.removeEventListener("click", onClick);
    removeEventListener("scroll", onScroll);
    removeEventListener("resize", onResize);
  };
}
