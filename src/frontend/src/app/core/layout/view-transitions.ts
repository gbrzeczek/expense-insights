import { ActivatedRouteSnapshot, ViewTransitionInfo } from '@angular/router';
import { isIOS, isStandalone, prefersReducedMotion } from '../../shared/platform';
import { takeSkipTransition } from './swipe-back';

/** The URL path of a route snapshot's deepest child, e.g. `overview/categories/123`. */
function pathOf(root: ActivatedRouteSnapshot): string {
  const parts: string[] = [];
  let route: ActivatedRouteSnapshot | null = root;
  while (route) {
    parts.push(...route.url.map((s) => s.path));
    route = route.firstChild;
  }
  return parts.join('/');
}

function depth(path: string): number {
  return path ? path.split('/').length : 0;
}

/**
 * Screen changes as a short slide (deeper: push, shallower: pop) or a cross-fade between tabs.
 * Skipped after the iOS back swipe (the screen already slid away), when only the query changes (another month keeps the screen), under reduced motion, and
 * in an iOS Safari tab, where WebKit snapshots only the area above the toolbar and the bottom
 * navigation would go blank (splittr, `frontend/src/lib/viewTransition.ts`).
 */
export function onViewTransitionCreated({ transition, from, to }: ViewTransitionInfo): void {
  const fromPath = pathOf(from);
  const toPath = pathOf(to);
  if (
    takeSkipTransition() ||
    fromPath === toPath ||
    prefersReducedMotion() ||
    (isIOS() && !isStandalone())
  ) {
    transition.skipTransition();
    return;
  }
  const root = document.documentElement;
  const kind =
    depth(toPath) > depth(fromPath) ? 'push' : depth(toPath) < depth(fromPath) ? 'pop' : 'fade';
  root.dataset['vt'] = kind;
  transition.finished
    .catch(() => undefined)
    .finally(() => {
      if (root.dataset['vt'] === kind) {
        delete root.dataset['vt'];
      }
    });
}
