import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { computeSolarPosition, formatMinutesHHMM, getBarcelonaNow } from '../lib/solar';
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

function featureCentre(feature: GeoFeature): [number, number] {
  const ring = polygonCoordinates(feature.geometry)[0]?.[0] ?? [];
  if (!ring.length) return [0, 0];
  return ring.reduce<[number, number]>((sum, point) => [
    sum[0] + point[0] / ring.length,
    sum[1] + point[1] / ring.length,
  ], [0, 0]);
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

function drawBuilding3D(
  context: CanvasRenderingContext2D,
  rings: number[][][],
  project: (point: [number, number]) => [number, number],
  projectHeight: (point: [number, number], height: number) => [number, number],
  heightMetres: number,
) {
  const footprint = rings[0];
  if (!footprint || footprint.length < 3) return;
  const height = Math.max(2, Math.min(120, Number.isFinite(heightMetres) ? heightMetres : 0));
  const roof = (point: number[]) => projectHeight([point[0], point[1]], height);
  const base = (point: number[]) => project([point[0], point[1]]);

  // Extruded outer walls. Each wall is a separate shaded face.
  for (let index = 0; index < footprint.length - 1; index += 1) {
    const a = footprint[index];
    const b = footprint[index + 1];
    const p0 = base(a);
    const p1 = base(b);
    const p2 = roof(b);
    const p3 = roof(a);
    context.beginPath();
    context.moveTo(p0[0], p0[1]);
    context.lineTo(p1[0], p1[1]);
    context.lineTo(p2[0], p2[1]);
    context.lineTo(p3[0], p3[1]);
    context.closePath();
    const edgeAngle = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
    const shade = 0.62 + 0.24 * Math.abs(Math.sin(edgeAngle));
    context.fillStyle = `rgba(18, 29, 43, ${shade})`;
    context.fill();
    context.strokeStyle = 'rgba(170,195,220,0.22)';
    context.lineWidth = 0.45;
    context.stroke();
  }

  // Elevated roof plate, including any inner rings.
  context.beginPath();
  for (const ring of rings) {
    ring.forEach((coordinate, index) => {
      const [x, y] = roof(coordinate);
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.closePath();
  }
  context.fillStyle = height > 35 ? '#26384B' : '#1D2B3B';
  context.fill('evenodd');
  context.strokeStyle = 'rgba(205,220,238,0.42)';
  context.lineWidth = 0.55;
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
  backgroundColour,
  gpsPosition,
  gpsReady,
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
  backgroundColour: string;
  gpsPosition: [number, number] | null;
  gpsReady: boolean;
  onSelectBlock: (id: string | null) => void;
  onSelectRoad: (name: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 900, height: 600 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(-20);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ distance: number; angle: number; zoom: number; rotation: number; panX: number; panY: number; x: number; y: number } | null>(null);
  const moved = useRef(false);
  const framedData = useRef<DistrictData | null>(null);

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
    const padding = 86;
    const spanX = Math.max(1, bounds.maxX - bounds.minX);
    const spanY = Math.max(1, bounds.maxY - bounds.minY);
    const angle = rotation * Math.PI / 180;
    const rotatedSpanX = Math.abs(Math.cos(angle)) * spanX + Math.abs(Math.sin(angle)) * spanY;
    const rotatedSpanY = Math.abs(Math.sin(angle)) * spanX + Math.abs(Math.cos(angle)) * spanY;
    const scale = Math.min((size.width - padding * 2) / rotatedSpanX, (size.height - padding * 2) / rotatedSpanY);
    const offsetX = (size.width - spanX * scale) / 2;
    const offsetY = (size.height - spanY * scale) / 2;
    const project = (point: [number, number]): [number, number] => {
      const [x, y] = mercator(point);
      const baseX = offsetX + (x - bounds.minX) * scale;
      const baseY = offsetY + (bounds.maxY - y) * scale;
      const scaledX = (baseX - size.width / 2) * zoom;
      const scaledY = (baseY - size.height / 2) * zoom;
      return [
        size.width / 2 + scaledX * Math.cos(angle) - scaledY * Math.sin(angle) + pan.x,
        size.height / 2 + scaledX * Math.sin(angle) + scaledY * Math.cos(angle) + pan.y,
      ];
    };
    const heightScale = scale * zoom * 0.58;
    const projectHeight = (point: [number, number], metres: number): [number, number] => {
      const [x, y] = project(point);
      return [x, y - Math.max(0, metres) * heightScale];
    };
    return { scale, offsetX, offsetY, project, projectHeight };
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
    if (!gpsReady || framedData.current === data || size.width <= 320 || size.height <= 420) return;

    const targetBlock = gpsPosition
      ? data.blocks.find((block) => pointInGeometry(gpsPosition, block.geometry))
        ?? data.blocks.reduce<GeoFeature | null>((nearest, block) => {
          if (!nearest) return block;
          const candidate = mercator(featureCentre(block));
          const current = mercator(featureCentre(nearest));
          const target = mercator(gpsPosition);
          return Math.hypot(candidate[0] - target[0], candidate[1] - target[1])
            < Math.hypot(current[0] - target[0], current[1] - target[1]) ? block : nearest;
        }, null)
      : null;
    const targetPoint = targetBlock ? featureCentre(targetBlock) : featureCentre(data.boundary);
    const [screenX, screenY] = view.project(targetPoint);
    const openingZoom = 6.5;
    setZoom(openingZoom);
    setPan({
      x: size.width * 0.5 - (screenX - size.width * 0.5) * openingZoom,
      y: size.height * 0.52 - (screenY - size.height * 0.5) * openingZoom,
    });
    if (targetBlock) onSelectBlock(String(targetBlock.id));
    framedData.current = data;
  }, [data, gpsPosition, gpsReady, size, view, onSelectBlock]);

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
    context.fillStyle = '#05070B';
    context.fillRect(0, 0, size.width, size.height);

    // Derived block polygons first, so building footprints remain legible above them.
    context.fillStyle = '#080D14';
    context.strokeStyle = 'rgba(255,255,255,0.13)';
    context.lineWidth = 1;
    for (const block of data.blocks) {
      for (const polygon of polygonCoordinates(block.geometry)) {
        drawPolygon(context, polygon, view.project);
      }
    }

    // Neighbourhood boundary outline.
    context.fillStyle = 'rgba(0, 0, 0, 0)';
    context.strokeStyle = 'rgba(255,255,255,0.55)';
    context.lineWidth = 2;
    for (const polygon of polygonCoordinates(data.boundary.geometry)) {
      drawPolygon(context, polygon, view.project);
    }

    // Sort buildings from the far side of the view to the near side before extrusion.
    const buildingsInDrawOrder = data.buildings.map((building) => {
      const firstPolygon = polygonCoordinates(building.geometry)[0];
      const ring = firstPolygon?.[0] ?? [];
      const centre = ring.length
        ? ring.reduce<[number, number]>((sum, point) => [sum[0] + point[0] / ring.length, sum[1] + point[1] / ring.length], [0, 0])
        : [0, 0] as [number, number];
      return { building, depth: view.project(centre)[1] };
    }).sort((a, b) => a.depth - b.depth);

    // Extrude the municipal building meshes using their recorded source heights.
    for (const item of buildingsInDrawOrder) {
      const height = Number(item.building.properties.height_m) || 0;
      for (const polygon of polygonCoordinates(item.building.geometry)) {
        drawBuilding3D(context, polygon, view.project, view.projectHeight, height);
      }
    }

    // Street centre-lines.
    for (const road of data.roads) {
      context.strokeStyle = getRoadLabel(road) === selectedRoadName ? '#D4A017' : 'rgba(255,255,255,0.62)';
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
  }, [data, selectedBlockId, selectedRoadName, exposureById, size, view, selectedIsLiveTime, liveCloudCover, livePrecipitation, backgroundColour]);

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
      className="absolute inset-0 w-full overflow-hidden"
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
      <div className="absolute right-3 top-3 flex flex-col overflow-hidden rounded-xl border border-white/15 bg-[#111923]/95 text-white shadow-xl shadow-black/40 backdrop-blur-md">
        <button type="button" aria-label="Zoom in" onClick={() => changeZoom(1.5)} className="h-12 w-12 text-2xl font-semibold text-white active:bg-white/10">+</button>
        <div className="h-px bg-slate-200" />
        <button type="button" aria-label="Zoom out" onClick={() => changeZoom(1 / 1.5)} className="h-12 w-12 text-2xl text-white active:bg-white/10">−</button>
        <div className="h-px bg-slate-200" />
        <button type="button" aria-label="Rotate map left" onClick={() => setRotation(value => value - 15)} className="h-11 w-12 text-lg text-slate-200 active:bg-white/10">↶</button>
        <div className="h-px bg-slate-200" />
        <button type="button" aria-label="Rotate map right" onClick={() => setRotation(value => value + 15)} className="h-11 w-12 text-lg text-slate-700">↷</button>
        <div className="h-px bg-slate-200" />
        <button type="button" aria-label="Reset map view" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); setRotation(-20); }} className="h-11 w-12 text-xs font-semibold text-slate-200 active:bg-white/10">Reset</button>
      </div>
    </div>
  );
}

