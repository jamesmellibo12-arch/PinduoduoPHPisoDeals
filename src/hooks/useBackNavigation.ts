import { useEffect, useId, useRef } from 'react';

interface StackEntry {
  id: string;
  onBack: () => void;
}

const overlayStack: StackEntry[] = [];
let listenerAttached = false;
let pendingBackTimer: number | null = null;
let pendingBackLayerId: string | null = null;
let syntheticBackInFlight = 0;

function cancelPendingBack(): string | null {
  if (pendingBackTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(pendingBackTimer);
    pendingBackTimer = null;
  }
  const prevId = pendingBackLayerId;
  pendingBackLayerId = null;
  return prevId;
}

function handleGlobalPopState(event: PopStateEvent) {
  // If this popstate was caused by a programmatic window.history.back() issued
  // by removeLayer() after a UI Back button already updated React state, consume
  // it strictly for history alignment and never pop any underlying screen/tab.
  if (syntheticBackInFlight > 0) {
    syntheticBackInFlight -= 1;
    return;
  }

  // Clear any pending synthetic back scheduled before a user/browser popstate fired
  cancelPendingBack();

  const targetLayerId: string | undefined =
    event.state && typeof event.state === 'object'
      ? (event.state as { pddLayerId?: string }).pddLayerId
      : undefined;

  const top = overlayStack[overlayStack.length - 1];
  if (!top) return;

  // If the history entry we just landed on already matches the current top
  // layer, this popstate was caused by a UI close button removing the layer
  // above it (even if delayed in a slow WebView) — do NOT pop the current layer.
  if (targetLayerId && top.id === targetLayerId) {
    return;
  }

  // If targetLayerId matches a deeper layer, unwind all layers strictly above it
  // from top down so the stack stays synchronized with browser history.
  if (targetLayerId) {
    const targetIdx = overlayStack.findIndex((item) => item.id === targetLayerId);
    if (targetIdx !== -1 && targetIdx < overlayStack.length - 1) {
      const unwound = overlayStack.splice(targetIdx + 1);
      for (let i = unwound.length - 1; i >= 0; i -= 1) {
        unwound[i]?.onBack();
      }
      return;
    }
  }

  // Standard LIFO fallback when targetLayerId is missing (initial base entry).
  const popped = overlayStack.pop();
  popped?.onBack();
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

  // If another layer was just removed in the same React commit (e.g., closing
  // Variant Sheet and opening Checkout together), swap the history entry via
  // replaceState instead of history.back() + pushState() to prevent async
  // popstate from undoing the new screen.
  const swappedFromId = cancelPendingBack();
  overlayStack.push(entry);

  try {
    const currentState =
      window.history.state && typeof window.history.state === 'object'
        ? window.history.state
        : {};
    if (swappedFromId && currentState.pddLayerId === swappedFromId) {
      window.history.replaceState(
        { ...currentState, pddLayerId: entry.id },
        '',
        window.location.href,
      );
    } else if (currentState.pddLayerId !== entry.id) {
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
    cancelPendingBack();
    pendingBackLayerId = id;
    pendingBackTimer = window.setTimeout(() => {
      const targetId = pendingBackLayerId;
      pendingBackTimer = null;
      pendingBackLayerId = null;
      if (!targetId) return;
      try {
        if (window.history.state?.pddLayerId === targetId) {
          syntheticBackInFlight += 1;
          window.history.back();
        }
      } catch {
        syntheticBackInFlight = Math.max(0, syntheticBackInFlight - 1);
      }
    }, 0);
  }
}

/**
 * Registers an active sub-screen, modal, drawer, or step in a LIFO stack so
 * browser Back and Android hardware Back always close only the topmost view,
 * and UI Back buttons never double-pop an underlying tab (like Rewards -> Home).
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
