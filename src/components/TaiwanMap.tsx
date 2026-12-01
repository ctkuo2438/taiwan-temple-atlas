import React, { useMemo, useRef } from 'react';
import { geoMercator, geoPath } from 'd3-geo';
import * as topojson from 'topojson-client';
import type { Feature, FeatureCollection, Geometry, MultiPolygon } from 'geojson';
import type { GeometryObject, MultiPolygon as TopoMultiPolygon, Polygon as TopoPolygon } from 'topojson-specification';
import type { CountyProps, CountySummary, TaiwanTopology, TownProps } from '../types';
import { getRegionFill, HOVER_FILL, OUTLINE_STROKE } from '../utils/mapColors';
import { placeLabels, svgPixelsPerUnit, useElementSize } from '../utils/mapLayout';
import { DensityLegend } from './DensityLegend';

/**
 * A map region is a county (key = county name) or a detached island township
 * (key = "county/town", e.g. "台東縣/綠島鄉").
 */
export function parseRegionKey(key: string): { county: string; town: string | null } {
  const [county, town] = key.split('/');
  return { county, town: town ?? null };
}

interface TaiwanMapProps {
  topology: TaiwanTopology;
  counties: CountySummary[];
  hoveredRegion: string | null;
  onHoverRegion: (regionKey: string | null) => void;
  onSelectCounty: (county: CountySummary) => void;
  onSelectTown: (countyId: string, townName: string) => void;
}

// Every county, outlying islands included, is drawn at its true position in one projection.
// The viewBox width is fixed and its height follows the geographic extent.
const VIEW_W = 560;
const VIEW_PAD = 20;

// Island townships drawn, hovered and opened on their own on this overview instead of lighting
// up with the rest of their county. They remain part of that county everywhere else.
const DETACHED_TOWNSHIPS: { county: string; town: string }[] = [
  { county: '台東縣', town: '綠島鄉' },
  { county: '台東縣', town: '蘭嶼鄉' },
];

// Islands are tiny at true scale, so they get a permanent label beside them and an enlarged
// invisible hit halo
const ISLAND_LABELS: Record<string, { text: string; side: 'left' | 'below' }> = {
  連江縣: { text: '連江（馬祖）', side: 'left' },
  金門縣: { text: '金門', side: 'below' },
  澎湖縣: { text: '澎湖', side: 'left' },
  '台東縣/綠島鄉': { text: '綠島', side: 'below' },
  '台東縣/蘭嶼鄉': { text: '蘭嶼', side: 'below' },
};
/** Hit halo around islands, in screen px */
const ISLAND_HIT_PX = 26;

// On-screen label sizes in px, kept constant however large the SVG is drawn
const LABEL_PX = 11;
const LABEL_HOVER_PX = 13;

// Compact enclaves placed LAST in the hit-layer so they are effortless to hover/click
const ENCLAVE_PRIORITY = new Set(['台北市', '基隆市', '新竹市', '嘉義市']);

// Fine-tuned label offsets [dx, dy], tuned for a main island REFERENCE_MAIN_W units wide
const REFERENCE_MAIN_W = 382;
const LABEL_OFFSETS: Record<string, [number, number]> = {
  基隆市: [24, -10],
  台北市: [0, 0],
  新北市: [12, 18],
  新竹市: [-18, -4],
  新竹縣: [14, 4],
  嘉義市: [-16, 0],
  嘉義縣: [14, 8],
  彰化縣: [-6, 2],
  台南市: [-6, 6],
  高雄市: [-6, 8],
  屏東縣: [2, 10],
};

type AreaGeometry = TopoPolygon<TownProps> | TopoMultiPolygon<TownProps>;

