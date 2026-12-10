import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { formatMinutesHHMM, getBarcelonaNow } from '../lib/solar';
import { calculateSidewalkExposure, calculateBlockDailySidewalkExposure, type SidewalkExposure, type SidewalkDailyExposure } from '../lib/districtSolar';

type Geometry = {
  type: string;
  coordinates: any;
};

type GeoFeature = {
  type: 'Feature';
  id?: string | number;
  properties: Record<string, any>;
  geometry: Geometry;
};

type FeatureCollection = {
  type: 'FeatureCollection';
  features: GeoFeature[];
};

type DistrictData = {
  boundary: GeoFeature;
  buildings: GeoFeature[];
  roads: GeoFeature[];
  sidewalks: GeoFeature[];
  blocks: GeoFeature[];
};

const NEIGHBOURHOODS = [
  { code: '08', name: "L'Antiga Esquerra de l'Eixample" },
  { code: '09', name: 'La Nova Esquerra de l’Eixample' },
  { code: '10', name: 'Sant Antoni' },
];

const EARTH_RADIUS = 6378137;

function mercator([longitude, latitude]: [number, number]): [number, number] {
  const lat = Math.max(-85, Math.min(85, latitude));
  const x = (longitude * Math.PI / 180) * EARTH_RADIUS;
  const y = Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI / 360))) * EARTH_RADIUS;
  return [x, y];
}

function inverseMercator(x: number, y: number): [number, number] {
  const longitude = (x / EARTH_RADIUS) * 180 / Math.PI;
  const latitude = (2 * Math.atan(Math.exp(y / EARTH_RADIUS)) - Math.PI / 2) * 180 / Math.PI;
  return [longitude, latitude];
}

async function fetchDistrictAsset(path: string): Promise<Response> {
  // First try the deployed site's own public folder.
  const localResponse = await fetch(path);
  if (localResponse.ok) return localResponse;

  // Some preview/deployment hosts publish the app but omit Vite's public/data files.
  // The same versioned source files are committed in this repository, so use GitHub
  // raw content as a fallback rather than leaving the district map blank.
  const relativePath = path.replace(/^\/+/, '');
  const fallbackUrl = `https://raw.githubusercontent.com/granvia536/SunnyWalkEixample/main/public/${relativePath}`;
  const fallbackResponse = await fetch(fallbackUrl);
  if (fallbackResponse.ok) return fallbackResponse;

  throw new Error(
    `Could not load ${path} (site HTTP ${localResponse.status}; data fallback HTTP ${fallbackResponse.status}).`
  );
}

async function loadGzipCollection(path: string): Promise<FeatureCollection> {
  const response = await fetchDistrictAsset(path);
  const compressed = await response.arrayBuffer();
  let text: string;
  try {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Gzip decompression is unavailable.');
    }
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
    text = await new Response(stream).text();
  } catch {
    // Some static hosts transparently decompress .gz assets before fetch receives them.
    text = new TextDecoder().decode(compressed);
  }
  return JSON.parse(text) as FeatureCollection;
}

function getRoadLabel(feature: GeoFeature): string {
  const name = feature.properties.name;
  return name || `Unnamed ${feature.properties.highway || 'street'} · ${feature.properties.osm_id}`;
}

function pointInRing(point: [number, number], ring: number[][]): boolean {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const crosses = (yi > y) !== (yj > y)
      && x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-12) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

function pointInGeometry(point: [number, number], geometry: Geometry): boolean {
  if (geometry.type === 'Polygon') {
    const rings = geometry.coordinates as number[][][];
    return Boolean(rings[0] && pointInRing(point, rings[0]))
      && !rings.slice(1).some((ring) => pointInRing(point, ring));
  }
  if (geometry.type === 'MultiPolygon') {
    return (geometry.coordinates as number[][][][]).some((polygon) =>
      Boolean(polygon[0] && pointInRing(point, polygon[0]))
      && !polygon.slice(1).some((ring) => pointInRing(point, ring))
    );
  }
  return false;
}

function lineCoordinates(geometry: Geometry): number[][][] {
  if (geometry.type === 'LineString') return [geometry.coordinates as number[][]];
  if (geometry.type === 'MultiLineString') return geometry.coordinates as number[][][];
  return [];
}

function polygonCoordinates(geometry: Geometry): number[][][][] {
  if (geometry.type === 'Polygon') return [geometry.coordinates as number[][][]];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates as number[][][][];
  return [];
}

