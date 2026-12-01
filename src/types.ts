import type { Topology, GeometryCollection } from 'topojson-specification';

export interface TownSummary {
  id: string;
  name: string;
  eng: string;
  count: number;
  historyCount: number;
}

export interface CountySummary {
  id: string;
  name: string;
  eng: string;
  region: string;
  count: number;
  historyCount: number;
  townCount: number;
  towns: TownSummary[];
}

export interface SummaryData {
  totalTemples: number;
  totalWithHistory: number;
  totalCounties: number;
  totalTowns: number;
  updatedAt: string;
  topDeities: { name: string; count: number }[];
  counties: CountySummary[];
}

export interface Temple {
  id: string;
  name: string;
  deity: string;
  religion: string;
  county: string;
  town: string;
  address: string;
  lat: number | null;
  lng: number | null;
  phone: string;
  /** MOI registration status (正式登記 / 補辦登記); absent for records not from the MOI registry */
  registration?: string;
  history: string;
  historySource: 'official' | 'wikipedia' | 'crgis' | 'moi';
  wikiUrl?: string;
  googleMapsUrl?: string;
}

export interface CountyTemplesData {
  countyId: string;
  countyName: string;
  countyEng: string;
  totalTemples: number;
  historyCount: number;
  towns: Record<string, Temple[]>;
}

/** public/data/search-index.json: one row per temple, columns named by `fields`. */
export interface SearchIndexFile {
  fields: string[];
  rows: (string | number)[][];
}

export interface CountyProps {
  COUNTYID: string;
  COUNTYCODE: string;
  COUNTYNAME: string;
  COUNTYENG: string;
}

export interface TownProps {
  TOWNID: string;
  TOWNCODE: string;
  COUNTYNAME: string;
  TOWNNAME: string;
  TOWNENG: string;
  COUNTYID: string;
  COUNTYCODE: string;
  COUNTYENG: string;
}

export type TaiwanTopology = Topology<{
  counties: GeometryCollection<CountyProps>;
  towns: GeometryCollection<TownProps>;
  nation: GeometryCollection<{ ID: string; NAME: string }>;
}>;
