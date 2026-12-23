import { useCallback, useEffect, useRef, useState } from "react";

const STEP = 40;

// Renders long lists a screenful at a time. resetKey sends the list back to the top batch.
export function useIncremental<T>(items: T[], resetKey: string) {
  const [state, setState] = useState({ key: resetKey, count: STEP });
  const observer = useRef<IntersectionObserver | null>(null);
  const count = state.key === resetKey ? state.count : STEP;

  const sentinel = useCallback((node: HTMLElement | null) => {
    observer.current?.disconnect();
    if (!node) return;
    observer.current = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) setState({ key: resetKey, count: count + STEP });
    }, { rootMargin: "600px" });
    observer.current.observe(node);
  }, [resetKey, count]);

  useEffect(() => () => observer.current?.disconnect(), []);

  return { shown: items.slice(0, count), hasMore: count < items.length, sentinel };
}
