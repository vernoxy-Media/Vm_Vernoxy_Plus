import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { patchSearch, readAddress } from '../utils/address-state';

/**
 * Filters, page or week of a list, kept in the address, so Back, a reload and a shared link all show the list as it was left.
 * Values equal to their default are left out of the address. `defaults` must be a constant (declared outside the component).
 */
export function useAddressState<K extends string>(defaults: Record<K, string>) {
  const [params, setParams] = useSearchParams();
  const values = useMemo(() => readAddress(params, defaults), [params, defaults]);

  const patch = useCallback(
    (changes: Partial<Record<K, string>>) => {
      // Read from the browser, not from the last render: two patches in the same click must not undo each other
      setParams(patchSearch(window.location.search, changes, defaults), { replace: true });
    },
    [setParams, defaults],
  );

  return [values, patch] as const;
}
