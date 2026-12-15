import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';

/** Satellite (with street names) or the dark street map. One choice for every map in the app. */
export type MapType = 'satellite' | 'map';

const KEY = 'dd-map-type';
let current: MapType = 'satellite';
let loaded = false;
const listeners = new Set<() => void>();

function set(type: MapType) {
  if (type === current) return;
  current = type;
  listeners.forEach((l) => l());
}

function load() {
  if (loaded) return;
  loaded = true;
  AsyncStorage.getItem(KEY).then(
    (v) => (v === 'satellite' || v === 'map') && set(v),
    () => {},
  );
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const snapshot = () => current;

/** The map type chosen on this phone (satellite until changed), shared by the route screen and the game. */
export function useMapType(): [MapType, (type: MapType) => void] {
  useEffect(load, []);
  const type = useSyncExternalStore(subscribe, snapshot, snapshot);
  return [
    type,
    (next) => {
      set(next);
      AsyncStorage.setItem(KEY, next).catch(() => {});
    },
  ];
}
