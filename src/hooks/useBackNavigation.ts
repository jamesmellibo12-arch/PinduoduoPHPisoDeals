import { useEffect, useId, useRef } from 'react';

interface StackEntry {
  id: string;
  priority: number;
  order: number;
  onBack: () => void;
}

const overlayStack: StackEntry[] = [];
let listenerAttached = false;
let registrationCounter = 0;

function isGuardState(state: unknown): boolean {
  return Boolean(
    state &&
      typeof state === 'object' &&
      (state as { pddBackGuard?: unknown }).pddBackGuard === true,
  );
}

function ensureHistoryGuard() {
  if (typeof window === 'undefined') return;
  try {
    const currentState =
      window.history.state && typeof window.history.state === 'object'
        ? (window.history.state as Record<string, unknown>)
        : {};
    if (!isGuardState(currentState)) {
      window.history.pushState(
        { ...currentState, pddBackGuard: true },
        '',
        window.location.href,
      );
    }
  } catch {
    // Ignore history API restrictions in sandboxed WebViews
  }
}

function popHighestPriorityEntry(): StackEntry | undefined {
  if (overlayStack.length === 0) return undefined;
  let bestIdx = 0;
  for (let i = 1; i < overlayStack.length; i += 1) {
    const curr = overlayStack[i];
    const best = overlayStack[bestIdx];
    if (curr.priority > best.priority || (curr.priority === best.priority && curr.order > best.order)) {
      bestIdx = i;
    }
  }
  const [popped] = overlayStack.splice(bestIdx, 1);
  return popped;
}

function handleGlobalPopState() {
  if (overlayStack.length === 0) return;

  // Every popstate when overlayStack is non-empty is a genuine user/hardware Back
  // press because removeLayer() NEVER calls window.history.back().
  const popped = popHighestPriorityEntry();
  if (!popped) return;

  // Re-arm the single history guard BEFORE/AFTER handling if deeper layers remain
  // so subsequent Android hardware Back presses step back one layer at a time.
  if (overlayStack.length > 0) {
    ensureHistoryGuard();
  }

  popped.onBack();
}

function ensureListener() {
  if (listenerAttached || typeof window === 'undefined') return;
  window.addEventListener('popstate', handleGlobalPopState);
  listenerAttached = true;
}

function pushLayer(entry: Omit<StackEntry, 'order'>) {
  ensureListener();
  const existingIdx = overlayStack.findIndex((item) => item.id === entry.id);
  if (existingIdx !== -1) {
    overlayStack[existingIdx] = {
      ...overlayStack[existingIdx],
      priority: entry.priority,
      onBack: entry.onBack,
    };
    ensureHistoryGuard();
    return;
  }

  registrationCounter += 1;
  overlayStack.push({
    ...entry,
    order: registrationCounter,
  });

  ensureHistoryGuard();
}

function removeLayer(id: string) {
  const index = overlayStack.findIndex((item) => item.id === id);
  if (index === -1) return;

  // Never call window.history.back() on UI close buttons! Doing so creates async
  // popstate races that can unexpectedly pop the underlying tab back to Home.
  overlayStack.splice(index, 1);
}

/**
 * Returns true if any registered screen, sheet, modal, or non-Home tab layer
 * is currently active on the back stack.
 */
export function hasActiveBackLayers(): boolean {
  return overlayStack.length > 0;
}

/**
 * Registers an active sub-screen, modal, drawer, or tab in a priority-ordered
 * LIFO stack so Android hardware Back always closes only the single topmost view,
 * and on-screen Back buttons never call history.back() or jump straight to Home.
 *
 * Suggested priorities:
 * - 0:  Base non-Home tab (MemberDashboard)
 * - 10: Full-screen detail / store / order-tracking views
 * - 20: Inner sheets, checkout steps, review/cancel dialogs
 * - 30: Lightboxes, image previews, high-priority celebration/alert modals
 */
export function useBackNavigation(
  active: boolean,
  onBack: () => void,
  priority = 10,
): void {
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
      priority,
      onBack: () => onBackRef.current(),
    });
    return () => {
      removeLayer(id);
    };
  }, [active, priority]);
}
