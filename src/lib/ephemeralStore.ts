import { useSyncExternalStore } from 'react';

export interface EphemeralStore<T> {
  get: () => T;
  set: (next: T | ((prev: T) => T)) => void;
  subscribe: (listener: () => void) => () => void;
}

/**
 * Tiny zero-dependency external store for high-frequency UI state (e.g. pointer
 * hover coordinates) so updates re-render only the subscribing leaf component
 * instead of the entire App tree.
 */
export function createEphemeralStore<T>(initial: T): EphemeralStore<T> {
  let state = initial;
  const listeners = new Set<() => void>();

  return {
    get: () => state,
    set: (next) => {
      const value = typeof next === 'function' ? (next as (prev: T) => T)(state) : next;
      if (Object.is(value, state)) return;
      state = value;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function useEphemeralStore<T>(store: EphemeralStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
