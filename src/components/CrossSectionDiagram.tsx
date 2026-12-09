import React from 'react';
import { STREET_WIDTH_M, type StreetSunlightSnapshot } from '../lib/streetModel';

interface CrossSectionDiagramProps {
  snapshot: StreetSunlightSnapshot;
}

export const CrossSectionDiagram: React.FC<CrossSectionDiagramProps> = ({
  snapshot,
}) => {
  const { solar, crossSection } = snapshot;
  const isNight = solar.altitudeDeg <= 0.5;
  const clears = crossSection.clearanceMarginDeg >= 0 && !isNight;

  // SVG dimensions: 520 x 260
  // Ground y = 215
  // NW building: x = 40..150 (width 110), height ~21.5m (scale 1m = 5.4px -> 116px -> roof y = 99)
  // Street floor: x = 150..370 (width 220px = 20m -> 11px per meter!)
  // SE building: x = 370..480 (width 110), roof y = 99
  const groundY = 215;
  const scaleV = 5.4; // vertical px per meter
  const scaleH = 11.0; // horizontal px per meter (20m = 220px)
  const streetLeft = 150;
  const streetRight = streetLeft + STREET_WIDTH_M * scaleH; // 370
  const roofY = groundY - crossSection.effectiveBuildingHeightM * scaleV; // ~99

  // Compute lit segment on street floor [litX1, litX2]
  let litX1 = streetLeft;
  let litX2 = streetRight;
  if (isNight) {
    litX1 = streetLeft;
    litX2 = streetLeft;
  } else if (crossSection.sunFromSide === 'SE') {
    const litMeters = Math.max(0, STREET_WIDTH_M - crossSection.shadowDepthM);
    litX1 = streetLeft;
    litX2 = streetLeft + litMeters * scaleH;
  } else if (crossSection.sunFromSide === 'NW') {
    const shadowPx = crossSection.shadowDepthM * scaleH;
    litX1 = Math.min(streetRight, streetLeft + shadowPx);
    litX2 = streetRight;
  }

  // Sun ray vector line passing over blocking cornice
  const tanEffective =
    crossSection.sunFromSide === 'AXIS'
      ? 99
      : Math.tan((solar.altitudeDeg * Math.PI) / 180) /
        Math.max(
          0.08,
          Math.abs(Math.sin(((solar.azimuthDeg - 45.1) * Math.PI) / 180))
        );

  // Draw 3 parallel sun rays passing over the blocking cornice
  const rays: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  if (!isNight) {
    if (crossSection.sunFromSide === 'SE') {
      // Sun comes from right (SE), clears cornice at (streetRight, roofY)
      // Effective slope in cross-section: dy/dx = tanEffective * (scaleV / scaleH)
      const slopePx = tanEffective * (scaleV / scaleH);
      const hitX = streetRight - (groundY - roofY) / Math.max(slopePx, 0.05);
      const clampedHitX = Math.max(40, hitX);
      const hitY =
        hitX >= 40 ? groundY : roofY + (streetRight - 40) * slopePx;
      const srcX = Math.min(510, streetRight + 115);
      const srcY = roofY - (srcX - streetRight) * slopePx;
      rays.push({ x1: srcX, y1: srcY, x2: clampedHitX, y2: hitY });
      rays.push({
        x1: srcX - 28,
        y1: srcY - 22,
        x2: Math.max(streetLeft, clampedHitX - 28 - 22 / Math.max(slopePx, 0.05)),
        y2: groundY,
      });
    } else if (crossSection.sunFromSide === 'NW') {
      const slopePx = tanEffective * (scaleV / scaleH);
      const hitX = streetLeft + (groundY - roofY) / Math.max(slopePx, 0.05);
      const clampedHitX = Math.min(480, hitX);
      const hitY =
        hitX <= 480 ? groundY : roofY + (480 - streetLeft) * slopePx;
      const srcX = Math.max(10, streetLeft - 115);
      const srcY = roofY - (streetLeft - srcX) * slopePx;
      rays.push({ x1: srcX, y1: srcY, x2: clampedHitX, y2: hitY });
    } else {
      // Directly down street axis
      rays.push({ x1: 260, y1: 28, x2: 260, y2: groundY });
      rays.push({ x1: 205, y1: 28, x2: 205, y2: groundY });
      rays.push({ x1: 315, y1: 28, x2: 315, y2: groundY });
    }
  }

  return (
    <section
      aria-label="Street Canyon Cross Section and Roof Clearance"
      className="rounded-2xl border border-slate-200 bg-white p-5"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-display text-lg font-bold text-slate-900">
            Building Roof Clearance
          </h3>
          <p className="mt-0.5 text-xs text-slate-600">
            20 m Eixample canyon cross-section · 21.5 m typical facade height
          </p>
        </div>
        <div className="text-right">
          <span
            className={`text-xs font-semibold ${
              isNight
                ? 'text-slate-500'
                : clears
                ? 'text-amber-700'
                : 'text-slate-700'
            }`}
          >
            {isNight
              ? 'Nighttime'
              : clears
              ? `+${crossSection.clearanceMarginDeg.toFixed(1)}° clears center`
              : `${crossSection.clearanceMarginDeg.toFixed(1)}° below center line`}
          </span>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-2">
        <svg
          viewBox="0 0 520 250"
          className="w-full h-auto block"
          role="img"
          aria-label="Cross-section of Consell de Cent showing building heights and incoming sun angle"
        >
          {/* Sky Background */}
          <rect
            x={0}
            y={0}
            width={520}
            height={groundY}
            fill={isNight ? '#0F172A' : '#F8FAFC'}
          />

          {/* Shadow Zone on Street Floor */}
          <rect
            x={streetLeft}
            y={groundY - 5}
            width={streetRight - streetLeft}
            height={5}
            fill="#475569"
          />

          {/* Sunlit Zone on Street Floor */}
          {!isNight && litX2 > litX1 && (
            <rect
              x={litX1}
              y={groundY - 6}
              width={litX2 - litX1}
              height={6}
              fill="#F59E0B"
            />
          )}

          {/* Sun Rays */}
          {!isNight &&
            rays.map((r, i) => (
              <line
                key={i}
                x1={r.x1}
                y1={Math.max(8, r.y1)}
                x2={r.x2}
                y2={r.y2}
                stroke="#F59E0B"
                strokeWidth={i === 0 ? 2 : 1.25}
                strokeDasharray={i === 0 ? undefined : '4 4'}
                opacity={i === 0 ? 0.95 : 0.65}
              />
            ))}

          {/* NW Building (Muntanya Side) */}
          <rect
            x={40}
            y={roofY}
            width={streetLeft - 40}
            height={groundY - roofY}
            fill="#E2E8F0"
            stroke="#94A3B8"
            strokeWidth="1.2"
          />
          <text
            x={95}
            y={roofY + 28}
            textAnchor="middle"
            fontSize="11"
            fontWeight="600"
            fill="#334155"
          >
            Muntanya (NW)
          </text>
          <text
            x={95}
            y={roofY + 44}
            textAnchor="middle"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
            fill="#64748B"
          >
            21.5 m
          </text>

          {/* SE Building (Mar Side) */}
          <rect
            x={streetRight}
            y={roofY}
            width={480 - streetRight}
            height={groundY - roofY}
            fill="#E2E8F0"
            stroke="#94A3B8"
            strokeWidth="1.2"
          />
          <text
            x={425}
            y={roofY + 28}
            textAnchor="middle"
            fontSize="11"
            fontWeight="600"
            fill="#334155"
          >
            Mar (SE)
          </text>
          <text
            x={425}
            y={roofY + 44}
            textAnchor="middle"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
            fill="#64748B"
          >
            21.5 m
          </text>

          {/* Ground Baseline & Lane Markers */}
          <line
            x1={20}
            y1={groundY}
            x2={500}
            y2={groundY}
            stroke="#334155"
            strokeWidth="1.5"
          />

          {/* Promenade Trees in Cross-Section */}
          <circle cx={218} cy={groundY - 22} r={10} fill="#16A34A" opacity="0.25" />
          <line
            x1={218}
            y1={groundY}
            x2={218}
            y2={groundY - 16}
            stroke="#15803D"
            strokeWidth="1.5"
          />
          <circle cx={302} cy={groundY - 22} r={10} fill="#16A34A" opacity="0.25" />
          <line
            x1={302}
            y1={groundY}
            x2={302}
            y2={groundY - 16}
            stroke="#15803D"
            strokeWidth="1.5"
          />

          {/* Bottom Street Width Dimensions */}
          <text
            x={streetLeft + 30}
            y={233}
            textAnchor="middle"
            fontSize="9.5"
            fill="#475569"
          >
            NW Walk
          </text>
          <text
            x={260}
            y={233}
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="600"
            fill="#0F172A"
          >
            Eix Verd (20 m total)
          </text>
          <text
            x={streetRight - 30}
            y={233}
            textAnchor="middle"
            fontSize="9.5"
            fill="#475569"
          >
            SE Walk
          </text>
        </svg>
      </div>

      {/* Numeric Readouts */}
      <div className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-100 pt-3">
        <div>
          <div className="text-[11px] text-slate-500">Sun Altitude</div>
          <div className="mt-0.5 font-mono tabular-nums text-base font-semibold text-slate-900">
            {solar.altitudeDeg > 0 ? `${solar.altitudeDeg.toFixed(1)}°` : '0.0°'}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Needed for Center</div>
          <div className="mt-0.5 font-mono tabular-nums text-base font-semibold text-slate-900">
            {crossSection.criticalClearanceDeg.toFixed(1)}°
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Mid-Block Lit Width</div>
          <div className="mt-0.5 font-mono tabular-nums text-base font-semibold text-slate-900">
            {crossSection.sunlitWidthPct}%
          </div>
        </div>
      </div>
    </section>
  );
};
