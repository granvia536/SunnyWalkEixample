import { computeSolarPosition } from './solar';

export interface SidewalkFeature {
  type: 'Feature';
  id?: string | number;
  properties: Record<string, any>;
  geometry: { type: string; coordinates: any };
}

export interface BuildingFeature {
  type: 'Feature';
  id?: string | number;
  properties: Record<string, any>;
  geometry: { type: string; coordinates: any };
}

export interface SidewalkExposure {
  featureId: string;
  roadOsmId: string;
  side: 'left' | 'right' | 'unassigned';
  name: string;
  sunlitSamples: number;
  totalSamples: number;
  sunlitPct: number;
}

type Point = [number, number];
type Ring = Point[];
type PolygonCoordinates = Ring[];

const ORIGIN_LAT = 41.39;
const ORIGIN_LON = 2.16;
const METRES_PER_DEG_LAT = 110540;
const METRES_PER_DEG_LON = 111320 * Math.cos(ORIGIN_LAT * Math.PI / 180);
const GRID_SIZE_M = 40;
const SAMPLE_SPACING_M = 5;
const RAY_STEP_M = 2.5;
const MAX_RAY_DISTANCE_M = 240;

function toLocalMetres(point: Point): Point {
  return [
    (point[0] - ORIGIN_LON) * METRES_PER_DEG_LON,
    (point[1] - ORIGIN_LAT) * METRES_PER_DEG_LAT,
  ];
}

function lineParts(geometry: SidewalkFeature['geometry']): Point[][] {
  if (geometry.type === 'LineString') return [geometry.coordinates as Point[]];
  if (geometry.type === 'MultiLineString') return geometry.coordinates as Point[][];
  return [];
}