function drawLine(
  context: CanvasRenderingContext2D,
  coordinates: number[][],
  project: (point: [number, number]) => [number, number],
) {
  if (coordinates.length < 2) return;
  context.beginPath();
  coordinates.forEach((coordinate, index) => {
    const [x, y] = project([coordinate[0], coordinate[1]]);
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
  context.stroke();
}

function drawPolygon(
  context: CanvasRenderingContext2D,
  rings: number[][][],
  project: (point: [number, number]) => [number, number],
) {
  if (!rings[0] || rings[0].length < 3) return;
  context.beginPath();
  for (const ring of rings) {
    ring.forEach((coordinate, index) => {
      const [x, y] = project([coordinate[0], coordinate[1]]);
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.closePath();
  }
  context.fill('evenodd');
  context.stroke();
}

function distanceToSegment(
  point: [number, number],
  start: [number, number],
  end: [number, number],
): number {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  if (dx === 0 && dy === 0) {
    return Math.hypot(point[0] - start[0], point[1] - start[1]);
  }
  const t = Math.max(0, Math.min(1,
    ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / (dx * dx + dy * dy)
  ));
  return Math.hypot(
    point[0] - (start[0] + t * dx),
    point[1] - (start[1] + t * dy),
  );
}

function DistrictCanvas({
  data,
  selectedBlockId,
  selectedRoadName,
  exposureById,
  selectedIsLiveTime,
  liveCloudCover,
  livePrecipitation,
  onSelectBlock,
  onSelectRoad,
}: {
  data: DistrictData;
  selectedBlockId: string | null;
  selectedRoadName: string;
  exposureById: Record<string, number>;
  selectedIsLiveTime: boolean;
  liveCloudCover: number | null;
  livePrecipitation: boolean;
  onSelectBlock: (id: string | null) => void;
  onSelectRoad: (name: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 900, height: 600 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ distance: number; angle: number; zoom: number; rotation: number; panX: number; panY: number; x: number; y: number } | null>(null);
  const moved = useRef(false);

  const bounds = useMemo(() => {
    const coordinates = data.boundary.geometry.coordinates as any[];
    const points: number[][] = [];
    const collect = (value: any) => {
      if (Array.isArray(value) && typeof value[0] === 'number') points.push(value);
      else if (Array.isArray(value)) value.forEach(collect);
    };
    collect(coordinates);
    const projected = points.map((point) => mercator([point[0], point[1]]));
    return {
      minX: Math.min(...projected.map((point) => point[0])),
      minY: Math.min(...projected.map((point) => point[1])),
      maxX: Math.max(...projected.map((point) => point[0])),
      maxY: Math.max(...projected.map((point) => point[1])),
    };
  }, [data.boundary]);

  const view = useMemo(() => {
    const padding = 28;
    const spanX = Math.max(1, bounds.maxX - bounds.minX);
    const spanY = Math.max(1, bounds.maxY - bounds.minY);
    const scale = Math.min((size.width - padding * 2) / spanX, (size.height - padding * 2) / spanY);
    const offsetX = (size.width - spanX * scale) / 2;
    const offsetY = (size.height - spanY * scale) / 2;
    const project = (point: [number, number]): [number, number] => {
      const [x, y] = mercator(point);
      const baseX = offsetX + (x - bounds.minX) * scale;
      const baseY = offsetY + (bounds.maxY - y) * scale;
      const scaledX = (baseX - size.width / 2) * zoom;
      const scaledY = (baseY - size.height / 2) * zoom;
      const angle = rotation * Math.PI / 180;
      return [
        size.width / 2 + scaledX * Math.cos(angle) - scaledY * Math.sin(angle) + pan.x,
        size.height / 2 + scaledX * Math.sin(angle) + scaledY * Math.cos(angle) + pan.y,
      ];
    };
    return { scale, offsetX, offsetY, project };
  }, [bounds, size, zoom, pan, rotation]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setSize({ width: Math.max(320, rect.width), height: Math.max(420, rect.height) });
    });
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(size.width * ratio);
    canvas.height = Math.round(size.height * ratio);
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, size.width, size.height);
    context.fillStyle = '#f8f6f1';
    context.fillRect(0, 0, size.width, size.height);

    // Derived block polygons first, so building footprints remain legible above them.
    context.fillStyle = '#eee9e0';
    context.strokeStyle = '#d7d0c5';
    context.lineWidth = 1;
    for (const block of data.blocks) {
      for (const polygon of polygonCoordinates(block.geometry)) {
        drawPolygon(context, polygon, view.project);
      }
    }

    // Neighbourhood boundary outline.
    context.fillStyle = 'rgba(0, 0, 0, 0)';
    context.strokeStyle = '#9b9488';
    context.lineWidth = 2;
    for (const polygon of polygonCoordinates(data.boundary.geometry)) {
      drawPolygon(context, polygon, view.project);
    }

    // Municipal 3D mesh footprints, shaded by their source height values.
    for (const building of data.buildings) {
      const height = Number(building.properties.height_m) || 0;
      const opacity = Math.max(0.25, Math.min(0.78, 0.25 + height / 100));
      context.fillStyle = `rgba(133, 111, 87, ${opacity})`;
      context.strokeStyle = 'rgba(91, 77, 62, 0.28)';
      context.lineWidth = 0.45;
      for (const polygon of polygonCoordinates(building.geometry)) {
        drawPolygon(context, polygon, view.project);
      }
    }

    // Street centre-lines.
    for (const road of data.roads) {
      context.strokeStyle = getRoadLabel(road) === selectedRoadName ? '#b45309' : '#66717a';
      context.lineWidth = getRoadLabel(road) === selectedRoadName ? 3.5 : 2.2;
      for (const line of lineCoordinates(road.geometry)) {
        drawLine(context, line, view.project);
      }
    }

    // Explicit OSM sidewalk ways are coloured after a selected-street sunlight calculation.
    for (const sidewalk of data.sidewalks) {
      const exposure = exposureById[String(sidewalk.id ?? sidewalk.properties.osm_id)];
      const weatherApplies = selectedIsLiveTime && liveCloudCover !== null;
      let colour = '#718096'; // Building Shade: blue-grey
      if (weatherApplies && (livePrecipitation || (liveCloudCover !== null && liveCloudCover >= 80))) {
        colour = '#DCE3E8'; // Overcast / Rain: Mist
      } else if (exposure !== undefined && exposure > 0) {
        colour = exposure >= 48 ? '#D4A017' : '#F4A261'; // Direct Sun / Partial Sun
        if (weatherApplies && liveCloudCover !== null && liveCloudCover >= 30 && colour === '#D4A017') colour = '#F4A261';
      }
      context.strokeStyle = exposure === undefined ? '#c17b52' : colour;
      context.lineWidth = exposure === undefined ? 1.6 : 3.6;
      for (const line of lineCoordinates(sidewalk.geometry)) {
        drawLine(context, line, view.project);
      }
    }

    const selectedBlock = data.blocks.find((block) => String(block.id) === selectedBlockId);
    if (selectedBlock) {
      context.fillStyle = 'rgba(217, 119, 6, 0.16)';
      context.strokeStyle = '#b45309';
      context.lineWidth = 2.4;
      for (const polygon of polygonCoordinates(selectedBlock.geometry)) {
        drawPolygon(context, polygon, view.project);
      }
    }
  }, [data, selectedBlockId, selectedRoadName, exposureById, size, view, selectedIsLiveTime, liveCloudCover, livePrecipitation]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const pts = [...pointers.current.values()];
    if (pts.length === 2) {
      gesture.current = {
        distance: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
        angle: Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) * 180 / Math.PI,
        zoom, rotation, panX: pan.x, panY: pan.y,
        x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2,
      };
    } else {
      gesture.current = { distance: 0, angle: 0, zoom, rotation, panX: pan.x, panY: pan.y, x: event.clientX, y: event.clientY };
    }
    moved.current = false;
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const pts = [...pointers.current.values()];
    const start = gesture.current;
    if (!start) return;
    if (pts.length >= 2 && start.distance > 0) {
      const distance = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const angle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) * 180 / Math.PI;
      if (Math.abs(distance - start.distance) > 3 || Math.abs(angle - start.angle) > 2) moved.current = true;
      setZoom(Math.max(1, Math.min(8, start.zoom * distance / start.distance)));
      let angleDelta = angle - start.angle;
      if (angleDelta > 180) angleDelta -= 360;
      if (angleDelta < -180) angleDelta += 360;
      setRotation(start.rotation + angleDelta);
    } else if (pts.length === 1) {
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (Math.hypot(dx, dy) > 5) moved.current = true;
      if (moved.current) setPan({ x: start.panX + dx, y: start.panY + dy });
    }
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size === 0) gesture.current = null;
    else {
      const remaining = [...pointers.current.values()][0];
      gesture.current = { distance: 0, angle: 0, zoom, rotation, panX: pan.x, panY: pan.y, x: remaining.x, y: remaining.y };
    }
  };

  const changeZoom = (factor: number) => setZoom(value => Math.max(1, Math.min(8, value * factor)));

  const handleClick = (event: MouseEvent<HTMLCanvasElement>) => {
    if (moved.current) { moved.current = false; return; }
    const rect = event.currentTarget.getBoundingClientRect();
    const screenX = event.clientX - rect.left;
    const screenY = event.clientY - rect.top;
    const rotatedX = screenX - size.width / 2 - pan.x;
    const rotatedY = screenY - size.height / 2 - pan.y;
    const angle = -rotation * Math.PI / 180;
    const unrotatedX = rotatedX * Math.cos(angle) - rotatedY * Math.sin(angle);
    const unrotatedY = rotatedX * Math.sin(angle) + rotatedY * Math.cos(angle);
    const baseX = unrotatedX / zoom + size.width / 2;
    const baseY = unrotatedY / zoom + size.height / 2;
    const mercatorX = bounds.minX + (baseX - view.offsetX) / view.scale;
    const mercatorY = bounds.maxY - (baseY - view.offsetY) / view.scale;
    const geographicPoint = inverseMercator(mercatorX, mercatorY);

    let nearestRoad: GeoFeature | null = null;
    let nearestDistance = 13;
    for (const road of data.roads) {
      for (const line of lineCoordinates(road.geometry)) {
        for (let index = 1; index < line.length; index += 1) {
          const start = view.project([line[index - 1][0], line[index - 1][1]]);
          const end = view.project([line[index][0], line[index][1]]);
          const distance = distanceToSegment([screenX, screenY], start, end);
          if (distance < nearestDistance) {
            nearestDistance = distance;
            nearestRoad = road;
          }
        }
      }
    }
    if (nearestRoad) {
      onSelectBlock(null);
      onSelectRoad(getRoadLabel(nearestRoad));
      return;
    }

    const block = data.blocks.find((feature) => pointInGeometry(geographicPoint, feature.geometry));
    if (block) {
      onSelectBlock(String(block.id));
      onSelectRoad('');
    } else {
      onSelectBlock(null);
      onSelectRoad('');
    }
  };

  return (
    <div
      className="relative h-[68svh] min-h-[480px] max-h-[820px] w-full overflow-hidden rounded-2xl border border-slate-200 bg-[#f8f6f1] shadow-sm"
      style={{ touchAction: 'none' }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={(event) => { event.preventDefault(); changeZoom(event.deltaY < 0 ? 1.18 : 0.85); }}
    >
      <canvas
        ref={canvasRef}
        onClick={handleClick}
        role="img"
        aria-label="Map. Pinch to zoom, twist two fingers to rotate, drag to move; tap a block or street to select it."
        className="block h-full w-full cursor-crosshair"
      />
      <div className="absolute right-3 top-3 flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white/95 shadow-md">
        <button type="button" aria-label="Zoom in" onClick={() => changeZoom(1.5)} className="h-12 w-12 text-2xl font-semibold text-slate-800 active:bg-slate-100">+</button>
        <div className="h-px bg-slate-200" />
        <button type="button" aria-label="Zoom out" onClick={() => changeZoom(1 / 1.5)} className="h-12 w-12 text-2xl text-slate-800 active:bg-slate-100">−</button>
        <div className="h-px bg-slate-200" />
        <button type="button" aria-label="Rotate map left" onClick={() => setRotation(value => value - 15)} className="h-11 w-12 text-lg text-slate-700">↶</button>
        <div className="h-px bg-slate-200" />
        <button type="button" aria-label="Rotate map right" onClick={() => setRotation(value => value + 15)} className="h-11 w-12 text-lg text-slate-700">↷</button>
        <div className="h-px bg-slate-200" />
        <button type="button" aria-label="Reset map view" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); setRotation(0); }} className="h-11 w-12 text-xs font-semibold text-slate-700">Reset</button>
      </div>
      <div className="absolute bottom-3 left-3 rounded-lg bg-white/95 px-3 py-2 text-xs font-semibold text-slate-700 shadow">
        {zoom.toFixed(1)}× · {Math.round(((rotation % 360) + 360) % 360)}° · pinch / twist to zoom & rotate
      </div>
    </div>
  );
}

