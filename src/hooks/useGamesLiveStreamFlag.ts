import { useCallback, useEffect, useState } from 'react';
import {
  fetchGamesLiveStreamFlag,
  getCachedGamesLiveStreamFlag,
  setGamesLiveStreamFlag,
  subscribeGamesLiveStreamFlag,
} from '../lib/gameFeatureFlags';

/**
 * Subscribes to the Founder Admin's global Games Live Stream switch.
 * Automatically updates in real time whenever Admin toggles Live Stream ON or OFF.
 */
export function useGamesLiveStreamFlag() {
  const [enabled, setEnabled] = useState<boolean>(() => getCachedGamesLiveStreamFlag());
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    const unsub = subscribeGamesLiveStreamFlag((next) => {
      if (active) setEnabled(next);
    });

    void fetchGamesLiveStreamFlag()
      .then((val) => {
        if (active) setEnabled(val);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const toggle = useCallback(
    async (nextEnabled?: boolean) => {
      if (saving) {
        return { ok: false, dbSynced: false, error: 'Update already in progress.' };
      }
      const target = typeof nextEnabled === 'boolean' ? nextEnabled : !enabled;
      setSaving(true);
      try {
        return await setGamesLiveStreamFlag(target);
      } finally {
        setSaving(false);
      }
    },
    [enabled, saving]
  );

  return {
    enabled,
    loading,
    saving,
    toggle,
  };
}