export const TaiwanMap: React.FC<TaiwanMapProps> = ({
  topology,
  counties,
  hoveredRegion,
  onHoverRegion,
  onSelectCounty,
  onSelectTown,
}) => {
  const countyByName = useMemo(() => new Map(counties.map((c) => [c.name, c])), [counties]);

  const maxCount = useMemo(
    () => Math.max(...counties.map((c) => c.count), 1),
    [counties],
  );

  const { items, hitOrderedItems, coastlineD, viewH } = useMemo(() => {
    const countyFc = topojson.feature(
      topology,
      topology.objects.counties,
    ) as unknown as FeatureCollection<Geometry, CountyProps>;

    const probe = geoPath()
      .projection(geoMercator().fitWidth(VIEW_W - 2 * VIEW_PAD, countyFc))
      .bounds(countyFc);
    const height = Math.round(probe[1][1] - probe[0][1] + 2 * VIEW_PAD);
    const pathGen = geoPath().projection(
      geoMercator().fitExtent(
        [
          [VIEW_PAD, VIEW_PAD],
          [VIEW_W - VIEW_PAD, height - VIEW_PAD],
        ],
        countyFc,
      ),
    );

    // Split detached townships out of their county: the county keeps the merge of its other towns
    const townGeoms = topology.objects.towns.geometries as GeometryObject<TownProps>[];
    // The geometry union includes null objects whose properties are typed as {}
    const townProps = (g: GeometryObject<TownProps>) => g.properties as TownProps | undefined;
    const isDetached = (g: GeometryObject<TownProps>) =>
      DETACHED_TOWNSHIPS.some(
        (t) => t.county === townProps(g)?.COUNTYNAME && t.town === townProps(g)?.TOWNNAME,
      );
    const regions: { key: string; county: string; town: string | null; feature: Feature<Geometry> }[] = [];
    for (const f of countyFc.features) {
      const county = f.properties.COUNTYNAME;
      const hasDetached = DETACHED_TOWNSHIPS.some((t) => t.county === county);
      const geometry: Geometry = hasDetached
        ? (topojson.merge(
            topology,
            townGeoms.filter(
              (g) => townProps(g)?.COUNTYNAME === county && !isDetached(g),
            ) as AreaGeometry[],
          ) as MultiPolygon)
        : f.geometry;
      regions.push({ key: county, county, town: null, feature: { ...f, geometry } });
    }
    for (const g of townGeoms.filter(isDetached)) {
      const { COUNTYNAME: county, TOWNNAME: town } = townProps(g)!;
      regions.push({
        key: `${county}/${town}`,
        county,
        town,
        feature: topojson.feature(topology, g) as Feature<Geometry>,
      });
    }

    const mainIsland: FeatureCollection<Geometry> = {
      type: 'FeatureCollection',
      features: regions.filter((r) => !ISLAND_LABELS[r.key]).map((r) => r.feature),
    };
    const mainBounds = pathGen.bounds(mainIsland);
    const offsetScale = (mainBounds[1][0] - mainBounds[0][0]) / REFERENCE_MAIN_W;

    const list = regions.map(({ key, county, town, feature }) => {
      const centroid = pathGen.centroid(feature);
      const [dx, dy] = LABEL_OFFSETS[key] || [0, 0];
      return {
        key,
        county,
        town,
        d: pathGen(feature) || '',
        area: pathGen.area(feature),
        bounds: pathGen.bounds(feature),
        island: ISLAND_LABELS[key] ?? null,
        labelX: centroid[0] + dx * offsetScale,
        labelY: centroid[1] + dy * offsetScale,
        hasLabel: Number.isFinite(centroid[0]) && Number.isFinite(centroid[1]),
      };
    });

    // Small enclave cities last in the hit layer so they always win pointer events
    const hitOrdered = [...list].sort((a, b) => {
      const pa = ENCLAVE_PRIORITY.has(a.key) ? 1 : 0;
      const pb = ENCLAVE_PRIORITY.has(b.key) ? 1 : 0;
      return pa - pb;
    });

    // Arcs used by a single county are coastline (islands included)
    const coastline = topojson.mesh(topology, topology.objects.counties, (a, b) => a === b);

    return {
      items: list,
      hitOrderedItems: hitOrdered,
      coastlineD: pathGen(coastline) || '',
      viewH: height,
    };
  }, [topology]);

  // Temple count, display name and click target per region
  const regionInfo = useMemo(() => {
    const info = new Map<string, { name: string; count: number; select: () => void }>();
    for (const item of items) {
      const county = countyByName.get(item.county);
      if (!county) continue;
      if (item.town) {
        const town = county.towns.find((t) => t.name === item.town);
        info.set(item.key, {
          name: `${item.county}${item.town}`,
          count: town?.count ?? 0,
          select: () => onSelectTown(county.id, item.town!),
        });
      } else {
        info.set(item.key, { name: item.county, count: county.count, select: () => onSelectCounty(county) });
      }
    }
    return info;
  }, [items, countyByName, onSelectCounty, onSelectTown]);

  const svgRef = useRef<SVGSVGElement>(null);
  const svgSize = useElementSize(svgRef);
  const pxPerUnit = svgPixelsPerUnit(svgSize, VIEW_W, viewH);
  const labelFontSize = LABEL_PX / pxPerUnit;
  const hoverFontSize = LABEL_HOVER_PX / pxPerUnit;

  // Label position per region: islands get a label beside them, the rest sit on their
  // centroid and are thinned out where they would collide (small screens)
  const labels = useMemo(() => {
    const islandLabels = items
      .filter((item) => item.island)
      .map((item) => {
        const { text, side } = item.island!;
        const [[x0, y0], [, y1]] = item.bounds;
        return side === 'left'
          ? { key: item.key, text, x: x0 - labelFontSize * 0.5, y: (y0 + y1) / 2, anchor: 'end' as const }
          : { key: item.key, text, x: item.labelX, y: item.labelY + labelFontSize * 1.4, anchor: 'middle' as const };
      });
    const mainLabels = placeLabels(
      items
        .filter((item) => !item.island && item.hasLabel)
        .map((item) => ({
          key: item.key,
          x: item.labelX,
          y: item.labelY,
          text: item.county.replace(/[市縣]$/, ''),
          fontSize: labelFontSize,
          priority: item.area,
        })),
      1 / pxPerUnit,
    ).map((l) => ({ key: l.key, text: l.text, x: l.x, y: l.y, anchor: 'middle' as const }));
    return new Map([...islandLabels, ...mainLabels].map((l) => [l.key, l]));
  }, [items, labelFontSize, pxPerUnit]);

  const hoveredItem = useMemo(
    () => items.find((item) => item.key === hoveredRegion) || null,
    [items, hoveredRegion],
  );
  const hoveredLabel = hoveredItem ? labels.get(hoveredItem.key) : undefined;

  const hasHover = Boolean(hoveredRegion);

  const selectHandlers = (key: string) => {
    const info = regionInfo.get(key);
    return {
      onMouseEnter: () => onHoverRegion(key),
      // Keyboard focus reuses the hover highlight (the native focus ring is hidden in CSS)
      onFocus: () => onHoverRegion(key),
      onBlur: () => onHoverRegion(null),
      onClick: () => info?.select(),
      role: 'button' as const,
      tabIndex: 0,
      'aria-label': `${info?.name ?? key}，共 ${info?.count ?? 0} 間廟宇`,
      onKeyDown: (e: React.KeyboardEvent) => {
        if ((e.key === 'Enter' || e.key === ' ') && info) {
          e.preventDefault();
          info.select();
        }
      },
    };
  };

  return (
    <div
      className="relative w-full select-none"
      onMouseLeave={() => onHoverRegion(null)}
    >
      {/* Subtle sea-chart backdrop frame (100% unobstructed map) */}
      <div className="relative overflow-hidden rounded-2xl border border-[#ece0cc] bg-gradient-to-b from-[#f8f3e8] via-[#fbf7ef] to-[#f5ede0] p-2 sm:p-3">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${VIEW_W} ${viewH}`}
          className="w-full h-auto max-h-[720px] mx-auto overflow-visible"
          role="img"
          aria-label="全台灣各縣市廟宇互動地圖"
        >
          <defs>
            <filter id="islandBaseShadow" x="-10%" y="-10%" width="125%" height="125%">
              <feDropShadow dx="0" dy="5" stdDeviation="6" floodColor="#5c3a21" floodOpacity="0.11" />
            </filter>
          </defs>

          {/* Subtle compass watermark in the open sea south-west of the main island */}
          <g opacity="0.16" pointerEvents="none">
            <circle cx="110" cy={viewH - 96} r="26" fill="none" stroke="#8c5a3c" strokeWidth="1" strokeDasharray="3 3" />
            <line x1="110" y1={viewH - 128} x2="110" y2={viewH - 64} stroke="#8c5a3c" strokeWidth="1" />
            <line x1="78" y1={viewH - 96} x2="142" y2={viewH - 96} stroke="#8c5a3c" strokeWidth="1" />
            <text x="110" y={viewH - 134} textAnchor="middle" fontSize="10" fill="#7c4f31" fontWeight="700">
              北
            </text>
          </g>

          {/* LAYER 1: Base region polygons (NEVER move or unmount) */}
          <g filter="url(#islandBaseShadow)" pointerEvents="none">
            {items.map(({ key, d }) => {
              const isHovered = hoveredRegion === key;
              return (
                <path
                  key={`base-${key}`}
                  d={d}
                  fill={getRegionFill(regionInfo.get(key)?.count ?? 0, maxCount, false)}
                  stroke="#fcf8f0"
                  strokeWidth={1.2}
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  opacity={hasHover && !isHovered ? 0.6 : 1}
                  className="map-base-path"
                />
              );
            })}
            <path
              d={coastlineD}
              fill="none"
              stroke={OUTLINE_STROKE}
              strokeWidth={1.1}
              strokeLinejoin="round"
              strokeOpacity={0.85}
              vectorEffect="non-scaling-stroke"
            />
          </g>

          {/* LAYER 2: Base labels rendered above all base polygons */}
          <g pointerEvents="none">
            {[...labels.values()].map(({ key, text, x, y, anchor }) => {
              if (hoveredRegion === key) return null;
              return (
                <text
                  key={`label-${key}`}
                  x={x}
                  y={y}
                  textAnchor={anchor}
                  dominantBaseline="central"
                  fontSize={labelFontSize}
                  fontWeight={600}
                  fill="#4a2f1d"
                  opacity={hasHover ? 0.72 : 1}
                  style={{
                    paintOrder: 'stroke',
                    stroke: 'rgba(255,250,242,0.92)',
                    strokeWidth: labelFontSize * 0.25,
                    strokeLinejoin: 'round',
                  }}
                >
                  {text}
                </text>
              );
            })}
          </g>

          {/* LAYER 3: Visual elevated highlight clone (pointer-events: none -> ZERO flicker!) */}
          {hoveredItem && (
            <g key={`hi-${hoveredItem.key}`} className="map-highlight-lift">
              <path
                d={hoveredItem.d}
                fill={HOVER_FILL}
                stroke="#fffaf0"
                strokeWidth={hoveredItem.island ? 1.4 : 2.4}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              {(hoveredLabel || hoveredItem.hasLabel) && (
                <text
                  x={hoveredLabel?.x ?? hoveredItem.labelX}
                  y={hoveredLabel?.y ?? hoveredItem.labelY}
                  textAnchor={hoveredLabel?.anchor ?? 'middle'}
                  dominantBaseline="central"
                  fontSize={hoverFontSize}
                  fontWeight={800}
                  fill="#ffffff"
                  style={{
                    paintOrder: 'stroke',
                    stroke: 'rgba(120,24,14,0.9)',
                    strokeWidth: hoverFontSize * 0.28,
                    strokeLinejoin: 'round',
                  }}
                >
                  {hoveredLabel?.text ?? hoveredItem.county.replace(/[市縣]$/, '')}
                </text>
              )}
            </g>
          )}

          {/* LAYER 4: Stationary invisible hit targets (enclaves on top -> rock-solid clicks!) */}
          <g>
            {/* Moving onto open sea clears hover cleanly without flickering between adjacent counties */}
            <rect
              x="0"
              y="0"
              width={VIEW_W}
              height={viewH}
              fill="transparent"
              onMouseEnter={() => onHoverRegion(null)}
            />
            {hitOrderedItems.map(({ key, d, island }) => {
              if (!island) {
                return <path key={`hit-${key}`} d={d} className="map-hit-target" {...selectHandlers(key)} />;
              }
              // Islands: a wide transparent stroke turns every islet into an easy target,
              // and the label beside them is clickable too
              const label = labels.get(key);
              const labelW = (label?.text.length ?? 0) * labelFontSize;
              const labelX = label ? (label.anchor === 'end' ? label.x - labelW : label.x - labelW / 2) : 0;
              return (
                <g key={`hit-${key}`} className="map-hit-target" {...selectHandlers(key)}>
                  <path
                    d={d}
                    strokeWidth={ISLAND_HIT_PX}
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                  {label && (
                    <rect
                      x={labelX - 4 / pxPerUnit}
                      y={label.y - labelFontSize}
                      width={labelW + 8 / pxPerUnit}
                      height={labelFontSize * 2}
                    />
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <DensityLegend
        label="各縣市廟宇數"
        maxCount={maxCount}
        hasZero={[...regionInfo.values()].some((r) => r.count === 0)}
      />
    </div>
  );
};
