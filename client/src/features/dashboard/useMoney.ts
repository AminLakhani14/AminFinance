/**
 * Privacy-aware money formatting for the dashboard.
 *
 * Every figure on the landing page passes through here so the eye toggle in
 * the header masks all of them at once — a dashboard is exactly what gets
 * screenshotted, and one unmasked tile defeats the setting.
 *
 * Amounts at or above 1,000 drop their decimals: "PKR 1,284,503" scans,
 * "PKR 1,284,503.27" does not, and the paisa carry no decision.
 */
import { useCallback } from 'react';
import { useAppSelector } from '@/app/hooks';
import { formatCurrency, maskIfPrivate } from '@/lib/format';

export interface MoneyOptions {
  compact?: boolean;
  /** Prefix + / − so direction survives without colour. */
  signed?: boolean;
}

export function useMoney() {
  const currency = useAppSelector((s) => s.settings.displayCurrency);
  const privacyMode = useAppSelector((s) => s.settings.privacyMode);

  const money = useCallback(
    (value: number, options: MoneyOptions = {}) => {
      const abs = Math.abs(value);
      const base = formatCurrency(
        options.signed ? abs : value,
        currency,
        abs >= 1000
          ? { compact: options.compact ?? false, decimals: 0 }
          : { compact: options.compact ?? false },
      );
      const sign = options.signed ? (value > 0 ? '+' : value < 0 ? '−' : '') : '';
      return maskIfPrivate(`${sign}${base}`, privacyMode);
    },
    [currency, privacyMode],
  );

  return { money, currency, privacyMode };
}
