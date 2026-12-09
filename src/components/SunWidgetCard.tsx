import React from 'react';
import {
  ArrowUpRight,
  Cloud,
  CloudRain,
  Moon,
  Sun,
  SunMedium,
} from 'lucide-react';
import type {
  DailySunWindow,
  StreetSunlightSnapshot,
  SunExposureCategory,
} from '../lib/streetModel';
import { formatMinutesHHMM } from '../lib/solar';

interface SunWidgetCardProps {
  snapshot: StreetSunlightSnapshot;
  dailyWindow: DailySunWindow;
  minutesOfDay: number;
  isLiveNow: boolean;
  weatherLabel: string;
  temperatureC: number;
  cloudCoverPct: number;
  weatherCode: number;
  onOpenStreetView: () => void;
  compact?: boolean;
}

export interface CategoryTheme {
  label: string;
  sublabel: string;
  surfaceClass: string;
  textClass: string;
  mutedTextClass: string;
  borderClass: string;
  accentBgClass: string;
  accentTextClass: string;
  barColor: string;
  icon: React.ReactNode;
}

export function getExposureTheme(
  category: SunExposureCategory,
  weatherCode: number
): CategoryTheme {
  switch (category) {
    case 'direct':
      return {
        label: 'Direct Sun on Street',
        sublabel: 'Sun clears Eixample rooftops',
        surfaceClass: 'bg-amber-400',
        textClass: 'text-slate-950',
        mutedTextClass: 'text-slate-800',
        borderClass: 'border-amber-500',
        accentBgClass: 'bg-slate-950/10',
        accentTextClass: 'text-slate-950',
        barColor: '#D97706',
        icon: <Sun className="h-6 w-6 text-slate-950" aria-hidden="true" />,
      };
    case 'partial':
      return {
        label: 'Partial Sun',
        sublabel: 'Sunlit crossings & NW edge',
        surfaceClass: 'bg-orange-200',
        textClass: 'text-slate-950',
        mutedTextClass: 'text-slate-800',
        borderClass: 'border-orange-300',
        accentBgClass: 'bg-slate-950/8',
        accentTextClass: 'text-slate-950',
        barColor: '#EA580C',
        icon: <SunMedium className="h-6 w-6 text-orange-900" aria-hidden="true" />,
      };
    case 'overcast':
      return {
        label: weatherCode >= 51 ? 'Rain / Clouded Out' : 'Overcast Sky',
        sublabel: 'Direct sunlight blocked by clouds',
        surfaceClass: 'bg-slate-300',
        textClass: 'text-slate-950',
        mutedTextClass: 'text-slate-700',
        borderClass: 'border-slate-400',
        accentBgClass: 'bg-slate-950/8',
        accentTextClass: 'text-slate-900',
        barColor: '#64748B',
        icon:
          weatherCode >= 51 ? (
            <CloudRain className="h-6 w-6 text-slate-800" aria-hidden="true" />
          ) : (
            <Cloud className="h-6 w-6 text-slate-800" aria-hidden="true" />
          ),
      };
    case 'night':
      return {
        label: 'Sun Below Horizon',
        sublabel: 'Nighttime in Barcelona',
        surfaceClass: 'bg-slate-900',
        textClass: 'text-slate-50',
        mutedTextClass: 'text-slate-300',
        borderClass: 'border-slate-800',
        accentBgClass: 'bg-white/10',
        accentTextClass: 'text-slate-100',
        barColor: '#475569',
        icon: <Moon className="h-6 w-6 text-amber-300" aria-hidden="true" />,
      };
    case 'shade':
    default:
      return {
        label: 'Shaded by Buildings',
        sublabel: 'Sun too low to clear facades',
        surfaceClass: 'bg-[#536B7A]',
        textClass: 'text-slate-50',
        mutedTextClass: 'text-slate-200',
        borderClass: 'border-[#405765]',
        accentBgClass: 'bg-white/10',
        accentTextClass: 'text-white',
        barColor: '#536B7A',
        icon: <Cloud className="h-6 w-6 text-slate-200" aria-hidden="true" />,
      };
  }
}

