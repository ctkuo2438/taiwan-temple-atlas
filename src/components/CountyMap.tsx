import React, { useMemo, useRef } from 'react';
import { geoMercator, geoPath } from 'd3-geo';
import * as topojson from 'topojson-client';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { CountySummary, TaiwanTopology, TownProps, TownSummary } from '../types';
import { getRegionFill, HOVER_FILL, OUTLINE_STROKE } from '../utils/mapColors';
import { placeLabels, svgPixelsPerUnit, useElementSize } from '../utils/mapLayout';
import { DensityLegend } from './DensityLegend';

interface CountyMapProps {
  topology: TaiwanTopology;
  county: CountySummary;
  hoveredTown: string | null;
  onHoverTown: (townName: string | null) => void;
  onSelectTown: (townName: string) => void;
}

// Fixed viewBox width; the height follows the county's own aspect ratio (clamped), so wide and
// tall counties both fill the frame instead of floating inside a square.
const VIEW_W = 560;
const VIEW_PAD = 28;
const VIEW_MIN_H = 320;
const VIEW_MAX_H = 1000;

// On-screen label sizes in px, kept constant however large the SVG is drawn
const LABEL_PX = 10;
const LABEL_LARGE_PX = 11.5;
const LABEL_LARGE_MIN_BOX_PX = 70;
const LABEL_HOVER_PX = 13.5;

