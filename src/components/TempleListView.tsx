import React, { useMemo, useRef, useState } from 'react';
import { ArrowLeft, Search, BookOpen, MapPin, Sparkles, X } from 'lucide-react';
import type { CountySummary, Temple } from '../types';
import { TempleCard } from './TempleCard';
import { formatDeity } from '../utils/deities';

interface TempleListViewProps {
  county: CountySummary;
  townName: string;
  temples: Temple[];
  loading: boolean;
  /** Temple to reveal and highlight; focusRequest changes each time a jump is requested */
  focusTempleId: string | null;
  focusRequest: number;
  onBackToCounty: () => void;
  onSelectTown: (townName: string) => void;
}

const PAGE_SIZE = 24;

export const TempleListView: React.FC<TempleListViewProps> = ({
  county,
  townName,
  temples,
  loading,
  focusTempleId,
  focusRequest,
  onBackToCounty,
  onSelectTown,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDeity, setSelectedDeity] = useState<string>('ALL');
  const [onlyWithHistory, setOnlyWithHistory] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Reset filters when switching district
  React.useEffect(() => {
    setSearchQuery('');
    setSelectedDeity('ALL');
    setOnlyWithHistory(false);
    setVisibleCount(PAGE_SIZE);
  }, [county.id, townName]);

  // On narrow screens the district switcher is a horizontal strip: keep the active one in view
  const switcherRef = useRef<HTMLDivElement>(null);
  const activeTownRef = useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    const strip = switcherRef.current;
    const active = activeTownRef.current;
    if (!strip || !active || strip.scrollWidth <= strip.clientWidth) return;
    strip.scrollLeft = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
  }, [county.id, townName]);

  // Reveal a requested temple: clear filters, page far enough to include it, then scroll to it.
  // Declared after the reset effect so its visibleCount wins when both run in one commit.
  const pendingScrollRef = useRef<string | null>(null);
  React.useEffect(() => {
    if (!focusTempleId || loading) return;
    const index = temples.findIndex((t) => t.id === focusTempleId);
    if (index < 0) return;
    setSearchQuery('');
    setSelectedDeity('ALL');
    setOnlyWithHistory(false);
    setVisibleCount((prev) => Math.max(prev, Math.ceil((index + 1) / PAGE_SIZE) * PAGE_SIZE));
    pendingScrollRef.current = focusTempleId;
  }, [focusTempleId, focusRequest, temples, loading]);

  React.useEffect(() => {
    const id = pendingScrollRef.current;
    if (!id) return;
    const card = document.getElementById(`temple-${id}`);
    if (!card) return;
    pendingScrollRef.current = null;
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  const topDeities = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of temples) {
      const main = t.deity.split(/[（(、，,]/)[0].trim();
      if (main && main !== '未註明') {
        counts.set(main, (counts.get(main) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
  }, [temples]);

  const richHistoryCount = useMemo(
    () => temples.filter((t) => t.historySource !== 'moi').length,
    [temples],
  );

  const filteredTemples = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return temples.filter((t) => {
      if (onlyWithHistory && t.historySource === 'moi') return false;
      if (selectedDeity !== 'ALL' && !t.deity.includes(selectedDeity)) return false;
      if (q) {
        const hay = `${t.name} ${formatDeity(t.deity)} ${t.address} ${t.history} ${t.religion}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [temples, searchQuery, selectedDeity, onlyWithHistory]);

  const visibleTemples = filteredTemples.slice(0, visibleCount);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-[#e6d5bd] bg-gradient-to-br from-[#fffdf9] via-[#fcf6ec] to-[#f8ecd9] p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <button
              type="button"
              onClick={onBackToCounty}
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#b93829] hover:text-[#8c261b] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回 {county.name} 鄉鎮市區地圖
            </button>
            <div className="flex flex-wrap items-baseline gap-3">
              <h2 className="font-serif-tc text-2xl sm:text-3xl font-black text-[#2c1f1a]">
                {county.name} {townName}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#b93829]/10 px-3 py-0.5 text-xs font-semibold text-[#a12b1e]">
                <MapPin className="h-3 w-3" />
                共 {temples.length} 間傳統廟宇
              </span>
              {richHistoryCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#c99846]/15 px-3 py-0.5 text-xs font-semibold text-[#8c611e]">
                  <BookOpen className="h-3 w-3" />
                  {richHistoryCount} 間含詳細歷史沿革
                </span>
              )}
            </div>
          </div>

          {/* Search Input */}
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9a7d67]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder="搜尋廟名、主神、地址..."
              className="w-full rounded-xl border border-[#dfcab0] bg-white py-2.5 pl-10 pr-9 text-sm text-[#2c221e] placeholder-[#a58c78] shadow-xs focus:border-[#b93829] focus:outline-none focus:ring-2 focus:ring-[#b93829]/15"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#9a7d67] hover:bg-[#f5ebd9] hover:text-[#2c221e] cursor-pointer"
                aria-label="清除搜尋"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Quick District Switcher within the same county */}
        <div className="mt-4 border-t border-[#ebd9bf] pt-3.5">
          <div className="mb-2 text-xs font-medium text-[#7d624d]">
            快速切換 {county.name} 其他區域：
          </div>
          <div
            ref={switcherRef}
            className="relative -mx-5 flex gap-1.5 overflow-x-auto px-5 py-0.5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
          >
            {county.towns.map((t) => {
              const active = t.name === townName;
              return (
                <button
                  key={t.id}
                  ref={active ? activeTownRef : undefined}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelectTown(t.name)}
                  className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#b93829] text-white shadow-xs'
                      : 'border border-[#e6d5bd] bg-white/80 text-[#5d473a] hover:border-[#b93829] hover:text-[#b93829]'
                  }`}
                >
                  {t.name}{' '}
                  <span className={active ? 'text-white/80' : 'text-[#9c816c]'}>
                    ({t.count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Deity Filter Pills + Rich History Toggle */}
      {!loading && temples.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#7c614c] mr-1">
              <Sparkles className="h-3.5 w-3.5 text-[#c8862b]" />
              主神篩選：
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedDeity('ALL');
                setVisibleCount(PAGE_SIZE);
              }}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                selectedDeity === 'ALL'
                  ? 'bg-[#2c1f1a] text-white'
                  : 'border border-[#e3d2bb] bg-white text-[#5e493b] hover:border-[#b93829]'
              }`}
            >
              全部 ({temples.length})
            </button>
            {topDeities.map(([deity, cnt]) => (
              <button
                key={deity}
                type="button"
                onClick={() => {
                  setSelectedDeity(deity === selectedDeity ? 'ALL' : deity);
                  setVisibleCount(PAGE_SIZE);
                }}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  selectedDeity === deity
                    ? 'bg-[#b93829] text-white'
                    : 'border border-[#e3d2bb] bg-white text-[#5e493b] hover:border-[#b93829] hover:text-[#b93829]'
                }`}
              >
                {formatDeity(deity)} ({cnt})
              </button>
            ))}
          </div>

          {richHistoryCount > 0 && (
            <label className="inline-flex items-center gap-2 rounded-full border border-[#e3d2bb] bg-white px-3.5 py-1.5 text-xs font-medium text-[#5e493b] cursor-pointer hover:border-[#b93829]">
              <input
                type="checkbox"
                checked={onlyWithHistory}
                onChange={(e) => {
                  setOnlyWithHistory(e.target.checked);
                  setVisibleCount(PAGE_SIZE);
                }}
                className="accent-[#b93829]"
              />
              只顯示含詳細歷史沿革 ({richHistoryCount})
            </label>
          )}
        </div>
      )}

      {/* Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-64 animate-pulse rounded-2xl border border-[#eadcc8] bg-[#fffaf2]"
            />
          ))}
        </div>
      ) : filteredTemples.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#dcc9ae] bg-[#fffdf9] p-12 text-center">
          <p className="font-serif-tc text-lg font-bold text-[#6e5645]">
            {temples.length === 0
              ? `${county.name}${townName} 目前無內政部登記傳統寺廟資料`
              : '找不到符合篩選條件的廟宇'}
          </p>
          {temples.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedDeity('ALL');
                setOnlyWithHistory(false);
              }}
              className="mt-4 rounded-xl bg-[#b93829] px-4 py-2 text-xs font-semibold text-white hover:bg-[#992b1e] cursor-pointer"
            >
              重設篩選條件
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="text-xs text-[#7c6451]">
            顯示 {visibleTemples.length} / {filteredTemples.length} 間廟宇（優先排序含完整歷史沿革之宮廟）
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {visibleTemples.map((temple) => (
              <TempleCard
                key={temple.id}
                temple={temple}
                highlighted={temple.id === focusTempleId}
              />
            ))}
          </div>

          {visibleCount < filteredTemples.length && (
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="rounded-xl border border-[#d6bc98] bg-white px-6 py-2.5 text-sm font-semibold text-[#7b4d2b] shadow-xs transition-colors hover:border-[#b93829] hover:bg-[#fdf5eb] hover:text-[#b93829] cursor-pointer"
              >
                載入更多廟宇（還有 {filteredTemples.length - visibleCount} 間）
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