export function DistrictExplorer() {
  const [neighbourhoodCode, setNeighbourhoodCode] = useState('08');
  const [data, setData] = useState<DistrictData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [selectedRoadName, setSelectedRoadName] = useState('');
  const initialBarcelonaTime = getBarcelonaNow();
  const [analysisDate, setAnalysisDate] = useState(initialBarcelonaTime.dateStr);
  const [analysisTime, setAnalysisTime] = useState(formatMinutesHHMM(initialBarcelonaTime.minutesOfDay));
  const [exposureResults, setExposureResults] = useState<SidewalkExposure[] | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [blockDailyResults, setBlockDailyResults] = useState<SidewalkDailyExposure[] | null>(null);
  const [blockDailyError, setBlockDailyError] = useState<string | null>(null);
  const [liveCloudCover, setLiveCloudCover] = useState<number | null>(null);
  const [livePrecipitation, setLivePrecipitation] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadCurrentWeather = async () => {
      try {
        const response = await fetch('https://api.open-meteo.com/v1/forecast?latitude=41.3879&longitude=2.1600&current=cloud_cover,precipitation,rain,showers,snowfall&timezone=Europe%2FMadrid');
        if (!response.ok) throw new Error('Barcelona live weather is unavailable.');
        const payload = await response.json();
        const cloud = Number(payload.current?.cloud_cover);
        const precipitation = Number(payload.current?.precipitation ?? 0)
          + Number(payload.current?.rain ?? 0)
          + Number(payload.current?.showers ?? 0)
          + Number(payload.current?.snowfall ?? 0);
        if (!cancelled) {
          setLiveCloudCover(Number.isFinite(cloud) ? cloud : null);
          setLivePrecipitation(precipitation > 0);
          setWeatherError(null);
        }
      } catch (weatherLoadError) {
        if (!cancelled) setWeatherError(weatherLoadError instanceof Error ? weatherLoadError.message : 'Barcelona live weather is unavailable.');
      }
    };
    void loadCurrentWeather();
    const refresh = window.setInterval(loadCurrentWeather, 10 * 60 * 1000);
    return () => { cancelled = true; window.clearInterval(refresh); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSelectedBlockId(null);
    setSelectedRoadName('');
    setExposureResults(null);
    setBlockDailyResults(null);
    setBlockDailyError(null);

    const load = async () => {
      try {
        const [boundaryResponse, buildings, roads, sidewalks, blocks] = await Promise.all([
          fetchDistrictAsset('/data/neighbourhoods.geojson').then(async (response) =>
            response.json() as Promise<FeatureCollection>
          ),
          loadGzipCollection(`/data/buildings/buildings_${neighbourhoodCode}.geojson.gz`),
          loadGzipCollection(`/data/osm/roads_${neighbourhoodCode}.geojson.gz`),
          loadGzipCollection(`/data/osm/sidewalks_${neighbourhoodCode}.geojson.gz`),
          loadGzipCollection(`/data/osm/blocks_derived_${neighbourhoodCode}.geojson.gz`),
        ]);
        const boundary = boundaryResponse.features.find(
          (feature) => String(feature.properties.neighbourhoodCode) === neighbourhoodCode
        );
        if (!boundary) throw new Error('The selected neighbourhood boundary is missing.');
        if (!cancelled) {
          setData({
            boundary,
            buildings: buildings.features,
            roads: roads.features,
            sidewalks: sidewalks.features,
            blocks: blocks.features,
          });
          setLoading(false);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : 'The GIS layers could not be loaded.');
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [neighbourhoodCode]);

  const streetOptions = useMemo(() => {
    if (!data) return [];
    const unique = new Map<string, string>();
    for (const road of data.roads) {
      const label = getRoadLabel(road);
      unique.set(label, label);
    }
    return [...unique.values()].sort((a, b) => a.localeCompare(b));
  }, [data]);

  const selectedRoads = useMemo(
    () => data?.roads.filter((road) => getRoadLabel(road) === selectedRoadName) ?? [],
    [data, selectedRoadName],
  );
  const selectedRoad = selectedRoads[0] ?? null;
  const selectedSidewalks = useMemo(() => {
    if (!selectedRoad) return [];
    const ids = new Set(selectedRoads.map((road) => String(road.properties.osm_id)));
    return data?.sidewalks.filter((sidewalk) =>
      ids.has(String(sidewalk.properties.road_osm_id))
    ) ?? [];
  }, [data, selectedRoad, selectedRoads]);
  const selectedBlock = data?.blocks.find((block) => String(block.id) === selectedBlockId) ?? null;
  useEffect(() => {
    if (!data) return;
    const [hours, minutes] = analysisTime.split(':').map(Number);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return;
    try {
      setAnalysisError(null);
      const results = calculateSidewalkExposure(data.sidewalks, data.buildings, analysisDate, hours * 60 + minutes);
      setExposureResults(results);
    } catch (calculationError) {
      setAnalysisError(calculationError instanceof Error ? calculationError.message : 'The sunlight map could not be calculated.');
      setExposureResults(null);
    }
  }, [data, analysisDate, analysisTime]);

  const nowInBarcelona = getBarcelonaNow();
  const selectedIsLiveTime = analysisDate === nowInBarcelona.dateStr
    && Math.abs((Number(analysisTime.slice(0, 2)) * 60 + Number(analysisTime.slice(3, 5))) - nowInBarcelona.minutesOfDay) <= 60;
  const exposureById = useMemo(() => {
    const values: Record<string, number> = {};
    for (const result of exposureResults ?? []) values[result.featureId] = result.sunlitPct;
    return values;
  }, [exposureResults]);

  const runBlockDailyAnalysis = () => {
    if (!data || !selectedBlock) return;
    try {
      setBlockDailyError(null);
      setBlockDailyResults(calculateBlockDailySidewalkExposure(data.sidewalks, data.buildings, selectedBlock, analysisDate, 15));
    } catch (error) {
      setBlockDailyError(error instanceof Error ? error.message : 'The daily block calculation failed.');
      setBlockDailyResults(null);
    }
  };

  const blockDailySummary = useMemo(() => {
    const results = blockDailyResults ?? [];
    const summarise = (side: SidewalkDailyExposure['side']) => {
      const matching = results.filter(item => item.side === side);
      const samples = matching.reduce((sum, item) => sum + item.sampleCount, 0);
      const minutes = samples ? Math.round(matching.reduce((sum, item) => sum + item.sunlitMinutes * item.sampleCount, 0) / samples) : null;
      return { ways: matching.length, samples, minutes, daylight: matching[0]?.daylightMinutes ?? 0 };
    };
    return { left: summarise('left'), right: summarise('right'), unassigned: summarise('unassigned') };
  }, [blockDailyResults]);

  const runSidewalkAnalysis = () => {
    if (!data || !selectedRoad || selectedSidewalks.length === 0) return;
    try {
      setAnalysisError(null);
      const [hours, minutes] = analysisTime.split(':').map(Number);
      const calculated = calculateSidewalkExposure(
        data.sidewalks,
        data.buildings,
        analysisDate,
        hours * 60 + minutes,
      );
      setExposureResults(calculated);
    } catch (calculationError) {
      setAnalysisError(calculationError instanceof Error ? calculationError.message : 'The sunlight calculation failed.');
      setExposureResults(null);
    }
  };

  const exposureSummary = useMemo(() => {
    const results = exposureResults ?? [];
    const summarise = (side: SidewalkExposure['side']) => {
      const matching = results.filter((item) => item.side === side);
      const total = matching.reduce((sum, item) => sum + item.totalSamples, 0);
      const sunlit = matching.reduce((sum, item) => sum + item.sunlitSamples, 0);
      return { ways: matching.length, total, sunlit, pct: total ? Math.round((sunlit / total) * 100) : null };
    };
    return {
      left: summarise('left'),
      right: summarise('right'),
      unassigned: summarise('unassigned'),
      total: summarise('left').total + summarise('right').total + summarise('unassigned').total,
    };
  }, [exposureResults]);

  const buildingHeights = data?.buildings
    .map((feature) => Number(feature.properties.height_m))
    .filter((height) => Number.isFinite(height))
    .sort((a, b) => a - b) ?? [];
  const medianHeight = buildingHeights.length
    ? buildingHeights[Math.floor(buildingHeights.length / 2)]
    : 0;
  const maximumHeight = buildingHeights.length ? buildingHeights[buildingHeights.length - 1] : 0;

  const currentNeighbourhood = NEIGHBOURHOODS.find((item) => item.code === neighbourhoodCode);

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Eixample sunlight map
          </h1>
          <p className="mt-1 text-sm text-slate-600">Explore blocks and streets. Pinch to zoom.</p>
        </div>
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
          Neighbourhood
          <select
            value={neighbourhoodCode}
            onChange={(event) => setNeighbourhoodCode(event.target.value)}
            className="min-w-64 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            {NEIGHBOURHOODS.map((item) => (
              <option key={item.code} value={item.code}>{item.name}</option>
            ))}
          </select>
        </label>
      </div>

      {loading && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
          Loading building, street, sidewalk and block geometry…
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
          {error}
        </div>
      )}

      {data && !loading && (
        <>
          <div className="grid grid-cols-3 gap-2">
            <VisualStat label="3D buildings" value={data.buildings.length.toLocaleString()} icon="▦" />
            <VisualStat label="Streets" value={data.roads.length.toLocaleString()} icon="↔" />
            <VisualStat label="Pavements" value={data.sidewalks.length.toLocaleString()} icon="━" />
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <DistrictCanvas
                data={data}
                selectedBlockId={selectedBlockId}
                selectedRoadName={selectedRoadName}
                exposureById={exposureById}
                selectedIsLiveTime={selectedIsLiveTime}
                liveCloudCover={liveCloudCover}
                livePrecipitation={livePrecipitation}
                onSelectBlock={(id) => { setSelectedBlockId(id); setBlockDailyResults(null); setBlockDailyError(null); }}
                onSelectRoad={setSelectedRoadName}
              />
              <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] font-medium text-slate-700 sm:grid-cols-4">
                <Legend colour="#D4A017" label="Direct Sun · 48%+" />
                <Legend colour="#F4A261" label="Partial Sun" />
                <Legend colour="#718096" label="Building Shade" />
                <Legend colour="#DCE3E8" label="Overcast / Rain" />
              </div>
              <p className="mt-1 text-[10px] text-slate-500">
                {selectedIsLiveTime && liveCloudCover !== null
                  ? `Barcelona live cloud cover: ${liveCloudCover}% · ${livePrecipitation ? 'precipitation detected' : 'no precipitation detected'}`
                  : 'Live weather overlay applies only when the selected date and time are close to now.'}
                {weatherError ? ` · ${weatherError}` : ''}
              </p>
              <p className="mt-2 text-xs text-slate-500">Tap a block or street. Use + / − or pinch to zoom, then drag to move around.</p>
            </div>

            <aside className="space-y-4 lg:col-span-4">
              <section className="rounded-xl border border-slate-200 bg-white p-4">
                <h2 className="text-sm font-semibold text-slate-900">Street selection</h2>
                <select
                  value={selectedRoadName}
                  onChange={(event) => {
                    setSelectedRoadName(event.target.value);
                    setSelectedBlockId(null);
                    setExposureResults(null);
                    setAnalysisError(null);
                  }}
                  className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Select a mapped street…</option>
                  {streetOptions.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
                {selectedRoad && (
                  <div className="mt-3 space-y-2 text-sm">
                    <div className="font-medium text-slate-900">{getRoadLabel(selectedRoad)}</div>
                    <Detail label="Road type" value={String(selectedRoad.properties.highway || 'Not tagged')} />
                    <Detail label="Sidewalk tag" value={String(selectedRoad.properties.sidewalk_tag || 'Not tagged')} />
                    <Detail label="Mapped width" value={String(selectedRoad.properties.width_tag || 'Not recorded')} />
                    <Detail label="Explicit sidewalk ways" value={String(selectedSidewalks.length)} />
                    <Detail label="Left of OSM way" value={String(selectedSidewalks.filter((item) => item.properties.side_relative_to_road_way === 'left').length)} />
                    <Detail label="Right of OSM way" value={String(selectedSidewalks.filter((item) => item.properties.side_relative_to_road_way === 'right').length)} />
                  </div>
                )}
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-4">
                <h2 className="text-sm font-semibold text-slate-900">Block selection</h2>
                {selectedBlock ? (
                  <div className="mt-2 space-y-2 text-sm">
                    <Detail label="Block reference" value={String(selectedBlock.properties.block_id)} />
                    <Detail label="Area" value={`${Number(selectedBlock.properties.area_m2).toLocaleString()} m²`} />
                    <Detail label="Boundary method" value="Street-centreline polygonisation" />
                    <button type="button" onClick={runBlockDailyAnalysis} className="mt-2 w-full rounded-lg bg-slate-900 px-3 py-2.5 text-sm font-medium text-white hover:bg-slate-800">Calculate this block’s daily sunlight</button>
                    {blockDailyError && <p className="text-xs text-red-700">{blockDailyError}</p>}
                    {blockDailyResults && (
                      <div className="mt-3 space-y-3">
                        <p className="text-xs leading-relaxed text-slate-600">{analysisDate} · 15-minute time steps · average direct-sun minutes per mapped sidewalk sample point.</p>
                        <div className="grid grid-cols-2 gap-2">
                          <ExposureDuration label="Left of OSM road" minutes={blockDailySummary.left.minutes} daylight={blockDailySummary.left.daylight} ways={blockDailySummary.left.ways} />
                          <ExposureDuration label="Right of OSM road" minutes={blockDailySummary.right.minutes} daylight={blockDailySummary.right.daylight} ways={blockDailySummary.right.ways} />
                        </div>
                        {blockDailySummary.unassigned.ways > 0 && <ExposureDuration label="Side unassigned" minutes={blockDailySummary.unassigned.minutes} daylight={blockDailySummary.unassigned.daylight} ways={blockDailySummary.unassigned.ways} />}
                        <div className="space-y-2">
                          {blockDailyResults.map(item => {
                            const road = data.roads.find(feature => String(feature.properties.osm_id) === item.roadOsmId);
                            return <div key={item.featureId} className="border-t border-slate-100 pt-2 text-xs"><div className="flex items-center justify-between gap-2"><span className="min-w-0 truncate font-medium text-slate-800">{road ? getRoadLabel(road) : 'Road not identified'} · {item.side}</span><strong className="shrink-0 tabular-nums text-slate-900">{item.sunlitPct}%</strong></div><div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-amber-500" style={{ width: item.sunlitPct + '%' }} /></div><div className="mt-1 text-[10px] text-slate-500">{item.sunlitMinutes} min · {item.sampleCount} points</div></div>;
                          })}
                        </div>
                        {blockDailyResults.length === 0 && <p className="text-xs text-amber-800">No mapped sidewalk sample points fall inside this derived block.</p>}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-slate-600">Tap a block polygon on the map to inspect it and calculate its daily pavement sunlight.</p>
                )}
                <div className="mt-3 text-xs text-slate-500">
                  {data.blocks.length} derived block polygons in {currentNeighbourhood?.name}.
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-4">
                <h2 className="text-sm font-semibold text-slate-900">Pavement direct sunlight</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Select a street, choose a Barcelona local date and time, then calculate direct-sun visibility on its explicitly mapped sidewalk lines.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <label className="text-xs text-slate-600">
                    Date
                    <input
                      type="date"
                      value={analysisDate}
                      onChange={(event) => {
                        setAnalysisDate(event.target.value);
                        setExposureResults(null);
                        setBlockDailyResults(null);
                      }}
                      className="mt-1 w-full rounded-md border border-slate-300 px-2 py-2 text-sm text-slate-900"
                    />
                  </label>
                  <label className="text-xs text-slate-600">
                    Local time
                    <input
                      type="time"
                      value={analysisTime}
                      onChange={(event) => {
                        setAnalysisTime(event.target.value);
                        setExposureResults(null);
                      }}
                      className="mt-1 w-full rounded-md border border-slate-300 px-2 py-2 text-sm text-slate-900"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={runSidewalkAnalysis}
                  disabled={!selectedRoad || selectedSidewalks.length === 0}
                  className="mt-3 w-full rounded-lg bg-slate-900 px-3 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Calculate selected street
                </button>
                {analysisError && <p className="mt-2 text-xs text-red-700">{analysisError}</p>}
                {!selectedRoad && (
                  <p className="mt-2 text-xs text-slate-500">Choose a street above to enable the calculation.</p>
                )}
                {selectedRoad && selectedSidewalks.length === 0 && (
                  <p className="mt-2 text-xs text-amber-800">No explicit sidewalk lines are mapped for this street. No result can be calculated.</p>
                )}
                {exposureResults && (
                  <div className="mt-4 space-y-3">
                    <div className="text-xs font-medium text-slate-700">
                      {selectedRoadName} · {analysisDate} · {analysisTime}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <ExposureStat label="Left of mapped road" value={exposureSummary.left.pct} ways={exposureSummary.left.ways} />
                      <ExposureStat label="Right of mapped road" value={exposureSummary.right.pct} ways={exposureSummary.right.ways} />
                    </div>
                    {exposureSummary.unassigned.ways > 0 && (
                      <ExposureStat label="Side not assigned" value={exposureSummary.unassigned.pct} ways={exposureSummary.unassigned.ways} />
                    )}
                    <div className="space-y-1">
                      {exposureResults.filter((item) => selectedSidewalks.some((sidewalk) => String(sidewalk.id ?? sidewalk.properties.osm_id) === item.featureId)).map((item) => (
                        <div key={item.featureId} className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
                          <span className="text-slate-600">{item.side === 'left' ? 'Left' : item.side === 'right' ? 'Right' : 'Unassigned'} · {item.name}</span>
                          <strong className="tabular-nums text-slate-900">{item.totalSamples ? `${item.sunlitPct}%` : 'No samples'}</strong>
                        </div>
                      ))}
                    </div>
                    <p className="text-xs leading-relaxed text-slate-500">
                      Percentages are the share of 5 m-spaced sample points with an unobstructed direct-sun ray, not the share of pavement area or the number of daylight hours.
                    </p>
                  </div>
                )}
              </section>
            </aside>
          </div>

          <details className="rounded-xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-600">
            <summary className="cursor-pointer font-semibold text-slate-800">About the data and accuracy</summary>
            <div className="mt-3"> building footprints are source 3D mesh components, not guaranteed one per cadastral building. Sunlight uses a simplified horizontal-ground ray test, 5 m-spaced sidewalk samples, source mesh heights and a 2.5 m ray step. It does not model terrain elevation, vegetation, balconies, overhangs or diffuse sky light. Point-in-time percentages describe sampled points, not pavement area. Daily durations are 15-minute midpoint estimates averaged across 5 m sidewalk samples within the selected derived block; they are not area-weighted. Street lines and explicit sidewalks are © OpenStreetMap contributors (ODbL 1.0). Block cells are derived from road-centreline polygonisation and are not surveyed municipal façade/block polygons. The municipal 1:1000 vector dataset could not be retrieved by the build server.</div>
          </details>
        </>
      )}
    </section>
  );
}