export const SunWidgetCard: React.FC<SunWidgetCardProps> = ({
  snapshot,
  dailyWindow,
  minutesOfDay,
  isLiveNow,
  weatherLabel,
  temperatureC,
  cloudCoverPct,
  weatherCode,
  onOpenStreetView,
  compact = false,
}) => {
  const theme = getExposureTheme(snapshot.category, weatherCode);
  const clearsBuildings = snapshot.crossSection.clearanceMarginDeg >= 0 && snapshot.solar.altitudeDeg > 0.5;
  const windowText =
    dailyWindow.streetSunStart && dailyWindow.streetSunEnd
      ? `${dailyWindow.streetSunStart} – ${dailyWindow.streetSunEnd}`
      : 'Low winter angle (crossings only)';

  return (
    <button
      type="button"
      onClick={onOpenStreetView}
      className={`group relative w-full text-left rounded-3xl border ${theme.borderClass} ${theme.surfaceClass} ${theme.textClass} p-5 sm:p-6 transition-transform duration-150 active:scale-[0.99] hover:shadow-lg focus-visible:ring-2 focus-visible:ring-amber-600 cursor-pointer`}
      aria-label="Open full Consell de Cent street sunlight diagram from Vilamarí to Passeig de Gràcia"
    >
      {/* Top Row: Location & Weather */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className={`text-xs font-medium ${theme.mutedTextClass} flex items-center gap-1.5 flex-wrap`}>
            <span>Consell de Cent · Barcelona</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {isLiveNow ? 'Live' : formatMinutesHHMM(minutesOfDay)}
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-2.5">
            {theme.icon}
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
              {theme.label}
            </h2>
          </div>
          <p className={`mt-0.5 text-sm ${theme.mutedTextClass}`}>
            {theme.sublabel}
          </p>
        </div>

        {/* Big Exposure Percentage */}
        <div className="shrink-0 text-right">
          <div className="font-mono tabular-nums text-3xl sm:text-4xl font-bold leading-none">
            {snapshot.weatherAdjustedSunPct}%
          </div>
          <div className={`mt-1 text-xs ${theme.mutedTextClass}`}>
            walk sun
          </div>
        </div>
      </div>

      {/* Color-Coded 14-Block Mini Street Strip */}
      <div className="mt-5">
        <div className={`flex items-center justify-between text-[11px] font-mono ${theme.mutedTextClass} mb-1.5`}>
          <span>Vilamarí</span>
          <span>14 blocks · 1.96 km</span>
          <span>Pg. Gràcia</span>
        </div>
        <div
          className={`grid grid-cols-14 gap-1 rounded-xl p-1.5 ${theme.accentBgClass}`}
          aria-hidden="true"
        >
          {snapshot.blockStats.map((blk) => {
            const effectiveBlock =
              blk.overallSunPct *
              (cloudCoverPct <= 15 ? 1 : cloudCoverPct <= 45 ? 0.8 : cloudCoverPct <= 75 ? 0.45 : 0.15);
            let cellColor = 'bg-slate-800/45';
            if (snapshot.solar.altitudeDeg <= 0.5) {
              cellColor = 'bg-slate-950/60';
            } else if (effectiveBlock >= 52) {
              cellColor = 'bg-amber-300';
            } else if (effectiveBlock >= 24) {
              cellColor = 'bg-orange-400';
            } else if (blk.overallSunPct >= 20 && cloudCoverPct > 75) {
              cellColor = 'bg-slate-400';
            }
            return (
              <div
                key={blk.blockId}
                className={`h-3.5 rounded-sm ${cellColor}`}
                title={`${blk.fromCross}–${blk.toCross}: ${blk.overallSunPct}%`}
              />
            );
          })}
        </div>
      </div>

      {/* Key Metrics Strip */}
      {!compact && (
        <div className={`mt-4 grid grid-cols-3 gap-3 border-t ${snapshot.category === 'night' || snapshot.category === 'shade' ? 'border-white/15' : 'border-slate-950/10'} pt-4`}>
          <div>
            <div className={`text-[11px] ${theme.mutedTextClass}`}>Daily Sun Window</div>
            <div className="mt-0.5 font-mono tabular-nums text-xs sm:text-sm font-semibold">
              {windowText}
            </div>
          </div>
          <div>
            <div className={`text-[11px] ${theme.mutedTextClass}`}>Sun / Roof Angle</div>
            <div className="mt-0.5 font-mono tabular-nums text-xs sm:text-sm font-semibold">
              {snapshot.solar.altitudeDeg > 0
                ? `${snapshot.solar.altitudeDeg.toFixed(1)}° / ${snapshot.crossSection.criticalClearanceDeg.toFixed(1)}°`
                : `0.0° / ${snapshot.crossSection.criticalClearanceDeg.toFixed(1)}°`}
            </div>
            <div className={`text-[11px] ${theme.mutedTextClass}`}>
              {snapshot.solar.altitudeDeg <= 0
                ? 'Below horizon'
                : clearsBuildings
                ? 'Clears roofs'
                : 'Below roof line'}
            </div>
          </div>
          <div>
            <div className={`text-[11px] ${theme.mutedTextClass}`}>Local Weather</div>
            <div className="mt-0.5 font-mono tabular-nums text-xs sm:text-sm font-semibold">
              {Math.round(temperatureC)}°C · {Math.round(cloudCoverPct)}% cloud
            </div>
            <div className={`text-[11px] truncate ${theme.mutedTextClass}`}>
              {weatherLabel}
            </div>
          </div>
        </div>
      )}

      {/* Tap-to-open Prompt */}
      <div className={`mt-4 flex items-center justify-between border-t ${snapshot.category === 'night' || snapshot.category === 'shade' ? 'border-white/15' : 'border-slate-950/10'} pt-3 text-xs font-medium`}>
        <span>
          Best side: <strong className="font-semibold">{snapshot.bestSideToWalk}</strong>
        </span>
        <span className="inline-flex items-center gap-1 font-semibold group-hover:translate-x-0.5 transition-transform">
          Tap to open full street map
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
    </button>
  );
};
