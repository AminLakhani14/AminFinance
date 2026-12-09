/**
 * Symbol field for the transaction dialog: a search box that suggests matching
 * instruments from the chosen asset class as the user types.
 *
 * Nothing is shown until something is typed. A list that opens on focus reads
 * as a dropdown, and on a phone it covers the form the moment the keyboard
 * comes up, leaving no room to type.
 *
 * Fed by the same `/api/market/:assetClass` listings the Market page uses
 * (cached server-side), so it costs one request per class. A plain <select>
 * would not do — PSX alone lists several hundred symbols — and a native
 * <datalist> is unreliable in the Android WebView the mobile app runs in.
 *
 * Free text is still accepted: a delisted stock or an old pair has to stay
 * recordable, and the listing may simply fail to load.
 *
 * The list is absolutely positioned against the nearest positioned ancestor
 * (the dialog's Symbol/Type row), so it spans the whole form width. It sits
 * inside the dialog's scroll area, which therefore grows to fit it rather
 * than clipping it.
 */
import { useId, useMemo, useRef, useState } from "react";
import { Loader2, Search } from "lucide-react";
import type { AssetClass, MarketRow } from "@aminfinance/shared";
import { useGetMarketListingQuery } from "@/services/endpoints";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

/** The metals list is fixed and short; keep it here so it shows even offline. */
const METALS: Array<{ symbol: string; name: string }> = [
  { symbol: "XAUUSD", name: "Gold (spot, troy oz)" },
  { symbol: "XAGUSD", name: "Silver (spot, troy oz)" },
  { symbol: "XPTUSD", name: "Platinum (spot, troy oz)" },
  { symbol: "XPDUSD", name: "Palladium (spot, troy oz)" },
];

/** Short enough to sit above a phone keyboard without scrolling. */
const MAX_OPTIONS = 8;

export interface SymbolOption {
  symbol: string;
  name: string | null;
  price: number | null;
  currency: string | null;
}

interface SymbolPickerProps {
  label: string;
  assetClass: AssetClass;
  value: string;
  onChange: (symbol: string) => void;
  /** Called when the user picks from the list (not when they type). */
  onSelect: (option: SymbolOption) => void;
  placeholder: string;
  inputClassName: string;
  autoFocus?: boolean;
}

function toOption(row: MarketRow): SymbolOption {
  return {
    symbol: row.symbol,
    name: row.name ?? null,
    price: Number.isFinite(row.price) && row.price > 0 ? row.price : null,
    currency: row.currency ?? null,
  };
}

export function SymbolPicker({
  label,
  assetClass,
  value,
  onChange,
  onSelect,
  placeholder,
  inputClassName,
  autoFocus,
}: SymbolPickerProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();
  const listId = `${id}-list`;

  const listing = useGetMarketListingQuery(
    assetClass === "crypto" ? { assetClass, quote: "USDT" } : { assetClass },
  );

  const all = useMemo<SymbolOption[]>(() => {
    const rows = listing.data?.assetClass === assetClass ? listing.data.rows : [];
    if (assetClass === "commodity") {
      const priced = new Map(rows.map((r) => [r.symbol, r]));
      return METALS.map((m) => {
        const row = priced.get(m.symbol);
        return row ? { ...toOption(row), name: m.name } : { ...m, price: null, currency: null };
      });
    }
    return rows.map(toOption);
  }, [listing.data, assetClass]);

  const options = useMemo(() => {
    const needle = value.trim().toUpperCase();
    if (!needle) return [];
    // Ticker prefix first, then ticker substring, then company name — so "FF"
    // puts FFC and FFL above anything that merely mentions "ff" in its name.
    const prefix: SymbolOption[] = [];
    const contains: SymbolOption[] = [];
    const byName: SymbolOption[] = [];
    for (const o of all) {
      if (o.symbol.startsWith(needle)) prefix.push(o);
      else if (o.symbol.includes(needle)) contains.push(o);
      else if (o.name?.toUpperCase().includes(needle)) byName.push(o);
    }
    return [...prefix, ...contains, ...byName].slice(0, MAX_OPTIONS);
  }, [all, value]);

  function choose(option: SymbolOption) {
    onSelect(option);
    setOpen(false);
  }

  function moveActive(next: number) {
    setActive(next);
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${next}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(value.trim() !== "");
      else if (options.length) moveActive(Math.min(active + 1, options.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (options.length) moveActive(Math.max(active - 1, 0));
    } else if (e.key === "Enter") {
      if (open && options[active]) {
        e.preventDefault();
        choose(options[active]);
      }
    } else if (e.key === "Escape" && open) {
      // Close the list, not the whole dialog.
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  }

  return (
    <div>
      <label className="block" htmlFor={`${id}-input`}>
        <span className="mb-1 block text-xs font-medium text-text-muted">{label}</span>
      </label>
      <div className="relative">
        <input
          id={`${id}-input`}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={value}
          onChange={(e) => {
            onChange(e.target.value.toUpperCase());
            setOpen(e.target.value.trim() !== "");
            setActive(0);
          }}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          className={cn(inputClassName, "pl-8")}
          autoFocus={autoFocus}
        />
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
      </div>
      {open && value.trim() ? (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          // Keep focus in the input so a tap on an option does not blur it
          // (and close the list) before the selection lands.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-y-auto overscroll-contain rounded-lg border border-border-strong py-1 shadow-xl popover-solid"
        >
          {listing.isFetching && all.length === 0 ? (
            <li className="flex items-center gap-2 px-3 py-2 text-xs text-text-subtle">
              <Loader2 className="size-3.5 animate-spin" /> Loading symbols…
            </li>
          ) : options.length === 0 ? (
            <li className="px-3 py-2 text-xs text-text-subtle">
              {listing.isError && all.length === 0
                ? "Couldn't load the symbol list — type the symbol instead."
                : value.trim()
                  ? `No match. "${value.trim().toUpperCase()}" will be used as typed.`
                  : "No symbols available."}
            </li>
          ) : (
            options.map((o, i) => (
              <li
                key={o.symbol}
                role="option"
                data-index={i}
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o)}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-3 px-3 py-1.5 text-sm",
                  i === active ? "bg-accent/15 text-text" : "text-text-muted",
                  o.symbol === value && "font-semibold text-text",
                )}
              >
                <span className="min-w-0">
                  <span className="block font-medium text-text">{o.symbol}</span>
                  {o.name ? (
                    <span className="block truncate text-xs text-text-subtle">{o.name}</span>
                  ) : null}
                </span>
                {o.price != null && o.currency ? (
                  <span className="nums shrink-0 text-xs text-text-subtle">
                    {formatCurrency(o.price, o.currency)}
                  </span>
                ) : null}
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