export function DistrictExplorer({ onBack }: { onBack: () => void }) {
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
  const [gpsPosition, setGpsPosition] = useState<[number, number] | null>(null);
  const [gpsReady, setGpsReady] = useState(false);

  useEffect(() => {
    if (!navigator.geolocation) {
      setGpsReady(true);
      return;
    }
    let active = true;
    navigator.geolocation.getCurrentPosition(async (position) => {
      const point: [number, number] = [position.coords.longitude, position.coords.latitude];
      if (!active) return;
      setGpsPosition(point);
      try {
        const response = await fetchDistrictAsset('/data/neighbourhoods.geojson');
        const collection = await response.json() as FeatureCollection;
        const containing = collection.features.find((feature) => pointInGeometry(point, feature.geometry));
        const nearest = containing ?? collection.features.reduce<GeoFeature | null>((best, feature) => {
          if (!best) return feature;
          const target = mercator(point);
          const candidate = mercator(featureCentre(feature));
          const current = mercator(featureCentre(best));
          return Math.hypot(candidate[0] - target[0], candidate[1] - target[1])
            < Math.hypot(current[0] - target[0], current[1] - target[1]) ? feature : best;
        }, null);
        if (active && nearest) setNeighbourhoodCode(String(nearest.properties.neighbourhoodCode));
      } catch {
        // GPS still centres the nearest block in the currently selected neighbourhood.
      } finally {
        if (active) setGpsReady(true);
      }
    }, () => {
      if (active) setGpsReady(true);
    }, { enableHighAccuracy: true, maximumAge: 60000, timeout: 12000 });
    return () => { active = false; };
  }, []);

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

  const mapBackgroundColour = '#05070B';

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
    <section className="relative h-full min-h-0 w-full overflow-hidden" style={{ backgroundColor: mapBackgroundColour }}>
      {loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center" style={{ backgroundColor: mapBackgroundColour }}>
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-current border-t-transparent opacity-70" aria-label="Loading map" />
        </div>
      )}
      {data && !loading && (
        <DistrictCanvas
          data={data}
          selectedBlockId={selectedBlockId}
          selectedRoadName={selectedRoadName}
          exposureById={exposureById}
          selectedIsLiveTime={selectedIsLiveTime}
          liveCloudCover={liveCloudCover}
          livePrecipitation={livePrecipitation}
          backgroundColour={mapBackgroundColour}
          gpsPosition={gpsPosition}
          gpsReady={gpsReady}
          onSelectBlock={(id) => { setSelectedBlockId(id); setBlockDailyResults(null); setBlockDailyError(null); }}
          onSelectRoad={setSelectedRoadName}
        />
      )}
      <div className="absolute left-3 right-3 z-30 flex items-center gap-2 sm:left-4 sm:right-4" style={{ top: 'max(12px, env(safe-area-inset-top))' }}>
        <button type="button" onClick={onBack} aria-label="Return to widget page" title="Widget" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-[#111923]/90 text-2xl text-white shadow-xl shadow-black/40 backdrop-blur-md">‹</button>
        <select
          value={selectedRoadName}
          onChange={(event) => { setSelectedRoadName(event.target.value); setSelectedBlockId(null); setExposureResults(null); setAnalysisError(null); }}
          aria-label="Select street"
          className="h-11 min-w-0 flex-1 rounded-xl border border-white/15 bg-[#111923]/90 px-3 text-sm font-medium text-white shadow-xl shadow-black/40 backdrop-blur-md"
        >
          <option value="">Select street</option>
          {streetOptions.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <select
          value={neighbourhoodCode}
          onChange={(event) => setNeighbourhoodCode(event.target.value)}
          aria-label="Select neighbourhood"
          className="h-11 w-[7.5rem] shrink-0 rounded-xl border border-white/15 bg-[#111923]/90 px-2 text-xs font-medium text-white shadow-xl shadow-black/40 backdrop-blur-md sm:w-56 sm:px-3 sm:text-sm"
        >
          {NEIGHBOURHOODS.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
        </select>
      </div>
      {error && !loading && <div className="absolute inset-x-4 bottom-4 z-20 rounded-xl bg-white/90 p-3 text-center text-xs text-red-700 shadow-lg">Map unavailable</div>}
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