export const CountyMap: React.FC<CountyMapProps> = ({
  topology,
  county,
  hoveredTown,
  onHoverTown,
  onSelectTown,
}) => {
  const townMap = useMemo(() => {
    const m = new Map<string, TownSummary>();
    county.towns.forEach((t) => m.set(t.name, t));
    return m;
  }, [county]);

  const maxCount = useMemo(
    () => Math.max(...county.towns.map((t) => t.count), 1),
    [county],
  );

  const { townItems, hitOrderedItems, outlineD, viewH } = useMemo(() => {
    const allTowns = topojson.feature(
      topology,
      topology.objects.towns,
    ) as unknown as FeatureCollection<Geometry, TownProps>;

    const filtered = allTowns.features.filter(
      (f) => f.properties.COUNTYNAME === county.name,
    );

    const fc: FeatureCollection<Geometry, TownProps> = {
      type: 'FeatureCollection',
      features: filtered,
    };

    // Measure the shape's aspect at full width, then fit it into a viewBox of that aspect
    const probe = geoPath()
      .projection(geoMercator().fitWidth(VIEW_W - 2 * VIEW_PAD, fc))
      .bounds(fc);
    const naturalH = probe[1][1] - probe[0][1] + 2 * VIEW_PAD;
    const height = Math.round(Math.min(VIEW_MAX_H, Math.max(VIEW_MIN_H, naturalH)));

    const proj = geoMercator().fitExtent(
      [
        [VIEW_PAD, VIEW_PAD],
        [VIEW_W - VIEW_PAD, height - VIEW_PAD],
      ],
      fc,
    );
    const pg = geoPath().projection(proj);

    const items = filtered.map((feature: Feature<Geometry, TownProps>) => {
      const name = feature.properties.TOWNNAME;
      const id = feature.properties.TOWNID || name;
      const d = pg(feature) || '';
      const centroid = pg.centroid(feature);
      const bounds = pg.bounds(feature);
      const boxW = bounds[1][0] - bounds[0][0];
      const boxH = bounds[1][1] - bounds[0][1];
      return {
        id,
        name,
        d,
        cx: centroid[0],
        cy: centroid[1],
        boxW,
        boxH,
        area: boxW * boxH,
        hasCentroid: Number.isFinite(centroid[0]) && Number.isFinite(centroid[1]),
      };
    });

    // Smaller urban districts LAST in hit-layer so they're always easy to hover/click
    const hitOrdered = [...items].sort((a, b) => b.area - a.area);

    // County outer boundary: coastline arcs of this county, plus arcs shared with another county.
    // mesh() hands back untyped geometry objects, so read the county name defensively.
    const inCounty = (g: { properties?: unknown }) =>
      (g.properties as Partial<TownProps> | undefined)?.COUNTYNAME === county.name;
    const outline = topojson.mesh(topology, topology.objects.towns, (a, b) =>
      a === b ? inCounty(a) : inCounty(a) !== inCounty(b),
    );

    return {
      townItems: items,
      hitOrderedItems: hitOrdered,
      outlineD: pg(outline) || '',
      viewH: height,
    };
  }, [topology, county.name]);

  const svgRef = useRef<SVGSVGElement>(null);
  const svgSize = useElementSize(svgRef);
  const pxPerUnit = svgPixelsPerUnit(svgSize, VIEW_W, viewH);

  // Show a district label only if it fits inside the district and clears its neighbours
  const labels = useMemo(() => {
    const candidates = townItems
      .filter((t) => t.hasCentroid)
      .map((t) => {
        const px = t.boxW * pxPerUnit > LABEL_LARGE_MIN_BOX_PX ? LABEL_LARGE_PX : LABEL_PX;
        const fontSize = px / pxPerUnit;
        return {
          key: t.id,
          name: t.name,
          x: t.cx,
          y: t.cy,
          text: t.name,
          fontSize,
          priority: t.area,
          fits: t.name.length * fontSize <= t.boxW && fontSize <= t.boxH * 0.8,
        };
      })
      .filter((c) => c.fits);
    return placeLabels(candidates, 2 / pxPerUnit);
  }, [townItems, pxPerUnit]);

  const hoveredItem = useMemo(
    () => townItems.find((item) => item.name === hoveredTown) || null,
    [townItems, hoveredTown],
  );

  const hasHover = Boolean(hoveredTown);
  const hoverFontSize = LABEL_HOVER_PX / pxPerUnit;

  return (
    <div
      className="relative w-full select-none"
      onMouseLeave={() => onHoverTown(null)}
    >
      {/* Soft framed map stage */}
      <div className="overflow-hidden rounded-2xl border border-[#ece0cc] bg-gradient-to-b from-[#f8f3e8] via-[#fbf7ef] to-[#f5ede0] p-2 sm:p-3">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${VIEW_W} ${viewH}`}
          className="w-full h-auto max-h-[560px] lg:tall:max-h-[min(560px,calc(100vh-20rem))] mx-auto overflow-visible"
          role="img"
          aria-label={`${county.name}各鄉鎮市區廟宇互動地圖`}
        >
          <defs>
            <filter id="countyBaseShadow" x="-10%" y="-10%" width="125%" height="125%">
              <feDropShadow dx="0" dy="5" stdDeviation="6" floodColor="#5c3a21" floodOpacity="0.11" />
            </filter>
          </defs>

          {/* LAYER 1: Stationary base district polygons */}
          <g filter="url(#countyBaseShadow)" pointerEvents="none">
            {townItems.map(({ id, name, d }) => {
              const count = townMap.get(name)?.count ?? 0;
              const isHovered = hoveredTown === name;
              return (
                <path
                  key={`base-${id}`}
                  d={d}
                  fill={getRegionFill(count, maxCount, false)}
                  stroke="#fcf8f0"
                  strokeWidth={1.25}
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  opacity={hasHover && !isHovered ? 0.6 : 1}
                  className="map-base-path"
                />
              );
            })}
            <path
              d={outlineD}
              fill="none"
              stroke={OUTLINE_STROKE}
              strokeWidth={1.1}
              strokeLinejoin="round"
              strokeOpacity={0.85}
              vectorEffect="non-scaling-stroke"
            />
          </g>

          {/* LAYER 2: Base district labels above all base polygons */}
          <g pointerEvents="none">
            {labels.map(({ key, name, x, y, fontSize }) => {
              if (hoveredTown === name) return null;
              return (
                <text
                  key={`label-${key}`}
                  x={x}
                  y={y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={fontSize}
                  fontWeight={600}
                  fill="#4a2f1d"
                  opacity={hasHover ? 0.72 : 1}
                  style={{
                    paintOrder: 'stroke',
                    stroke: 'rgba(255,250,242,0.92)',
                    strokeWidth: fontSize * 0.26,
                    strokeLinejoin: 'round',
                  }}
                >
                  {name}
                </text>
              );
            })}
          </g>

          {/* LAYER 3: Visual elevated highlight clone (pointer-events: none -> ZERO flicker!) */}
          {hoveredItem && (
            <g key={`hi-${hoveredItem.id}`} className="map-highlight-lift">
              <path
                d={hoveredItem.d}
                fill={HOVER_FILL}
                stroke="#fffaf0"
                strokeWidth={2.5}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              {hoveredItem.hasCentroid && (
                <text
                  x={hoveredItem.cx}
                  y={hoveredItem.cy}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={hoverFontSize}
                  fontWeight={800}
                  fill="#ffffff"
                  style={{
                    paintOrder: 'stroke',
                    stroke: 'rgba(120,24,14,0.9)',
                    strokeWidth: hoverFontSize * 0.27,
                    strokeLinejoin: 'round',
                  }}
                >
                  {hoveredItem.name}
                </text>
              )}
            </g>
          )}

          {/* LAYER 4: Stationary invisible hit targets (smaller districts on top) */}
          <g>
            {/* Moving onto blank background clears hover cleanly */}
            <rect
              x="0"
              y="0"
              width={VIEW_W}
              height={viewH}
              fill="transparent"
              onMouseEnter={() => onHoverTown(null)}
            />
            {hitOrderedItems.map(({ id, name, d }) => {
              const count = townMap.get(name)?.count ?? 0;
              return (
                <path
                  key={`hit-${id}`}
                  d={d}
                  className="map-hit-target"
                  onMouseEnter={() => onHoverTown(name)}
                  // Keyboard focus reuses the hover highlight (the native focus ring is hidden in CSS)
                  onFocus={() => onHoverTown(name)}
                  onBlur={() => onHoverTown(null)}
                  onClick={() => onSelectTown(name)}
                  role="button"
                  tabIndex={0}
                  aria-label={`${county.name}${name}，共 ${count} 間廟宇`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectTown(name);
                    }
                  }}
                />
              );
            })}
          </g>
        </svg>
      </div>

      <DensityLegend
        label="各區廟宇數"
        maxCount={maxCount}
        hasZero={county.towns.some((t) => t.count === 0)}
      />
    </div>
  );
};
