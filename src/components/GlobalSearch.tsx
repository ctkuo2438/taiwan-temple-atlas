import React, { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { BookOpen, MapPin, Search, X } from 'lucide-react';
import type { CountySummary, SearchIndexFile, TownSummary } from '../types';
import { formatDeity } from '../utils/deities';

interface GlobalSearchProps {
  counties: CountySummary[];
  onSelectCounty: (county: CountySummary) => void;
  onSelectTown: (countyId: string, townName: string) => void;
  onSelectTemple: (countyId: string, townName: string, templeId: string) => void;
}

interface TempleEntry {
  id: string;
  name: string;
  countyId: string;
  town: string;
  deity: string;
  hasHistory: boolean;
}

type SearchResult =
  | { kind: 'county'; key: string; county: CountySummary }
  | { kind: 'town'; key: string; county: CountySummary; town: TownSummary }
  | { kind: 'temple'; key: string; entry: TempleEntry; county: CountySummary | undefined };

const MAX_PLACE_RESULTS = 6;
const MAX_TEMPLE_RESULTS = 50;
const EXAMPLE_QUERIES = ['龍山寺', '媽祖', '北港', '大同 土地公'];

// Everyday names people search by -> how deities are written in the MOI registry
const DEITY_ALIASES: Record<string, string[]> = {
  媽祖: ['天上聖母', '媽祖'],
  土地公: ['福德正神', '土地公'],
  關公: ['關聖帝君'],
  恩主公: ['關聖帝君', '恩主'],
  觀音: ['觀世音', '觀音'],
  王爺: ['千歲', '王爺'],
  太子爺: ['中壇元帥', '太子'],
  三太子: ['中壇元帥', '太子'],
  上帝公: ['玄天上帝'],
  大道公: ['保生大帝'],
  城隍爺: ['城隍'],
  佛祖: ['釋迦牟尼佛', '佛祖'],
};

/** Length-preserving fold so 臺/台 and letter case never block a match (keeps highlight offsets valid). */
function fold(s: string): string {
  return s.toLowerCase().replace(/臺/g, '台');
}

let indexPromise: Promise<TempleEntry[]> | null = null;

/** Fetches the search index once; a failed load is forgotten so the next attempt retries. */
function loadSearchIndex(): Promise<TempleEntry[]> {
  if (!indexPromise) {
    indexPromise = fetch('/data/search-index.json')
      .then((res) => {
        if (!res.ok) throw new Error(`search index HTTP ${res.status}`);
        return res.json() as Promise<SearchIndexFile>;
      })
      .then(({ fields, rows }) => {
        const col = (name: string) => {
          const i = fields.indexOf(name);
          if (i < 0) throw new Error(`search index is missing field "${name}"`);
          return i;
        };
        const [id, name, countyId, town, deity, hasHistory] = [
          'id',
          'name',
          'countyId',
          'town',
          'deity',
          'hasHistory',
        ].map(col);
        return rows.map((r) => ({
          id: String(r[id]),
          name: String(r[name]),
          countyId: String(r[countyId]),
          town: String(r[town]),
          deity: String(r[deity]),
          hasHistory: r[hasHistory] === 1,
        }));
      })
      .catch((err) => {
        indexPromise = null;
        throw err;
      });
  }
  return indexPromise;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Bolds the first occurrence of any query term inside `text`. */
const Highlight: React.FC<{ text: string; terms: string[] }> = ({ text, terms }) => {
  const folded = fold(text);
  let best: { start: number; len: number } | null = null;
  for (const term of terms) {
    const start = folded.indexOf(term);
    if (start >= 0 && (!best || start < best.start)) best = { start, len: term.length };
  }
  if (!best) return <>{text}</>;
  return (
    <>
      {text.slice(0, best.start)}
      <mark className="rounded-sm bg-[#f8dfc4] px-0.5 text-inherit">
        {text.slice(best.start, best.start + best.len)}
      </mark>
      {text.slice(best.start + best.len)}
    </>
  );
};

export const GlobalSearch: React.FC<GlobalSearchProps> = ({
  counties,
  onSelectCounty,
  onSelectTown,
  onSelectTemple,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [entries, setEntries] = useState<TempleEntry[] | null>(null);
  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');

  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const optionId = (i: number) => `${listId}-opt-${i}`;

  const ensureIndex = useCallback(() => {
    if (entries || loadState === 'loading') return;
    setLoadState('loading');
    loadSearchIndex()
      .then((rows) => {
        setEntries(rows);
        setLoadState('ready');
      })
      .catch(() => setLoadState('error'));
  }, [entries, loadState]);

  // The native dialog is the source of truth; `open` only mirrors it (via onClose) for effects.
  // Driving showModal()/close() directly avoids missing a reopen that lands before the close event.
  const openSearch = useCallback(() => {
    ensureIndex();
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      inputRef.current?.focus();
      inputRef.current?.select();
    }
    setOpen(true);
  }, [ensureIndex]);

  const closeSearch = useCallback(() => dialogRef.current?.close(), []);

  // The page behind a modal should not scroll
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previous;
    };
  }, [open]);

  // "/" or Cmd/Ctrl+K opens search from anywhere
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const dialog = dialogRef.current;
      // While open, keys belong to the search field (so "/" can still be typed)
      if (dialog?.open) return;
      // Right after closing, focus can linger on the hidden search input for a moment;
      // only fields outside the dialog count as "typing elsewhere"
      const typingElsewhere =
        isTypingTarget(e.target) && !(e.target instanceof Node && dialog?.contains(e.target));
      const isSlash = e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !typingElsewhere;
      const isCmdK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k';
      if (isSlash || isCmdK) {
        e.preventDefault();
        openSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openSearch]);

  const countyById = useMemo(() => new Map(counties.map((c) => [c.id, c])), [counties]);

  // Folded haystacks are built once per index load, not per keystroke
  const searchable = useMemo(
    () =>
      (entries ?? []).map((entry) => ({
        entry,
        name: fold(entry.name),
        // Includes the everyday name, so 觀音 also finds temples registered as 圓通自在天尊
        deity: fold(formatDeity(entry.deity)),
        place: fold(`${countyById.get(entry.countyId)?.name ?? ''}${entry.town}`),
      })),
    [entries, countyById],
  );

  const deferredQuery = useDeferredValue(query);
  const terms = useMemo(() => fold(deferredQuery).split(/\s+/).filter(Boolean), [deferredQuery]);

  const { places, temples, templeTotal } = useMemo(() => {
    if (terms.length === 0) return { places: [], temples: [], templeTotal: 0 };

    const placeResults: SearchResult[] = [];
    for (const county of counties) {
      const countyName = fold(county.name);
      if (terms.every((t) => countyName.includes(t))) {
        placeResults.push({ kind: 'county', key: `c-${county.id}`, county });
      }
    }
    const townMatches: { county: CountySummary; town: TownSummary }[] = [];
    for (const county of counties) {
      for (const town of county.towns) {
        const hay = fold(`${county.name}${town.name}`);
        if (terms.every((t) => hay.includes(t))) townMatches.push({ county, town });
      }
    }
    townMatches.sort((a, b) => b.town.count - a.town.count);
    for (const m of townMatches) {
      placeResults.push({ kind: 'town', key: `t-${m.county.id}-${m.town.name}`, ...m });
    }

    const scored: { score: number; entry: TempleEntry }[] = [];
    for (const item of searchable) {
      let score = 0;
      for (const term of terms) {
        let s = 0;
        if (item.name === term) s = 10;
        else if (item.name.startsWith(term)) s = 6;
        else if (item.name.includes(term)) s = 5;
        else if ((DEITY_ALIASES[term] ?? [term]).some((d) => item.deity.includes(d))) s = 3;
        else if (item.place.includes(term)) s = 2;
        if (s === 0) {
          score = 0;
          break;
        }
        score += s;
      }
      if (score > 0) scored.push({ score, entry: item.entry });
    }
    scored.sort(
      (a, b) =>
        b.score - a.score ||
        Number(b.entry.hasHistory) - Number(a.entry.hasHistory) ||
        a.entry.name.length - b.entry.name.length,
    );

    return {
      places: placeResults.slice(0, MAX_PLACE_RESULTS),
      temples: scored.slice(0, MAX_TEMPLE_RESULTS).map(
        ({ entry }): SearchResult => ({
          kind: 'temple',
          key: `p-${entry.id}`,
          entry,
          county: countyById.get(entry.countyId),
        }),
      ),
      templeTotal: scored.length,
    };
  }, [terms, counties, searchable, countyById]);

  const options = useMemo(() => [...places, ...temples], [places, temples]);

  useEffect(() => setActiveIndex(0), [deferredQuery]);

  // Keep the keyboard-selected option visible inside the results pane
  useEffect(() => {
    if (!open) return;
    document.getElementById(`${listId}-opt-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open, listId]);

  const choose = (result: SearchResult) => {
    closeSearch();
    if (result.kind === 'county') onSelectCounty(result.county);
    else if (result.kind === 'town') onSelectTown(result.county.id, result.town.name);
    else onSelectTemple(result.entry.countyId, result.entry.town, result.entry.id);
  };

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // While an IME (e.g. Zhuyin) is composing, arrows and Enter belong to the candidate window
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'ArrowDown' && options.length > 0) {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % options.length);
    } else if (e.key === 'ArrowUp' && options.length > 0) {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + options.length) % options.length);
    } else if (e.key === 'Enter' && options[activeIndex]) {
      e.preventDefault();
      choose(options[activeIndex]);
    }
  };

  const renderOption = (result: SearchResult, index: number) => {
    const active = index === activeIndex;
    const base = `flex w-full cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 text-left ${
      active ? 'bg-[#fdf1ed]' : 'hover:bg-[#faf3e8]'
    }`;
    const common = {
      id: optionId(index),
      role: 'option' as const,
      'aria-selected': active,
      className: base,
      onMouseMove: () => setActiveIndex(index),
      onClick: () => choose(result),
    };

    if (result.kind === 'temple') {
      const { entry, county } = result;
      return (
        <li key={result.key} {...common}>
          <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#b93829]/70" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="truncate font-serif-tc text-[15px] font-bold text-[#2c1f1a]">
                <Highlight text={entry.name} terms={terms} />
              </span>
              {entry.hasHistory && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-[#f9ecea] px-1.5 py-0.5 text-[11px] font-medium text-[#a32e22]">
                  <BookOpen className="h-3 w-3" aria-hidden="true" />
                  沿革
                </span>
              )}
            </span>
            <span className="mt-0.5 block truncate text-xs text-[#7c634f]">
              {county?.name} {entry.town}・主祀 <Highlight text={formatDeity(entry.deity)} terms={terms} />
            </span>
          </span>
        </li>
      );
    }

    const name = result.kind === 'county' ? result.county.name : `${result.county.name} ${result.town.name}`;
    const count = result.kind === 'county' ? result.county.count : result.town.count;
    return (
      <li key={result.key} {...common}>
        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#b93829]" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[#2c1f1a]">
          <Highlight text={name} terms={terms} />
        </span>
        <span className="shrink-0 text-xs text-[#7c634f]">{count.toLocaleString()} 間廟宇</span>
      </li>
    );
  };

  const hasQuery = terms.length > 0;

  return (
    <>
      {/* Desktop trigger looks like a search field; phones get an icon button */}
      <button
        type="button"
        onClick={openSearch}
        onPointerEnter={ensureIndex}
        onFocus={ensureIndex}
        className="hidden md:inline-flex w-64 lg:w-72 items-center gap-2 rounded-full border border-[#e3d2bb] bg-white/90 px-3.5 py-2 text-left text-xs text-[#8a7261] transition-colors hover:border-[#b93829] cursor-pointer"
      >
        <Search className="h-3.5 w-3.5 text-[#9a7d67]" aria-hidden="true" />
        <span className="flex-1">搜尋廟名、主神、地區</span>
        <kbd className="rounded border border-[#e3d2bb] bg-[#faf5ec] px-1.5 font-sans text-[11px] text-[#8a7261]">
          /
        </kbd>
      </button>
      <button
        type="button"
        onClick={openSearch}
        aria-label="搜尋全台廟宇"
        className="md:hidden inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#e3d2bb] bg-white/90 text-[#7c5634] cursor-pointer"
      >
        <Search className="h-4.5 w-4.5" aria-hidden="true" />
      </button>

      <dialog
        ref={dialogRef}
        aria-label="搜尋全台廟宇"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) closeSearch();
        }}
        className="m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-[#fffdf9] p-0 text-[#2c221e] backdrop:bg-[#2c1f1a]/45 sm:mx-auto sm:mt-[12vh] sm:h-auto sm:max-h-[min(640px,80vh)] sm:w-[min(640px,calc(100%-2rem))] sm:rounded-2xl sm:border sm:border-[#e6d6bf] sm:shadow-2xl"
      >
        <div className="flex h-full flex-col sm:max-h-[min(640px,80vh)]">
          <div className="flex items-center gap-2 border-b border-[#efe3d1] px-4 py-3">
            <Search className="h-4.5 w-4.5 shrink-0 text-[#9a7d67]" aria-hidden="true" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onInputKeyDown}
              placeholder="搜尋廟名、主神（如：媽祖）或鄉鎮"
              role="combobox"
              aria-expanded={options.length > 0}
              aria-controls={listId}
              aria-activedescendant={options.length > 0 ? optionId(activeIndex) : undefined}
              aria-autocomplete="list"
              enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent py-1 text-base text-[#2c221e] placeholder-[#a58c78] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                className="rounded-full p-1 text-[#9a7d67] hover:bg-[#f5ebd9] hover:text-[#2c221e] cursor-pointer"
                aria-label="清除搜尋"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={closeSearch}
              className="shrink-0 rounded-lg px-2 py-1 text-sm font-medium text-[#b93829] hover:bg-[#fdf1ed] cursor-pointer sm:hidden"
            >
              取消
            </button>
            <kbd className="hidden shrink-0 rounded border border-[#e3d2bb] bg-[#faf5ec] px-1.5 py-0.5 font-sans text-[11px] text-[#8a7261] sm:inline">
              Esc
            </kbd>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain px-2 py-2">
            {!hasQuery ? (
              <div className="px-3 py-4">
                <p className="text-sm text-[#6e5746]">可輸入廟名、主祀神祇或縣市鄉鎮，多個關鍵字以空白分隔。</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {EXAMPLE_QUERIES.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => {
                        setQuery(q);
                        inputRef.current?.focus();
                      }}
                      className="rounded-full border border-[#e3d2bb] bg-white px-3 py-1 text-xs text-[#5e493b] hover:border-[#b93829] hover:text-[#b93829] cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : loadState === 'error' ? (
              <div className="px-3 py-8 text-center text-sm text-[#6e5746]">
                廟宇索引載入失敗。
                <button
                  type="button"
                  onClick={ensureIndex}
                  className="ml-1 font-semibold text-[#b93829] underline underline-offset-2 cursor-pointer"
                >
                  重試
                </button>
              </div>
            ) : (
              <ul id={listId} role="listbox" aria-label="搜尋結果" className="space-y-0.5">
                {places.length > 0 && (
                  <li role="presentation" className="px-3 pb-1 pt-2 text-[11px] font-bold tracking-wider text-[#9a7d67]">
                    地區
                  </li>
                )}
                {places.map((r, i) => renderOption(r, i))}
                {loadState === 'loading' && (
                  <li role="presentation" className="px-3 py-6 text-center text-sm text-[#7c634f]">
                    正在載入全台廟宇索引…
                  </li>
                )}
                {loadState === 'ready' && temples.length > 0 && (
                  <li role="presentation" className="px-3 pb-1 pt-3 text-[11px] font-bold tracking-wider text-[#9a7d67]">
                    廟宇・共 {templeTotal.toLocaleString()} 筆
                    {templeTotal > MAX_TEMPLE_RESULTS && `（顯示前 ${MAX_TEMPLE_RESULTS} 筆，可再加關鍵字縮小範圍）`}
                  </li>
                )}
                {temples.map((r, i) => renderOption(r, places.length + i))}
                {loadState === 'ready' && options.length === 0 && (
                  <li role="presentation" className="px-3 py-8 text-center text-sm text-[#6e5746]">
                    找不到符合「{deferredQuery.trim()}」的廟宇或地區
                  </li>
                )}
              </ul>
            )}
          </div>

          <div className="hidden items-center gap-4 border-t border-[#efe3d1] px-4 py-2 text-[11px] text-[#8a7261] sm:flex">
            <span>↑ ↓ 選擇</span>
            <span>Enter 開啟</span>
            <span>Esc 關閉</span>
          </div>
        </div>
      </dialog>
    </>
  );
};
