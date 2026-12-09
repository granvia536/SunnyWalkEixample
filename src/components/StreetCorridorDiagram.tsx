import React, { useMemo, useState } from 'react';
import { Compass, Info, Maximize2, Minimize2, Sun, TreeDeciduous } from 'lucide-react';
import {
  CROSS_STREETS,
  STREET_BEARING_DEG,
  STREET_BLOCKS,
  STREET_WIDTH_M,
  TOTAL_LENGTH_M,
  type StreetSunlightSnapshot,
} from '../lib/streetModel';
import { computeWeatherTransmission } from '../lib/streetModel';

interface StreetCorridorDiagramProps {
  snapshot: StreetSunlightSnapshot;
  cloudCoverPct: number;
  weatherCode: number;
}

export const StreetCorridorDiagram: React.FC<StreetCorridorDiagramProps> = ({
  snapshot,
  cloudCoverPct,
  weatherCode,
}) => {
  const [selectedBlockIdx, setSelectedBlockIdx] = useState<number | null>(null);
  const [zoomMode, setZoomMode] = useState<'fit' | 'detailed'>('detailed');

  const transmission = computeWeatherTransmission(cloudCoverPct, weatherCode);
  const isNight = snapshot.solar.altitudeDeg <= 0.5;

  // Color palette for sunlit street floor based on live weather
  const sunFill = useMemo(() => {
    if (isNight) return '#1E293B';
    if (transmission >= 0.75) return '#FBBF24'; // Direct warm gold
    if (transmission >= 0.4) return '#FDBA74'; // Filtered apricot sun
    return '#CBD5E1'; // Overcast diffuse mist
  }, [isNight, transmission]);

  const sunStroke = useMemo(() => {
    if (isNight) return '#334155';
    if (transmission >= 0.75) return '#D97706';
    if (transmission >= 0.4) return '#EA580C';
    return '#94A3B8';
  }, [isNight, transmission]);

  // SVG coordinate system:
  // X spans 0..TOTAL_LENGTH_M (with padding left 48, right 52)
  // Scale: 1m = 0.85 SVG units -> 1960 * 0.85 = 1666 units + 100 padding = 1766 wide
  const pxPerMeter = 0.85;
  const padX = 52;
  const svgWidth = Math.round(TOTAL_LENGTH_M * pxPerMeter + padX * 2);
  const svgHeight = 360;

  // Vertical layout in SVG:
  // Top area: NW (Muntanya) blocks (y = 66..126)
  // Street floor (20m wide -> scaled up visually to 96px for crystal clear 3-lane drawing):
  //   y = 128..154: Muntanya (NW) sidewalk
  //   y = 154..200: Eix Verd Central Promenade
  //   y = 200..226: Mar (SE) sidewalk
  // Bottom area: SE (Mar) blocks (y = 228..288)
  const nwBlockTop = 66;
  const streetTop = 128;
  const nwSidewalkBottom = 154;
  const centerBottom = 200;
  const streetBottom = 226;
  const seBlockBottom = 288;

  const toX = (m: number) => padX + m * pxPerMeter;

  // Sun compass arrow relative to street axis (pointing left->right = 45.1° NE)
  // Downward in SVG = 135.1° SE (Mar), Upward = 315.1° NW (Muntanya)
  const relAzRad = ((snapshot.solar.azimuthDeg - STREET_BEARING_DEG) * Math.PI) / 180;
  // Vector FROM sun TOWARD street center (ray travel direction)
  const rayDx = -Math.cos(relAzRad);
  const rayDy = -Math.sin(relAzRad);

  const selectedBlock =
    selectedBlockIdx !== null ? STREET_BLOCKS[selectedBlockIdx] : null;
  const selectedStats =
    selectedBlockIdx !== null ? snapshot.blockStats[selectedBlockIdx] : null;

  return (
    <section
      aria-label="Full Street Sunlight Diagram from Vilamarí to Passeig de Gràcia"
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6"
    >
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Carrer del Consell de Cent · Full Corridor
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">
            C. de Vilamarí (SW) to Passeig de Gràcia (NE) · 1.96 km ·{' '}
            <span className="font-mono tabular-nums font-medium text-slate-800">
              {snapshot.overallGeometricSunPct}% geometric sun
            </span>
            {' · '}
            <span className="font-mono tabular-nums font-medium text-amber-700">
              {snapshot.weatherAdjustedSunPct}% weather-adjusted
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div
            className="inline-flex rounded-lg bg-slate-100 p-1"
            role="group"
            aria-label="Diagram zoom level"
          >
            <button
              type="button"
              onClick={() => setZoomMode('fit')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap min-h-[36px] ${
                zoomMode === 'fit'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              Fit All
            </button>
            <button
              type="button"
              onClick={() => setZoomMode('detailed')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap min-h-[36px] ${
                zoomMode === 'detailed'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              Scroll Detail
            </button>
          </div>
        </div>
      </div>

      {/* Explicit Color & Lane Legend (never hue-only) */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-y border-slate-100 py-2.5 text-xs text-slate-700">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-4 rounded-xs bg-amber-400 border border-amber-600" aria-hidden="true" />
            Direct Sun
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-4 rounded-xs bg-orange-300 border border-orange-500" aria-hidden="true" />
            Filtered / Cloud Sun
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-4 rounded-xs bg-slate-700 border border-slate-800" aria-hidden="true" />
            Building Shadow
          </span>
          <span className="inline-flex items-center gap-1.5">
            <TreeDeciduous className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            Superilla Green Hub
          </span>
        </div>

        <div className="flex items-center gap-2 font-mono tabular-nums text-slate-600">
          <Compass className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
          <span>
            Axis {STREET_BEARING_DEG}° NE · Sun Az {snapshot.solar.azimuthDeg.toFixed(0)}° · Alt{' '}
            {snapshot.solar.altitudeDeg.toFixed(1)}°
          </span>
        </div>
      </div>

      {/* Interactive Architectural Street SVG */}
      <div
        className={`mt-4 rounded-xl border border-slate-200 bg-slate-50 ${
          zoomMode === 'detailed' ? 'overflow-x-auto' : 'overflow-hidden'
        }`}
      >
        <div className={zoomMode === 'detailed' ? 'min-w-[1280px]' : 'w-full'}>
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full h-auto block select-none"
            role="img"
            aria-label="Graphical street map of Carrer del Consell de Cent showing sunlit and shaded sections from Vilamarí to Passeig de Gràcia"
          >
            {/* Street Base Floor (Shaded baseline) */}
            <rect
              x={padX - 18}
              y={streetTop}
              width={TOTAL_LENGTH_M * pxPerMeter + 48}
              height={streetBottom - streetTop}
              fill={isNight ? '#0F172A' : '#334155'}
            />

            {/* Cross-street Open Avenues (before ray-traced sunlit overlay) */}
            {CROSS_STREETS.map((cs) => {
              const cx = toX(cs.positionM);
              const w = cs.widthM * pxPerMeter;
              return (
                <g key={cs.id}>
                  <rect
                    x={cx - w / 2}
                    y={nwBlockTop - 6}
                    width={w}
                    height={seBlockBottom - nwBlockTop + 12}
                    fill={isNight ? '#1E293B' : '#475569'}
                  />
                  {/* Superilla diagonal plaza diamond */}
                  {cs.isSuperillaPlaza && (
                    <polygon
                      points={`${cx},${streetTop - 16} ${cx + w * 0.85},${
                        (streetTop + streetBottom) / 2
                      } ${cx},${streetBottom + 16} ${cx - w * 0.85},${
                        (streetTop + streetBottom) / 2
                      }`}
                      fill={isNight ? '#1E293B' : '#475569'}
                      stroke="#64748B"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                  )}
                </g>
              );
            })}

            {/* REAL-TIME SUNLIT POLYGONS DRAWN ONTO THE STREET */}
            {!isNight &&
              snapshot.samples.map((s, idx) => {
                const sliceW = 8.4 * pxPerMeter;
                const x = toX(s.u) - sliceW / 2;
                return (
                  <g key={idx}>
                    {/* Muntanya (NW) Sidewalk Sun */}
                    {s.nwSun && (
                      <rect
                        x={x}
                        y={streetTop}
                        width={sliceW}
                        height={nwSidewalkBottom - streetTop}
                        fill={sunFill}
                        opacity={0.95}
                      />
                    )}
                    {/* Central Green Promenade Sun */}
                    {s.centerSun && (
                      <rect
                        x={x}
                        y={nwSidewalkBottom}
                        width={sliceW}
                        height={centerBottom - nwSidewalkBottom}
                        fill={sunFill}
                        opacity={0.9}
                      />
                    )}
                    {/* Mar (SE) Sidewalk Sun */}
                    {s.seSun && (
                      <rect
                        x={x}
                        y={centerBottom}
                        width={sliceW}
                        height={streetBottom - centerBottom}
                        fill={sunFill}
                        opacity={0.95}
                      />
                    )}
                  </g>
                );
              })}

            {/* Cross-street sunlit avenue tongues (illuminated when cross-street rays pass) */}
            {!isNight &&
              CROSS_STREETS.map((cs) => {
                const cx = toX(cs.positionM);
                const w = cs.widthM * pxPerMeter;
                // Find sample nearest cross street
                const sample = snapshot.samples.reduce((best, cur) =>
                  Math.abs(cur.u - cs.positionM) < Math.abs(best.u - cs.positionM) ? cur : best
                );
                if (sample.sunFraction < 0.2) return null;
                return (
                  <g key={`sun-cs-${cs.id}`}>
                    <rect
                      x={cx - w / 2}
                      y={nwBlockTop}
                      width={w}
                      height={streetTop - nwBlockTop}
                      fill={sunFill}
                      opacity={0.45 * sample.sunFraction}
                    />
                    <rect
                      x={cx - w / 2}
                      y={streetBottom}
                      width={w}
                      height={seBlockBottom - streetBottom}
                      fill={sunFill}
                      opacity={0.45 * sample.sunFraction}
                    />
                  </g>
                );
              })}

            {/* Subtle Lane Dividers (NW Sidewalk / Eix Verd Promenade / SE Sidewalk) */}
            <line
              x1={padX - 16}
              y1={nwSidewalkBottom}
              x2={toX(TOTAL_LENGTH_M) + 28}
              y2={nwSidewalkBottom}
              stroke="#0F172A"
              strokeOpacity="0.22"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
            <line
              x1={padX - 16}
              y1={centerBottom}
              x2={toX(TOTAL_LENGTH_M) + 28}
              y2={centerBottom}
              stroke="#0F172A"
              strokeOpacity="0.22"
              strokeWidth="1"
              strokeDasharray="4 4"
            />

            {/* Eixample Chamfered Building Blocks (Muntanya NW & Mar SE) */}
            {STREET_BLOCKS.map((b, i) => {
              const x1 = toX(b.startM);
              const x2 = toX(b.endM);
              const ch = b.chamferM * pxPerMeter;
              const isSelected = selectedBlockIdx === i;
              const stat = snapshot.blockStats[i];

              // Chamfered block polygon on NW (Muntanya) side
              const nwPoints = `${x1},${nwBlockTop} ${x2},${nwBlockTop} ${x2},${
                streetTop - ch * 0.7
              } ${x2 - ch * 0.7},${streetTop} ${x1 + ch * 0.7},${streetTop} ${x1},${
                streetTop - ch * 0.7
              }`;

              // Chamfered block polygon on SE (Mar) side
              const sePoints = `${x1 + ch * 0.7},${streetBottom} ${
                x2 - ch * 0.7
              },${streetBottom} ${x2},${streetBottom + ch * 0.7} ${x2},${seBlockBottom} ${x1},${seBlockBottom} ${x1},${
                streetBottom + ch * 0.7
              }`;

              return (
                <g
                  key={b.id}
                  onClick={() =>
                    setSelectedBlockIdx(selectedBlockIdx === i ? null : i)
                  }
                  className="cursor-pointer"
                >
                  {/* NW Building Footprint */}
                  <polygon
                    points={nwPoints}
                    fill={isSelected ? '#E2E8F0' : '#F1F5F9'}
                    stroke={isSelected ? '#D97706' : '#94A3B8'}
                    strokeWidth={isSelected ? 2 : 1}
                  />
                  {/* SE Building Footprint */}
                  <polygon
                    points={sePoints}
                    fill={isSelected ? '#E2E8F0' : '#F1F5F9'}
                    stroke={isSelected ? '#D97706' : '#94A3B8'}
                    strokeWidth={isSelected ? 2 : 1}
                  />

                  {/* Low courtyard/garden gaps on SE side */}
                  {b.seGap && (
                    <rect
                      x={x1 + (x2 - x1) * b.seGap.startFrac}
                      y={streetBottom + 2}
                      width={(x2 - x1) * (b.seGap.endFrac - b.seGap.startFrac)}
                      height={18}
                      fill="#DCFCE7"
                      stroke="#16A34A"
                      strokeWidth="0.8"
                    />
                  )}

                  {/* Building height annotations */}
                  <text
                    x={(x1 + x2) / 2}
                    y={nwBlockTop + 33}
                    textAnchor="middle"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                    fill="#475569"
                  >
                    {b.nwBuildingHeightM.toFixed(0)}m
                  </text>
                  <text
                    x={(x1 + x2) / 2}
                    y={seBlockBottom - 23}
                    textAnchor="middle"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                    fill="#475569"
                  >
                    {b.seBuildingHeightM.toFixed(0)}m
                  </text>

                  {/* Block overall exposure badge on SE block roof */}
                  <text
                    x={(x1 + x2) / 2}
                    y={seBlockBottom - 8}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="600"
                    fontFamily="JetBrains Mono, monospace"
                    fill={stat.overallSunPct >= 50 ? '#B45309' : '#334155'}
                  >
                    {stat.overallSunPct}% sun
                  </text>

                  {/* Transparent hit target across entire block & street */}
                  <rect
                    x={x1}
                    y={nwBlockTop}
                    width={x2 - x1}
                    height={seBlockBottom - nwBlockTop}
                    fill="transparent"
                  />
                </g>
              );
            })}

            {/* Green Axis Trees along Eix Verd Promenade */}
            {CROSS_STREETS.slice(0, -1).map((cs, idx) => {
              const cx = toX(cs.positionM + 66);
              return (
                <g key={`trees-${idx}`} opacity="0.7" pointerEvents="none">
                  <circle cx={cx - 18} cy={177} r={4} fill="#15803D" />
                  <circle cx={cx + 18} cy={177} r={4} fill="#15803D" />
                  {cs.isSuperillaPlaza && (
                    <circle
                      cx={toX(cs.positionM)}
                      cy={177}
                      r={6}
                      fill="#166534"
                      stroke="#DCFCE7"
                      strokeWidth="1.2"
                    />
                  )}
                </g>
              );
            })}

            {/* Cross Street Labels (Alternating cleanly top & bottom so zero overlap) */}
            {CROSS_STREETS.map((cs, idx) => {
              const cx = toX(cs.positionM);
              const topLabel = idx % 2 === 0;
              return (
                <g key={`lbl-${cs.id}`}>
                  <line
                    x1={cx}
                    y1={topLabel ? 44 : seBlockBottom + 4}
                    x2={cx}
                    y2={topLabel ? nwBlockTop - 2 : seBlockBottom + 20}
                    stroke="#64748B"
                    strokeWidth="1"
                  />
                  <text
                    x={cx}
                    y={topLabel ? 36 : seBlockBottom + 34}
                    textAnchor="middle"
                    fontSize="11.5"
                    fontWeight={cs.isSuperillaPlaza || idx === 0 || idx === CROSS_STREETS.length - 1 ? '700' : '500'}
                    fontFamily="DM Sans, sans-serif"
                    fill={cs.isSuperillaPlaza ? '#047857' : '#0F172A'}
                  >
                    {cs.shortName}
                  </text>
                  {(cs.isSuperillaPlaza || idx === 0 || idx === CROSS_STREETS.length - 1) && (
                    <text
                      x={cx}
                      y={topLabel ? 22 : seBlockBottom + 48}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                      fill="#64748B"
                    >
                      {idx === 0
                        ? '0 m'
                        : idx === CROSS_STREETS.length - 1
                        ? '1,960 m'
                        : 'Plaza'}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Sidewalk Labels on Far Left */}
            <text
              x={padX - 24}
              y={streetTop + 16}
              textAnchor="end"
              fontSize="10"
              fontWeight="600"
              fill="#475569"
            >
              NW
            </text>
            <text
              x={padX - 24}
              y={180}
              textAnchor="end"
              fontSize="10"
              fontWeight="600"
              fill="#475569"
            >
              Eix
            </text>
            <text
              x={padX - 24}
              y={streetBottom - 8}
              textAnchor="end"
              fontSize="10"
              fontWeight="600"
              fill="#475569"
            >
              SE
            </text>

            {/* Incoming Sun Vector Arrow Indicator */}
            {!isNight && (
              <g transform={`translate(${svgWidth - 92}, 38)`}>
                <circle
                  cx={0}
                  cy={0}
                  r={22}
                  fill="#FFFBEB"
                  stroke={sunStroke}
                  strokeWidth="1.5"
                />
                <line
                  x1={-rayDx * 14}
                  y1={-rayDy * 14}
                  x2={rayDx * 14}
                  y2={rayDy * 14}
                  stroke="#B45309"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <circle cx={-rayDx * 14} cy={-rayDy * 14} r={3.5} fill="#F59E0B" />
                <text
                  x={0}
                  y={34}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                  fill="#475569"
                >
                  Sun ray
                </text>
              </g>
            )}
          </svg>
        </div>
      </div>

      {/* Lane Breakdown & Selected Block Inspector */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Three-Lane Exposure Breakdown */}
        <div className="lg:col-span-7 grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs text-slate-600">Muntanya (NW) Sidewalk</div>
            <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900">
              {snapshot.nwSidewalkAvgPct}%
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full bg-amber-500"
                style={{ width: `${snapshot.nwSidewalkAvgPct}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs text-slate-600">Center Eix Verd</div>
            <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900">
              {snapshot.promenadeAvgPct}%
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full bg-amber-500"
                style={{ width: `${snapshot.promenadeAvgPct}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs text-slate-600">Mar (SE) Sidewalk</div>
            <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900">
              {snapshot.seSidewalkAvgPct}%
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full bg-amber-500"
                style={{ width: `${snapshot.seSidewalkAvgPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Interactive Block Inspector */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex items-center justify-between gap-4">
          {selectedBlock && selectedStats ? (
            <div className="w-full">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-semibold text-slate-900">
                  {selectedBlock.fromCross} → {selectedBlock.toCross}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedBlockIdx(null)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900"
                >
                  Clear
                </button>
              </div>
              <div className="mt-1 text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                <span>NW: {selectedStats.nwSunPct}%</span>
                <span>·</span>
                <span>Center: {selectedStats.centerSunPct}%</span>
                <span>·</span>
                <span>SE: {selectedStats.seSunPct}%</span>
                <span>·</span>
                <span>Facades {selectedBlock.nwBuildingHeightM}m / {selectedBlock.seBuildingHeightM}m</span>
              </div>
              {selectedBlock.landmark && (
                <div className="mt-1 text-xs text-emerald-700 font-medium">
                  {selectedBlock.landmark}
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <Info className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              <span>
                Tap any block on the diagram to inspect building height, sidewalk sun percentage, and local landmarks.
                {snapshot.bestSideToWalk !== 'All Equal' && (
                  <>
                    {' '}
                    Recommended now: <strong className="text-slate-900">{snapshot.bestSideToWalk}</strong>.
                  </>
                )}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Sunlit Street Floor Geometry Note */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          Street canyon width: {STREET_WIDTH_M.toFixed(0)} m · Eixample chamfered xamfrans modeled at 15 m bevel
        </span>
        <span className="inline-flex items-center gap-1">
          <Sun className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
          Sunlit patches include open cross-street shafts &amp; courtyard setbacks
        </span>
      </div>
    </section>
  );
};
