import type { Temple } from '../types';

/**
 * Choropleth scale shared by the maps and their legends.
 * A region falls into the first step whose `below` ratio exceeds count / maxCount.
 */
const CHOROPLETH_STEPS: { below: number; color: string }[] = [
  { below: 0.15, color: '#ecd4a6' },
  { below: 0.35, color: '#e4bf86' },
  { below: 0.58, color: '#dba26a' },
  { below: 0.8, color: '#cf7f4f' },
  { below: Infinity, color: '#bd5b40' },
];

/** Regions with no recorded temples: neutral, so they never read as "few". */
export const ZERO_FILL = '#e4dfd6';

/** Deep lacquer vermilion for the lifted hover state, distinct from the darkest step. */
export const HOVER_FILL = '#a3261a';

/** Coastline / outer boundary stroke so pale regions still read against the paper. */
export const OUTLINE_STROKE = '#a8835f';

/**
 * Returns warm temple-paper / terracotta choropleth fill based on count ratio (0..1).
 */
export function getRegionFill(count: number, maxCount: number, isHovered: boolean): string {
  if (isHovered) {
    return HOVER_FILL;
  }
  if (count <= 0) {
    return ZERO_FILL;
  }
  return CHOROPLETH_STEPS[getStepIndex(count, maxCount)].color;
}

function getStepIndex(count: number, maxCount: number): number {
  const ratio = Math.min(1, count / Math.max(1, maxCount));
  return CHOROPLETH_STEPS.findIndex((step) => ratio < step.below);
}

export interface LegendStep {
  color: string;
  min: number;
  max: number;
}

/**
 * Integer count range covered by each colour step for a given maximum, derived from
 * the same classification as getRegionFill so the legend can never disagree with the map.
 * Steps that no integer count falls into (small maxima) are omitted.
 */
export function getLegendSteps(maxCount: number): LegendStep[] {
  const max = Math.max(1, maxCount);
  const steps: LegendStep[] = [];
  for (let count = 1; count <= max; count++) {
    const color = CHOROPLETH_STEPS[getStepIndex(count, max)].color;
    const last = steps[steps.length - 1];
    if (last && last.color === color) {
      last.max = count;
    } else {
      steps.push({ color, min: count, max: count });
    }
  }
  return steps;
}

export function getRegionStroke(isHovered: boolean): string {
  return isHovered ? '#fffaf0' : '#fcf8f0';
}

/**
 * Builds a Google Maps link: prefers an exact official Google Maps URL if provided,
 * otherwise opens Google Maps search for the temple name + address.
 */
export function buildGoogleMapsSearchUrl(temple: Temple): string {
  if (temple.googleMapsUrl) {
    return temple.googleMapsUrl;
  }
  const query = `${temple.name} ${temple.address}`.trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/**
 * Builds a Google Maps directions/pin link using exact WGS84 coordinates if available.
 */
export function buildGoogleMapsDirectionsUrl(temple: Temple): string | null {
  if (temple.lat === null || temple.lng === null) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${temple.lat},${temple.lng}`;
}
