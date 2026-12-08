import { useCallback, useMemo } from 'react';
import type { AssetRef } from '@aminfinance/shared';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { toggleMarketFavorite } from '@/features/settings/settingsSlice';

export function favoriteKey(asset: AssetRef): string {
  return `${asset.assetClass}:${asset.symbol.toUpperCase()}`;
}

/**
 * Starred markets. Held in the settings slice, which syncs them to the cloud,
 * so a market starred on the phone is starred on the web too.
 */
export function useFavorites() {
  const dispatch = useAppDispatch();
  const list = useAppSelector((state) => state.settings.marketFavorites);
  const favorites = useMemo(() => new Set(list), [list]);

  const toggleFavorite = useCallback(
    (asset: AssetRef) => {
      dispatch(toggleMarketFavorite(favoriteKey(asset)));
    },
    [dispatch],
  );

  return { favorites, toggleFavorite };
}
