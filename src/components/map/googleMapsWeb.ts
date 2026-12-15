/// <reference types="google.maps" />
// Loads the Google Maps JavaScript API once per page (web only). The key is a browser key restricted
// by HTTP referrer, so it is fine for it to be in the page; see EXPO_PUBLIC_GOOGLE_MAPS_WEB_KEY.

export interface GoogleMapsLibs {
  Map: typeof google.maps.Map;
  Polyline: typeof google.maps.Polyline;
  OverlayView: typeof google.maps.OverlayView;
  LatLngBounds: typeof google.maps.LatLngBounds;
}

const CALLBACK = '__drinkDriveMapsReady';

let loading: Promise<GoogleMapsLibs> | null = null;
let authFailed = false;
const authListeners = new Set<() => void>();

type MapsWindow = Window & { gm_authFailure?: () => void } & Record<string, unknown>;

function injectScript(key: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const w = window as unknown as MapsWindow;
    // Google calls this global when the key is rejected (wrong key, domain not allowed, API not enabled).
    w.gm_authFailure = () => {
      authFailed = true;
      authListeners.forEach((l) => l());
    };
    w[CALLBACK] = () => resolve();
    const params = new URLSearchParams({ key, v: 'weekly', loading: 'async', callback: CALLBACK });
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
    script.async = true;
    script.onerror = () => reject(new Error('Google Maps could not load.'));
    document.head.append(script);
  });
}

export function loadGoogleMaps(key: string): Promise<GoogleMapsLibs> {
  if (authFailed) return Promise.reject(new Error('Google Maps rejected the key.'));
  loading ??= injectScript(key)
    .then(async () => {
      const [maps, core] = await Promise.all([
        google.maps.importLibrary('maps') as Promise<google.maps.MapsLibrary>,
        google.maps.importLibrary('core') as Promise<google.maps.CoreLibrary>,
      ]);
      return { Map: maps.Map, Polyline: maps.Polyline, OverlayView: maps.OverlayView, LatLngBounds: core.LatLngBounds };
    })
    .catch((e: unknown) => {
      loading = null; // let a later screen try again (e.g. after a network blip)
      throw e;
    });
  return loading;
}

/** Calls `cb` if Google rejects the key, now or later. Returns an unsubscribe function. */
export function onGoogleMapsAuthFailure(cb: () => void): () => void {
  if (authFailed) {
    cb();
    return () => {};
  }
  authListeners.add(cb);
  return () => authListeners.delete(cb);
}

/** An HTML element pinned to a coordinate on the map (custom pins without a cloud map ID). */
export function htmlOverlay(libs: GoogleMapsLibs, position: google.maps.LatLngLiteral, el: HTMLElement) {
  class HtmlOverlay extends libs.OverlayView {
    onAdd() {
      this.getPanes()?.overlayMouseTarget.appendChild(el);
    }
    draw() {
      const p = this.getProjection()?.fromLatLngToDivPixel(position);
      if (!p) return;
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
    }
    onRemove() {
      el.remove();
    }
  }
  // Clicks on the pin must not also pan or click the map underneath.
  libs.OverlayView.preventMapHitsAndGesturesFrom(el);
  return new HtmlOverlay();
}