function VisualStat({ label, value, icon }: { label: string; value: string; icon: string }) {
  return <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm">
    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-xl text-amber-800">{icon}</span>
    <span className="min-w-0"><span className="block text-[10px] font-medium uppercase tracking-wide text-slate-500">{label}</span><strong className="block text-base font-semibold tabular-nums text-slate-900">{value}</strong></span>
  </div>;
}

function ExposureDuration({ label, minutes, daylight, ways }: { label: string; minutes: number | null; daylight: number; ways: number }) {
  const pct = minutes === null || !daylight ? 0 : Math.max(0, Math.min(100, Math.round(minutes / daylight * 100)));
  return <div className="rounded-xl border border-slate-200 bg-white p-3"><div className="text-xs font-medium text-slate-600">{label}</div><div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">{minutes === null ? '—' : minutes + ' min'}</div><div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-amber-500" style={{ width: pct + '%' }} /></div><div className="mt-1 text-[10px] text-slate-500">{pct}% of daylight · {ways} ways</div></div>;
}

function ExposureStat({ label, value, ways }: { label: string; value: number | null; ways: number }) {
  const pct = value === null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="text-xs font-medium text-slate-600">{label}</div>
      <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">{value === null ? '—' : `${value}%`}</div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: pct + '%' }} /></div>
      <div className="mt-1 text-[10px] text-slate-500">{ways} mapped pavement lines</div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">{value}</div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-xs text-slate-500">{label}</span>
      <span className="text-right text-xs font-medium text-slate-800">{value}</span>
    </div>
  );
}

function Legend({ colour, label }: { colour: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: colour }} />
      {label}
    </span>
  );
}
