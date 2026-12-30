import { useEffect, useId, useRef } from 'react';

interface StackEntry {
  id: string;
  onBack: () => void;
}

const overlayStack: StackEntry[] = [];
let listenerAttached = false;
let suppressPopCount = 0;

function handleGlobalPopState() {
  if (suppressPopCount > 0) {
    suppressPopCount -= 1;
    return;
  }

  const top = overlayStack.pop();
  if (top) {
    top.onBack();
  }
}

function ensureListener() {
  if (listenerAttached || typeof window === 'undefined') return;
  window.addEventListener('popstate', handleGlobalPopState);
  listenerAttached = true;
}

function pushLayer(entry: StackEntry) {
  ensureListener();
  // Avoid duplicating the same entry in React StrictMode double-effects
  if (overlayStack.some((item) => item.id === entry.id)) return;
  overlayStack.push(entry);

  try {
    const currentState =
      window.history.state && typeof window.history.state === 'object'
        ? window.history.state
        : {};
    if (currentState.pddLayerId !== entry.id) {
      window.history.pushState(
        { ...currentState, pddLayerId: entry.id },
        '',
        window.location.href,
      );
    }
  } catch {
    // Ignore history API restrictions in sandboxed WebViews
  }
}

function removeLayer(id: string) {
  const index = overlayStack.findIndex((item) => item.id === id);
  if (index === -1) return;

  const isTop = index === overlayStack.length - 1;
  overlayStack.splice(index, 1);

  if (isTop && typeof window !== 'undefined') {
    try {
      if (window.history.state?.pddLayerId === id) {
        suppressPopCount += 1;
        window.history.back();
        // Safety fallback in case a sandboxed WebView swallows popstate
        window.setTimeout(() => {
          if (suppressPopCount > 0) {
            suppressPopCount -= 1;
          }
        }, 250);
      }
    } catch {
      // Ignore history API restrictions
    }
  }
}

/**
 * Registers an active sub-screen, modal, drawer, or step in a LIFO stack so
 * browser Back and Android hardware Back always close only the topmost view.
 */
export function useBackNavigation(active: boolean, onBack: () => void): void {
  const rawId = useId();
  const idRef = useRef(`pdd-layer-${rawId}`);
  const onBackRef = useRef(onBack);

  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);

  useEffect(() => {
    if (!active) return;
    const id = idRef.current;
    pushLayer({
      id,
      onBack: () => onBackRef.current(),
    });
    return () => {
      removeLayer(id);
    };
  }, [active]);
}
