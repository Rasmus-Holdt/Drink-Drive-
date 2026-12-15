import { router, type Href } from 'expo-router';

/**
 * Home without stacking a second home screen on top: the root layout anchors `index` under every
 * route, so dismissing back to it always works (and replaces if it somehow isn't there).
 */
export function goHome() {
  router.dismissTo('/');
}

/**
 * Moves to the screen for a new game phase (lobby → game → results → new lobby) and drops the
 * screens of the old phase, so nothing stale is left underneath to navigate on its own and the
 * Android back button goes straight home instead of into a loop.
 */
export function goToPhase(path: Href) {
  if (router.canDismiss()) router.dismissAll();
  router.push(path);
}
