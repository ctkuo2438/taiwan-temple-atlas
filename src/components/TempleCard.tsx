import React, { useState } from 'react';
import {
  MapPin,
  ExternalLink,
  Sparkles,
  BookOpen,
  Phone,
  ChevronDown,
  ChevronUp,
  Landmark,
} from 'lucide-react';
import type { Temple } from '../types';
import { formatDeity } from '../utils/deities';
import { buildGoogleMapsSearchUrl } from '../utils/mapColors';

const ACTION_LINK_CLASS =
  'flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#e8d3bd] bg-white px-3 py-2 text-xs font-semibold text-[#9c2b1e] transition-colors hover:border-[#b93829] hover:bg-[#fdf1ed] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b93829]/30';

interface TempleCardProps {
  temple: Temple;
  /** Marks the temple the visitor jumped to from search or a shared link */
  highlighted?: boolean;
}

export const TempleCard: React.FC<TempleCardProps> = ({ temple, highlighted = false }) => {
  const [expanded, setExpanded] = useState(false);

  const mapsSearchUrl = buildGoogleMapsSearchUrl(temple);
  // Only sourced history counts; registry-only (moi) records carry no description
  const isRichHistory = temple.historySource !== 'moi' && temple.history.trim() !== '';
  const historyBadgeLabel =
    temple.historySource === 'official'
      ? '宮廟官方沿革'
      : temple.historySource === 'crgis'
        ? '中研院文資沿革'
        : '維基歷史沿革';
  const isLongHistory = temple.history.length > 105;

  return (
    <article
      id={`temple-${temple.id}`}
      className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border bg-[#fffdf9] shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-lg ${
        highlighted
          ? 'border-[#b93829] ring-2 ring-[#b93829]/70 ring-offset-2 ring-offset-[#faf6ef]'
          : 'border-[#e6d7c1] hover:border-[#d4a674]'
      }`}
    >
      {/* Decorative top vermilion/gold accent bar */}
      <div
        className={`h-1.5 w-full ${
          isRichHistory
            ? 'bg-gradient-to-r from-[#b93829] via-[#d36738] to-[#c99846]'
            : 'bg-gradient-to-r from-[#d8b88c] to-[#e7d4b5]'
        }`}
      />

      <div className="flex flex-1 flex-col p-5">
        {/* Header: Temple Name */}
        <h3 className="font-serif-tc text-lg font-bold leading-snug text-[#2c1f1a] group-hover:text-[#9f2b1f] transition-colors">
          {temple.name}
        </h3>

        {/* Main Deity Pill */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#fdf1e2] px-2.5 py-1 text-xs font-semibold text-[#8c3d19] border border-[#f2d8b8]">
            <Sparkles className="h-3.5 w-3.5 text-[#c8862b]" />
            <span>主祀：{formatDeity(temple.deity)}</span>
          </div>
          {isRichHistory && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-[#f9ecea] px-2 py-1 text-[11px] font-medium text-[#a32e22] border border-[#f0d0cb]">
              <BookOpen className="h-3 w-3" />
              {historyBadgeLabel}
            </span>
          )}
        </div>

        {/* History Brief (registry-only temples get a compact card instead of filler text) */}
        <div className="mt-3.5 flex-1">
          {isRichHistory ? (
            <>
              <p
                className={`text-[13.5px] leading-relaxed text-[#4f3e34] ${
                  !expanded && isLongHistory ? 'line-clamp-4' : ''
                }`}
              >
                {temple.history}
              </p>
              <div className="mt-1.5 flex items-center gap-3">
                {isLongHistory && (
                  <button
                    type="button"
                    onClick={() => setExpanded((prev) => !prev)}
                    className="inline-flex items-center gap-0.5 text-xs font-medium text-[#b93829] hover:text-[#8c261b] cursor-pointer"
                  >
                    {expanded ? (
                      <>
                        收合簡介 <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        展開全文 <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                )}
                {temple.wikiUrl && (
                  <a
                    href={temple.wikiUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[#7c614c] underline decoration-[#d6bfa3] underline-offset-2 hover:text-[#b93829]"
                  >
                    維基百科原文
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </>
          ) : (
            <p className="text-xs text-[#8a7261]">尚無歷史沿革資料</p>
          )}
        </div>

        {/* Address & Phone */}
        <div className="mt-4 space-y-1.5 border-t border-[#f0e5d5] pt-3.5 text-xs text-[#634f42]">
          <div className="flex items-start gap-1.5">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#b93829]" />
            <span className="leading-snug">{temple.address}</span>
          </div>
          {temple.phone && (
            <div className="flex items-center gap-1.5 text-[#7d6757]">
              <Phone className="h-3.5 w-3.5 shrink-0 text-[#9c7e65]" />
              <span>{temple.phone}</span>
            </div>
          )}
          {/* Provenance of the deity field. The MOI site has no per-temple page to link to, so plain text */}
          {temple.registration !== undefined && (
            <div className="flex items-start gap-1.5 text-[#7d6757]">
              <Landmark className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9c7e65]" />
              <span className="leading-snug">
                主祀依內政部寺廟登記資料{temple.registration && `（${temple.registration}）`}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Footer Actions: secondary styling so the temple name stays the focal point */}
      <div className="border-t border-[#f0e5d5] px-4 py-3">
        <a
          href={mapsSearchUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`在 Google 地圖查看${temple.name}（另開新視窗）`}
          className={ACTION_LINK_CLASS}
        >
          <MapPin className="h-3.5 w-3.5" />
          <span>在 Google 地圖查看</span>
        </a>
      </div>
    </article>
  );
};
