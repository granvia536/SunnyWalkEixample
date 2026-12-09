import React from 'react';
import { Clock, RotateCcw } from 'lucide-react';
import type { DailySunWindow } from '../lib/streetModel';
import type { BarcelonaWeather } from '../lib/weather';
import { formatMinutesHHMM } from '../lib/solar';

interface DailySunTimelineProps {
  dailyWindow: DailySunWindow;
  weather: BarcelonaWeather | null;
  dateStr: string;
  minutesOfDay: number;
  isLiveNow: boolean;
  onChangeMinute: (minute: number) => void;
  onResetLive: () => void;
}

export const DailySunTimeline: React.FC<DailySunTimelineProps> = ({
  dailyWindow,
  weather,
  dateStr,
  minutesOfDay,
  isLiveNow,
  onChangeMinute,
  onResetLive,
}) => {
  const profile = dailyWindow.hourlyProfile;
  const minM = profile[0]?.minutes ?? 360;
  const maxM = profile[profile.length - 1]?.minutes ?? 1290;

  // Chart dimensions
  const w = 640;
  const h = 210;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const toX = (m: number) => padL + ((m - minM) / (maxM - minM)) * plotW;
  const toYAlt = (deg: number) =>
    padT + plotH - (Math.max(0, Math.min(80, deg)) / 80) * plotH;

  const altPath = profile
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(p.minutes).toFixed(1)} ${toYAlt(p.altitudeDeg).toFixed(1)}`)
    .join(' ');

  const critPath = profile
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(p.minutes).toFixed(1)} ${toYAlt(p.criticalAngleDeg).toFixed(1)}`)
    .join(' ');

  // Build street-sunlight area fill along bottom
  const sunBarW = plotW / Math.max(1, profile.length);

  const clampedMarkerM = Math.max(minM, Math.min(maxM, minutesOfDay));
  const markerX = toX(clampedMarkerM);

  const presets = [
    { label: '09:30', min: 570 },
    { label: '11:30', min: 690 },
    { label: '13:30', min: 810 },
    { label: '15:30', min: 930 },
    { label: '17:30', min: 1050 },
  ];

  return (
    <section
      aria-label="Daily Solar Window and Time Scrubber"
      className="rounded-2xl border border-slate-200 bg-white p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-bold text-slate-900">
            Daily Sun Clearance &amp; Walk Planner
          </h3>
          <p className="mt-0.5 text-xs text-slate-600">
            Date: <span className="font-mono">{dateStr}</span> · Peak sun at{' '}
            <span className="font-mono font-medium text-slate-900">
              {dailyWindow.peakSunTime}
            </span>{' '}
            ({dailyWindow.peakStreetSunPct}% street lit)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 font-mono tabular-nums text-xs font-semibold text-slate-900">
            <Clock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
            <span>{formatMinutesHHMM(minutesOfDay)} BCN</span>
          </div>
          {!isLiveNow && (
            <button
              type="button"
              onClick={onResetLive}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors min-h-[36px]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset Live
            </button>
          )}
        </div>
      </div>

      {/* Time Scrubber Slider */}
      <div className="mt-4">
        <label htmlFor="time-scrubber" className="sr-only">
          Select Barcelona time of day
        </label>
        <input
          id="time-scrubber"
          type="range"
          min={360}
          max={1290}
          step={5}
          value={Math.max(360, Math.min(1290, minutesOfDay))}
          onChange={(e) => onChangeMinute(Number(e.target.value))}
          className="w-full accent-amber-600 cursor-pointer h-2 rounded-lg bg-slate-200"
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => onChangeMinute(p.min)}
                className={`rounded-md px-2.5 py-1 font-mono tabular-nums text-xs font-medium transition-colors min-h-[32px] ${
                  Math.abs(minutesOfDay - p.min) <= 10
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-slate-500">
            Scrub slider to watch shadows shift across Consell de Cent
          </span>
        </div>
      </div>

      {/* SVG Altitude vs Roof Clearance & Street Sun Bars */}
      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-2">
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="w-full h-auto block cursor-crosshair"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * w;
            const frac = Math.max(0, Math.min(1, (relX - padL) / plotW));
            onChangeMinute(Math.round((minM + frac * (maxM - minM)) / 5) * 5);
          }}
          role="img"
          aria-label="Chart of solar altitude versus building clearance threshold across the day"
        >
          {/* Horizontal grid lines */}
          {[0, 20, 40, 60].map((deg) => (
            <g key={deg}>
              <line
                x1={padL}
                y1={toYAlt(deg)}
                x2={w - padR}
                y2={toYAlt(deg)}
                stroke="#E2E8F0"
                strokeWidth="1"
              />
              <text
                x={padL - 6}
                y={toYAlt(deg) + 3}
                textAnchor="end"
                fontSize="9.5"
                fontFamily="JetBrains Mono, monospace"
                fill="#64748B"
              >
                {deg}°
              </text>
            </g>
          ))}

          {/* Street Sunlit % histogram along bottom */}
          {profile.map((p, idx) => {
            const hr = Math.floor(p.minutes / 60);
            const cloud =
              weather?.hourly.find(
                (hw) => hw.timeIso.startsWith(dateStr) && hw.hour === hr
              )?.cloudCoverPct ?? weather?.cloudCoverPct ?? 15;
            const transmission = cloud <= 20 ? 1 : cloud <= 55 ? 0.65 : 0.25;
            const barH = (p.streetSunPct / 100) * 44;
            return (
              <rect
                key={idx}
                x={toX(p.minutes) - sunBarW / 2}
                y={padT + plotH - barH}
                width={Math.max(2, sunBarW - 1)}
                height={barH}
                fill={transmission >= 0.7 ? '#FBBF24' : transmission >= 0.45 ? '#FDBA74' : '#94A3B8'}
                opacity={0.55}
              />
            );
          })}

          {/* Critical Roof-Clearance Threshold Line */}
          <path
            d={critPath}
            fill="none"
            stroke="#475569"
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />

          {/* Solar Altitude Curve */}
          <path
            d={altPath}
            fill="none"
            stroke="#D97706"
            strokeWidth="2.4"
          />

          {/* Active Time Marker */}
          <line
            x1={markerX}
            y1={padT}
            x2={markerX}
            y2={padT + plotH}
            stroke="#0F172A"
            strokeWidth="1.5"
          />
          <circle cx={markerX} cy={padT} r={3.5} fill="#0F172A" />

          {/* Hour labels */}
          {[360, 540, 720, 900, 1080, 1260].map((m) => (
            <text
              key={m}
              x={toX(m)}
              y={h - 8}
              textAnchor="middle"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
              fill="#475569"
            >
              {formatMinutesHHMM(m)}
            </text>
          ))}
        </svg>
      </div>

      {/* Legend */}
      <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-amber-600" aria-hidden="true" />
          Solar Altitude (°)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-600" aria-hidden="true" />
          Building Roof Threshold (°)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-xs bg-amber-400/70" aria-hidden="true" />
          Street Sunlit % (cloud-adjusted)
        </span>
      </div>
    </section>
  );
};