function polygonParts(geometry: BuildingFeature['geometry']): PolygonCoordinates[] {
  if (geometry.type === 'Polygon') return [geometry.coordinates as PolygonCoordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates as PolygonCoordinates[];
  return [];
}

function pointInRing(point: Point, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > point[1]) !== (yj > point[1])
      && point[0] < ((xj - xi) * (point[1] - yi)) / ((yj - yi) || 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function pointInPolygon(point: Point, rings: PolygonCoordinates): boolean {
  if (!rings[0] || !pointInRing(point, rings[0])) return false;
  return !rings.slice(1).some((ring) => pointInRing(point, ring));
}

function gridKey(x: number, y: number): string {
  return `${Math.floor(x / GRID_SIZE_M)}:${Math.floor(y / GRID_SIZE_M)}`;
}

interface IndexedBuilding {
  id: number;
  height: number;
  polygons: PolygonCoordinates[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function buildBuildingIndex(buildings: BuildingFeature[]) {
  const indexed: IndexedBuilding[] = [];
  const grid = new Map<string, number[]>();

  for (const feature of buildings) {
    const height = Number(feature.properties.height_m);
    if (!Number.isFinite(height) || height <= 0) continue;

    const polygons = polygonParts(feature.geometry).map((polygon) =>
      polygon.map((ring) => ring.map(toLocalMetres))
    );
    const points = polygons.flat(2);
    if (!points.length) continue;
    const xs = points.map((point) => point[0]);
    const ys = points.map((point) => point[1]);
    const building: IndexedBuilding = {
      id: indexed.length,
      height,
      polygons,
      minX: Math.min(...xs),
      minY: Math.min(...ys),
      maxX: Math.max(...xs),
      maxY: Math.max(...ys),
    };
    indexed.push(building);

    const minCellX = Math.floor(building.minX / GRID_SIZE_M);
    const maxCellX = Math.floor(building.maxX / GRID_SIZE_M);
    const minCellY = Math.floor(building.minY / GRID_SIZE_M);
    const maxCellY = Math.floor(building.maxY / GRID_SIZE_M);
    for (let gx = minCellX; gx <= maxCellX; gx += 1) {
      for (let gy = minCellY; gy <= maxCellY; gy += 1) {
        const key = `${gx}:${gy}`;
        const bucket = grid.get(key) ?? [];
        bucket.push(building.id);
        grid.set(key, bucket);
      }
    }
  }
  return { indexed, grid };
}

function isBlocked(
  point: Point,
  rayHeightM: number,
  indexed: IndexedBuilding[],
  grid: Map<string, number[]>,
): boolean {
  const candidates = grid.get(gridKey(point[0], point[1]));
  if (!candidates) return false;
  for (const id of candidates) {
    const building = indexed[id];
    if (building.height <= rayHeightM
      || point[0] < building.minX || point[0] > building.maxX
      || point[1] < building.minY || point[1] > building.maxY) continue;
    if (building.polygons.some((polygon) => pointInPolygon(point, polygon))) {
      return true;
    }
  }
  return false;
}

function isSampleSunlit(
  point: Point,
  altitudeDeg: number,
  azimuthDeg: number,
  indexed: IndexedBuilding[],
  grid: Map<string, number[]>,
): boolean {
  if (altitudeDeg <= 0.5) return false;
  const azimuth = azimuthDeg * Math.PI / 180;
  const east = Math.sin(azimuth);
  const north = Math.cos(azimuth);
  const tangent = Math.tan(altitudeDeg * Math.PI / 180);

  for (let distance = RAY_STEP_M; distance <= MAX_RAY_DISTANCE_M; distance += RAY_STEP_M) {
    const rayPoint: Point = [
      point[0] + east * distance,
      point[1] + north * distance,
    ];
    const rayHeight = distance * tangent;
    // Above the tallest exported mesh height, farther buildings cannot block this ray.
    if (rayHeight > 85) return true;
    if (isBlocked(rayPoint, rayHeight, indexed, grid)) return false;
  }
  return true;
}

function sampleLine(line: Point[]): Point[] {
  if (line.length < 2) return [];
  const projected = line.map(toLocalMetres);
  const samples: Point[] = [];
  for (let i = 1; i < projected.length; i += 1) {
    const start = projected[i - 1];
    const end = projected[i];
    const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
    if (length < 0.1) continue;
    const count = Math.max(1, Math.ceil(length / SAMPLE_SPACING_M));
    for (let step = 0; step < count; step += 1) {
      const fraction = step / count;
      samples.push([
        start[0] + (end[0] - start[0]) * fraction,
        start[1] + (end[1] - start[1]) * fraction,
      ]);
    }
  }
  return samples;
}

/**
 * Estimates direct-beam visibility at 5m-spaced points along explicitly mapped OSM sidewalk lines.
 * This is a point-sample percentage, not a pavement-area percentage.
 */
export function calculateSidewalkExposure(
  sidewalks: SidewalkFeature[],
  buildings: BuildingFeature[],
  dateStr: string,
  minutesOfDay: number,
): SidewalkExposure[] {
  const solar = computeSolarPosition(dateStr, minutesOfDay);
  const { indexed, grid } = buildBuildingIndex(buildings);

  return sidewalks.map((sidewalk) => {
    const samples = lineParts(sidewalk.geometry).flatMap(sampleLine);
    let sunlitSamples = 0;
    for (const sample of samples) {
      if (isSampleSunlit(sample, solar.altitudeDeg, solar.azimuthDeg, indexed, grid)) {
        sunlitSamples += 1;
      }
    }
    const totalSamples = samples.length;
    return {
      featureId: String(sidewalk.id ?? sidewalk.properties.osm_id ?? ''),
      roadOsmId: String(sidewalk.properties.road_osm_id ?? ''),
      side: sidewalk.properties.side_relative_to_road_way === 'left'
        || sidewalk.properties.side_relative_to_road_way === 'right'
        ? sidewalk.properties.side_relative_to_road_way
        : 'unassigned',
      name: String(sidewalk.properties.name ?? 'Unnamed mapped sidewalk'),
      sunlitSamples,
      totalSamples,
      sunlitPct: totalSamples ? Math.round((sunlitSamples / totalSamples) * 100) : 0,
    };
  });
}


export interface SidewalkDailyExposure { featureId: string; roadOsmId: string; side: 'left' | 'right' | 'unassigned'; name: string; sampleCount: number; sunlitMinutes: number; daylightMinutes: number; sunlitPct: number; }
export interface BlockFeature { type: 'Feature'; id?: string | number; properties: Record<string, any>; geometry: { type: string; coordinates: any }; }

/** Average direct-sun minutes for each mapped sidewalk within a derived block. */
export function calculateBlockDailySidewalkExposure(sidewalks: SidewalkFeature[], buildings: BuildingFeature[], block: BlockFeature, dateStr: string, intervalMinutes = 15): SidewalkDailyExposure[] {
  const blockPolygons = polygonParts(block.geometry).map(polygon => polygon.map(ring => ring.map(toLocalMetres)));
  if (!blockPolygons.length) return [];
  const { indexed, grid } = buildBuildingIndex(buildings);
  const entries = sidewalks.map(sidewalk => {
    const samples = lineParts(sidewalk.geometry).flatMap(sampleLine).filter(point => blockPolygons.some(polygon => pointInPolygon(point, polygon)));
    return { sidewalk, samples, lit: new Array<number>(samples.length).fill(0) };
  }).filter(entry => entry.samples.length > 0);
  if (!entries.length) return [];
  let daylightIntervals = 0;
  for (let minute = 300 + intervalMinutes / 2; minute < 1320; minute += intervalMinutes) {
    const solar = computeSolarPosition(dateStr, minute);
    if (solar.altitudeDeg <= 0.5) continue;
    daylightIntervals++;
    for (const entry of entries) for (let i = 0; i < entry.samples.length; i++) {
      if (isSampleSunlit(entry.samples[i], solar.altitudeDeg, solar.azimuthDeg, indexed, grid)) entry.lit[i]++;
    }
  }
  const daylightMinutes = daylightIntervals * intervalMinutes;
  return entries.map(({ sidewalk, samples, lit }) => {
    const count = lit.reduce((sum, value) => sum + value, 0);
    const sunlitMinutes = samples.length ? Math.round(count / samples.length * intervalMinutes) : 0;
    return {
      featureId: String(sidewalk.id ?? sidewalk.properties.osm_id ?? ''),
      roadOsmId: String(sidewalk.properties.road_osm_id ?? ''),
      side: sidewalk.properties.side_relative_to_road_way === 'left' || sidewalk.properties.side_relative_to_road_way === 'right' ? sidewalk.properties.side_relative_to_road_way : 'unassigned',
      name: String(sidewalk.properties.name ?? 'Mapped sidewalk'), sampleCount: samples.length,
      sunlitMinutes, daylightMinutes, sunlitPct: daylightMinutes ? Math.round(sunlitMinutes / daylightMinutes * 100) : 0,
    };
  });
}
