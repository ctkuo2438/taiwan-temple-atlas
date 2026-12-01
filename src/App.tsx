import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as MapIcon,
  BookOpen,
  Building2,
  Search,
  ArrowLeft,
} from 'lucide-react';
import type {
  CountySummary,
  CountyTemplesData,
  SummaryData,
  TaiwanTopology,
} from './types';
import { parseRegionKey, TaiwanMap } from './components/TaiwanMap';
import { CountyMap } from './components/CountyMap';
import { TempleListView } from './components/TempleListView';
import { GlobalSearch } from './components/GlobalSearch';

const REGIONS_ORDER = ['北部', '中部', '南部', '東部', '離島'];

export default function App() {
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [topology, setTopology] = useState<TaiwanTopology | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedCountyId, setSelectedCountyId] = useState<string | null>(null);
  const [selectedTownName, setSelectedTownName] = useState<string | null>(null);
  // Temple to scroll to and highlight (from search or a deep link); the counter re-triggers
  // the jump when the same temple is chosen again
  const [focusTempleId, setFocusTempleId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);

  // County name, or "county/town" for an island township hovered on the national map
  const [hoveredRegion, setHoveredRegion] = useState<string | null>(null);
  const [hoveredTown, setHoveredTown] = useState<string | null>(null);
  const [townFilter, setTownFilter] = useState('');

  const countyCacheRef = useRef<Map<string, CountyTemplesData>>(new Map());
  const [countyData, setCountyData] = useState<CountyTemplesData | null>(null);
  // County whose JSON failed to load, so the view can stop showing a loading state for it
  const [countyLoadFailedId, setCountyLoadFailedId] = useState<string | null>(null);

  // Load initial summary + Taiwan TopoJSON map
  useEffect(() => {
    let cancelled = false;
    async function loadBase() {
      try {
        const [sumRes, topoRes] = await Promise.all([
          fetch('/data/summary.json'),
          fetch('/data/taiwan-towns.topo.json'),
        ]);
        if (!sumRes.ok || !topoRes.ok) {
          throw new Error('無法載入地圖或廟宇摘要資料');
        }
        const [sumJson, topoJson] = await Promise.all([sumRes.json(), topoRes.json()]);
        if (!cancelled) {
          setSummary(sumJson);
          setTopology(topoJson);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : '資料載入失敗');
        }
      }
    }
    loadBase();
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync URL hash -> state (supports browser Back/Forward & deep links)
  useEffect(() => {
    const applyHash = () => {
      const hash = decodeURIComponent(window.location.hash || '').replace(/^#\/?/, '');
      if (!hash) {
        setSelectedCountyId(null);
        setSelectedTownName(null);
        setFocusTempleId(null);
        return;
      }
      const parts = hash.split('/').filter(Boolean);
      if (parts[0] === 'county' && parts[1]) {
        setSelectedCountyId(parts[1]);
        setSelectedTownName(parts[2] || null);
        setFocusTempleId((parts[2] && parts[3]) || null);
      }
    };
    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, []);

  const navigateHome = useCallback(() => {
    window.location.hash = '/';
    setSelectedCountyId(null);
    setSelectedTownName(null);
    setFocusTempleId(null);
    setHoveredRegion(null);
    setHoveredTown(null);
    setTownFilter('');
  }, []);

  const navigateCounty = useCallback((county: CountySummary) => {
    window.location.hash = `/county/${encodeURIComponent(county.id)}`;
    setSelectedCountyId(county.id);
    setSelectedTownName(null);
    setFocusTempleId(null);
    setHoveredRegion(null);
    setHoveredTown(null);
    setTownFilter('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateTown = useCallback(
    (countyId: string, townName: string) => {
      window.location.hash = `/county/${encodeURIComponent(countyId)}/${encodeURIComponent(townName)}`;
      setSelectedCountyId(countyId);
      setSelectedTownName(townName);
      setFocusTempleId(null);
      setHoveredTown(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [],
  );

  // Opens the temple's district and lets TempleListView scroll it into view (no scroll-to-top here)
  const navigateTemple = useCallback((countyId: string, townName: string, templeId: string) => {
    window.location.hash = `/county/${encodeURIComponent(countyId)}/${encodeURIComponent(townName)}/${encodeURIComponent(templeId)}`;
    setSelectedCountyId(countyId);
    setSelectedTownName(townName);
    setFocusTempleId(templeId);
    setFocusRequest((n) => n + 1);
    setHoveredRegion(null);
    setHoveredTown(null);
    setTownFilter('');
  }, []);

  const selectedCounty = useMemo(() => {
    if (!summary || !selectedCountyId) return null;
    return summary.counties.find((c) => c.id === selectedCountyId) || null;
  }, [summary, selectedCountyId]);

  // Lazy-load county temple JSON whenever a county is selected
  useEffect(() => {
    if (!selectedCountyId) {
      setCountyData(null);
      return;
    }
    const cached = countyCacheRef.current.get(selectedCountyId);
    if (cached) {
      setCountyData(cached);
      return;
    }
    let cancelled = false;
    setCountyLoadFailedId(null);
    fetch(`/data/counties/${encodeURIComponent(selectedCountyId)}.json`)
      .then((r) => {
        if (!r.ok) throw new Error('讀取縣市資料失敗');
        return r.json();
      })
      .then((json: CountyTemplesData) => {
        countyCacheRef.current.set(selectedCountyId, json);
        if (!cancelled) {
          setCountyData(json);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCountyLoadFailedId(selectedCountyId);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCountyId]);

  const countiesByRegion = useMemo(() => {
    if (!summary) return [];
    return REGIONS_ORDER.map((region) => ({
      region,
      items: summary.counties.filter((c) => c.region === region),
    })).filter((g) => g.items.length > 0);
  }, [summary]);

  const filteredCountyTowns = useMemo(() => {
    if (!selectedCounty) return [];
    const q = townFilter.trim();
    const list = selectedCounty.towns.filter((t) => !q || t.name.includes(q));
    return [...list].sort((a, b) => b.count - a.count);
  }, [selectedCounty, townFilter]);

  // countyData can still hold the previous county while the next one loads; never mix them,
  // since district names repeat across counties (e.g. 東區, 中正區, 信義區)
  const countyDataReady = countyData !== null && countyData.countyId === selectedCountyId;
  const countyLoading = !countyDataReady && countyLoadFailedId !== selectedCountyId;

  const currentTownTemples = useMemo(() => {
    if (!countyDataReady || !selectedTownName) return [];
    return countyData.towns[selectedTownName] || [];
  }, [countyData, countyDataReady, selectedTownName]);

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-[#e5c9b8] bg-white p-8 text-center shadow-sm">
          <h1 className="font-serif-tc text-xl font-bold text-[#9c2b1e]">載入資料失敗</h1>
          <p className="mt-2 text-sm text-[#6b5444]">{loadError}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navigation Header */}
      <header className="sticky top-0 z-40 border-b border-[#e8d8c2] bg-[#faf6ef]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={navigateHome}
            className="flex items-center gap-3 text-left cursor-pointer group"
          >
            {/* Traditional Vermilion Stamp Logo */}
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#c43e2d] to-[#8c2317] text-white shadow-sm ring-2 ring-[#e6c28e]/60 transition-transform group-hover:scale-105">
              <span className="font-serif-tc text-lg font-black leading-none">廟</span>
            </div>
            <div>
              <h1 className="font-serif-tc text-lg sm:text-xl font-black tracking-wide text-[#2c1f1a] group-hover:text-[#9c2b1e] transition-colors">
                臺灣廟宇巡禮圖鑑
              </h1>
              <p className="text-[11px] text-[#7c634f]">
                全台 22 縣市・368 鄉鎮市區宮廟互動地圖
              </p>
            </div>
          </button>

          {summary && (
            <div className="flex items-center gap-2.5">
              <GlobalSearch
                counties={summary.counties}
                onSelectCounty={navigateCounty}
                onSelectTown={navigateTown}
                onSelectTemple={navigateTemple}
              />

              {/* National Stats Pills */}
              <div className="hidden lg:flex items-center gap-2.5 text-xs">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#e6d5bd] bg-white/90 px-3 py-1.5 text-[#5a4537]">
                  <Building2 className="h-3.5 w-3.5 text-[#b93829]" />
                  <span>
                    收錄 <strong className="text-[#2c1f1a]">{summary.totalTemples.toLocaleString()}</strong> 間廟宇
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#e6d5bd] bg-white/90 px-3 py-1.5 text-[#5a4537]">
                  <BookOpen className="h-3.5 w-3.5 text-[#c5882c]" />
                  <span>
                    維基歷史 <strong className="text-[#2c1f1a]">{summary.totalWithHistory.toLocaleString()}</strong> 篇
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">
        {!summary || !topology ? (
          <div className="flex h-[60vh] flex-col items-center justify-center gap-3 text-[#7a614e]">
            <div className="h-10 w-10 animate-spin rounded-full border-3 border-[#e5d2b8] border-t-[#b93829]" />
            <p className="text-sm font-medium">正在載入台灣互動地圖與全台廟宇圖資...</p>
          </div>
        ) : selectedCounty && selectedTownName ? (
          /* LEVEL 3: District Temple Cards View */
          <TempleListView
            county={selectedCounty}
            townName={selectedTownName}
            temples={currentTownTemples}
            loading={countyLoading}
            focusTempleId={focusTempleId}
            focusRequest={focusRequest}
            onBackToCounty={() => navigateCounty(selectedCounty)}
            onSelectTown={(tname) => navigateTown(selectedCounty.id, tname)}
          />
        ) : selectedCounty ? (
          /* LEVEL 2: County -> Districts Floating Map View */
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            {/* Left: Interactive County District SVG Map (pinned on tall desktop viewports while the list scrolls with the page) */}
            <section className="lg:col-span-7 lg:tall:sticky lg:tall:top-24 rounded-3xl border border-[#e6d6bf] bg-[#fffdf9] p-4 sm:p-6 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <button
                    type="button"
                    onClick={navigateHome}
                    className="mb-1 inline-flex items-center gap-1 text-xs font-semibold text-[#b93829] hover:text-[#8c261b] cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    返回全台灣地圖
                  </button>
                  <h2 className="font-serif-tc text-2xl font-black text-[#2c1f1a]">
                    {selectedCounty.name}
                    <span className="ml-2 text-sm font-normal text-[#826853]">
                      請選擇鄉鎮市區
                    </span>
                  </h2>
                </div>
                {(() => {
                  const hoveredInfo = hoveredTown
                    ? selectedCounty.towns.find((t) => t.name === hoveredTown)
                    : null;
                  if (hoveredInfo) {
                    return (
                      <span className="inline-flex items-center gap-2 rounded-full bg-[#b93829] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs">
                        <span>{hoveredInfo.name}</span>
                        <span className="opacity-75">·</span>
                        <span>{hoveredInfo.count.toLocaleString()} 間廟宇 →</span>
                      </span>
                    );
                  }
                  return (
                    <div className="rounded-xl bg-[#faf2e4] px-3 py-1.5 text-xs text-[#6e523a] border border-[#ebd9bf]">
                      共 <strong className="text-[#b93829]">{selectedCounty.count.toLocaleString()}</strong> 間廟宇・
                      <strong>{selectedCounty.townCount}</strong> 區
                    </div>
                  );
                })()}
              </div>

              <CountyMap
                topology={topology}
                county={selectedCounty}
                hoveredTown={hoveredTown}
                onHoverTown={setHoveredTown}
                onSelectTown={(tname) => navigateTown(selectedCounty.id, tname)}
              />
            </section>

            {/* Right: District Selector Panel (Bidirectional Hover Sync) */}
            <aside className="lg:col-span-5 rounded-3xl border border-[#e6d6bf] bg-[#fffdf9] p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-serif-tc text-lg font-bold text-[#2c1f1a] flex items-center gap-2">
                  <MapIcon className="h-4 w-4 text-[#b93829]" />
                  {selectedCounty.name} 各區列表
                </h3>
              </div>

              <div className="relative mt-3">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9a7d67]" />
                <input
                  type="text"
                  value={townFilter}
                  onChange={(e) => setTownFilter(e.target.value)}
                  placeholder={`篩選${selectedCounty.name}的區 / 鄉 / 鎮...`}
                  className="w-full rounded-xl border border-[#e3d2bb] bg-[#fcf9f3] py-2 pl-9 pr-3 text-xs text-[#2c221e] placeholder-[#a58c78] focus:border-[#b93829] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="mt-2.5 grid grid-cols-2 auto-rows-fr gap-2 py-1.5">
                {filteredCountyTowns.map((town) => {
                  const isHovered = hoveredTown === town.name;
                  return (
                    <button
                      key={town.id}
                      type="button"
                      onMouseEnter={() => setHoveredTown(town.name)}
                      onMouseLeave={() => setHoveredTown(null)}
                      onClick={() => navigateTown(selectedCounty.id, town.name)}
                      className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all cursor-pointer ${
                        isHovered
                          ? 'border-[#b93829] bg-[#fdf1ed] -translate-y-0.5 shadow-sm'
                          : 'border-[#eadcc7] bg-[#fffcf7] hover:border-[#d3a778]'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span
                          className={`font-semibold text-sm ${
                            isHovered ? 'text-[#a32b1e]' : 'text-[#2c1f1a]'
                          }`}
                        >
                          {town.name}
                        </span>
                        <span className="rounded-full bg-[#f5e7d3] px-2 py-0.5 text-[11px] font-semibold text-[#875329]">
                          {town.count}
                        </span>
                      </div>
                      {town.historyCount > 0 && (
                        <span className="mt-1 text-[11px] text-[#9b6b43]">
                          含 {town.historyCount} 篇維基歷史
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </aside>
          </div>
        ) : (
          /* LEVEL 1: National Taiwan Floating Map View */
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            {/* Left: Main Taiwan Interactive Map */}
            <section className="lg:col-span-7 rounded-3xl border border-[#e6d6bf] bg-[#fffdf9] p-4 sm:p-6 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif-tc text-2xl font-black text-[#2c1f1a]">
                  探索全台灣廟宇地圖
                </h2>
                {(() => {
                  const region = hoveredRegion ? parseRegionKey(hoveredRegion) : null;
                  const hoveredInfo = region
                    ? summary.counties.find((c) => c.name === region.county)
                    : null;
                  const hoveredTownInfo =
                    region?.town && hoveredInfo
                      ? hoveredInfo.towns.find((t) => t.name === region.town)
                      : null;
                  if (hoveredInfo && hoveredTownInfo) {
                    return (
                      <span className="inline-flex items-center gap-2 rounded-full bg-[#b93829] px-3.5 py-1 text-xs font-semibold text-white shadow-xs transition-all">
                        <span>
                          {hoveredTownInfo.name}
                          <span className="opacity-75">（{hoveredInfo.name}）</span>
                        </span>
                        <span className="opacity-75">·</span>
                        <span>{hoveredTownInfo.count.toLocaleString()} 間廟宇 →</span>
                      </span>
                    );
                  }
                  if (hoveredInfo) {
                    return (
                      <span className="inline-flex items-center gap-2 rounded-full bg-[#b93829] px-3.5 py-1 text-xs font-semibold text-white shadow-xs transition-all">
                        <span>{hoveredInfo.name}</span>
                        <span className="opacity-75">·</span>
                        <span>{hoveredInfo.count.toLocaleString()} 間廟宇</span>
                        <span className="opacity-75">·</span>
                        <span>{hoveredInfo.townCount} 區 →</span>
                      </span>
                    );
                  }
                  return (
                    <span className="rounded-full bg-[#fdf1e2] border border-[#f0d8b6] px-3 py-1 text-xs font-semibold text-[#9a461c]">
                      點選縣市開始巡禮
                    </span>
                  );
                })()}
              </div>

              <TaiwanMap
                topology={topology}
                counties={summary.counties}
                hoveredRegion={hoveredRegion}
                onHoverRegion={setHoveredRegion}
                onSelectCounty={navigateCounty}
                onSelectTown={navigateTown}
              />
            </section>

            {/* Right: 22 Counties Quick Selector Panel */}
            <aside className="lg:col-span-5 space-y-4">
              <div className="rounded-3xl border border-[#e6d6bf] bg-[#fffdf9] p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <h3 className="font-serif-tc text-lg font-bold text-[#2c1f1a]">
                    依區域快速選取縣市
                  </h3>
                </div>

                <div className="mt-4 space-y-4">
                  {countiesByRegion.map(({ region, items }) => (
                    <div key={region}>
                      <div className="mb-2 flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#b93829]" />
                        <span className="text-xs font-bold tracking-wider text-[#7a583b]">
                          {region}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-2">
                        {items.map((county) => {
                          const isHovered = hoveredRegion === county.name;
                          return (
                            <button
                              key={county.id}
                              type="button"
                              onMouseEnter={() => setHoveredRegion(county.name)}
                              onMouseLeave={() => setHoveredRegion(null)}
                              onClick={() => navigateCounty(county)}
                              className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left transition-all cursor-pointer ${
                                isHovered
                                  ? 'border-[#b93829] bg-[#fdf1ed] -translate-y-0.5 shadow-sm'
                                  : 'border-[#eadcc7] bg-[#fffcf7] hover:border-[#d3a778]'
                              }`}
                            >
                              <span
                                className={`text-xs font-bold ${
                                  isHovered ? 'text-[#a32b1e]' : 'text-[#2c1f1a]'
                                }`}
                              >
                                {county.name}
                              </span>
                              <span className="text-[11px] font-semibold text-[#9a6b44]">
                                {county.count}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Popular Deities Overview Card */}
              <div className="rounded-3xl border border-[#e6d6bf] bg-gradient-to-br from-[#fffdf9] to-[#f8efe0] p-5 shadow-sm">
                <h3 className="font-serif-tc text-base font-bold text-[#2c1f1a]">
                  全台常見主祀神祇統計
                </h3>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {summary.topDeities.slice(0, 10).map((d) => (
                    <span
                      key={d.name}
                      className="inline-flex items-center gap-1 rounded-full border border-[#e6d3b7] bg-white/90 px-2.5 py-1 text-xs text-[#5d4637]"
                    >
                      <span className="font-medium text-[#2c1f1a]">{d.name}</span>
                      <span className="text-[11px] text-[#9b6f47]">{d.count}</span>
                    </span>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="mt-10 border-t border-[#e8d9c4] bg-[#f5ede0]/70 py-5 text-center text-xs text-[#7c6451]">
        <div className="mx-auto max-w-7xl px-4">
          資料來源：內政部全國宗教資訊系統公開資料（via kiang/religion）、中文維基百科歷史沿革、國土測繪中心行政區界（taiwan-atlas）
          {summary && <span className="ml-2">・資料建置日期：{summary.updatedAt}</span>}
        </div>
      </footer>
    </div>
  );
}
