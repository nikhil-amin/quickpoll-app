import { useSyncExternalStore } from 'react';

const noSubscription = () => () => {};

/**
 * Reads something that only exists in the browser (the address bar, localStorage).
 * The static build renders `serverValue`, then the browser fills in the real value.
 * `read` must return a string, number, boolean or null so React can compare it.
 */
export function useBrowserValue(read, serverValue) {
  return useSyncExternalStore(noSubscription, read, () => serverValue);
}
