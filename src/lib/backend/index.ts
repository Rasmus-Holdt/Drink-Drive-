import { config } from '../config';
import { DevBackend } from './dev';
import { SupabaseBackend } from './supabase';
import { BackendError, type Backend } from './types';

const staleListeners = new Set<() => void>();

/** Called whenever the server says the game has moved on (INVALID_STATE), so screens can refetch. */
export function onStaleState(listener: () => void): () => void {
  staleListeners.add(listener);
  return () => staleListeners.delete(listener);
}

/**
 * Every call that fails with INVALID_STATE ("The game moved on — refreshing") triggers a refetch, so
 * the message is true wherever it's shown.
 */
function refreshOnStale<T extends object>(target: T): T {
  return new Proxy(target, {
    get(obj, prop) {
      const value = Reflect.get(obj, prop, obj);
      if (typeof value !== 'function') return value;
      return (...args: unknown[]) => {
        const result = value.apply(obj, args);
        if (!(result instanceof Promise)) return result;
        return result.catch((e: unknown) => {
          if (e instanceof BackendError && e.code === 'INVALID_STATE') staleListeners.forEach((l) => l());
          throw e;
        });
      };
    },
  });
}

export const backend: Backend = refreshOnStale(config.devMode ? new DevBackend() : new SupabaseBackend());

export function isDevBackend(b: Backend): b is DevBackend {
  return b.mode === 'dev';
}

export * from './types';
