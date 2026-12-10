import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Cloud,
  Compass,
  RefreshCw,
  Sun,
} from 'lucide-react';
import {
  computeDailySunWindow,
  computeStreetSunlight,
} from './lib/streetModel';
import { formatMinutesHHMM, getBarcelonaNow } from './lib/solar';
import {
  fetchBarcelonaWeather,
  getWeatherForMinute,
  type BarcelonaWeather,
} from './lib/weather';
import { SunWidgetCard } from './components/SunWidgetCard';
import { StreetCorridorDiagram } from './components/StreetCorridorDiagram';
import { CrossSectionDiagram } from './components/CrossSectionDiagram';
import { DailySunTimeline } from './components/DailySunTimeline';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { DistrictExplorer } from './components/DistrictExplorer';

type ViewMode = 'widget' | 'street' | 'district';

export default function App() {
  const initialNow = useMemo(() => getBarcelonaNow(), []);

  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('view') === 'street') return 'street';
      if (params.get('view') === 'widget') return 'widget';
    }
    return 'district';
  });

  const [compactWidget, setCompactWidget] = useState(false);
  const [dateStr, setDateStr] = useState(initialNow.dateStr);
  const [minutesOfDay, setMinutesOfDay] = useState(initialNow.minutesOfDay);
  const [isLiveNow, setIsLiveNow] = useState(true);
  const [weather, setWeather] = useState<BarcelonaWeather | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);

  const loadWeather = async () => {
    setWeatherLoading(true);
    const data = await fetchBarcelonaWeather();
    setWeather(data);
    setWeatherLoading(false);
  };

  useEffect(() => {
    void loadWeather();
  }, []);

  // Keep live Barcelona clock ticking every 30s when in live mode
  useEffect(() => {
    if (!isLiveNow) return;
    const id = window.setInterval(() => {
      const now = getBarcelonaNow();
      setDateStr(now.dateStr);
      setMinutesOfDay(now.minutesOfDay);
    }, 30_000);
    return () => window.clearInterval(id);
  }, [isLiveNow]);

  const activeWeather = useMemo(
    () => getWeatherForMinute(weather, dateStr, minutesOfDay, isLiveNow),
    [weather, dateStr, minutesOfDay, isLiveNow]
  );

  const snapshot = useMemo(
    () =>
      computeStreetSunlight(
        dateStr,
        minutesOfDay,
        activeWeather.cloudCoverPct,
        activeWeather.weatherCode
      ),
    [dateStr, minutesOfDay, activeWeather.cloudCoverPct, activeWeather.weatherCode]
  );

  const dailyWindow = useMemo(() => computeDailySunWindow(dateStr), [dateStr]);

  const handleScrubMinute = (minute: number) => {
    setIsLiveNow(false);
    setMinutesOfDay(minute);
  };

  const handleDateChange = (newDate: string) => {
    if (!newDate) return;
    setIsLiveNow(false);
    setDateStr(newDate);
  };

  const handleResetLive = () => {
    const now = getBarcelonaNow();
    setDateStr(now.dateStr);
    setMinutesOfDay(now.minutesOfDay);
    setIsLiveNow(true);
  };

  const openStreetDiagram = (scrollTargetId?: string) => {
    setViewMode('street');
    if (scrollTargetId) {
      window.requestAnimationFrame(() => {
        document
          .getElementById(scrollTargetId)
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const openDistrictMap = () => {
    setViewMode('district');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className={viewMode === 'district' ? "h-[100dvh] overflow-hidden bg-slate-50 text-slate-900 flex flex-col" : "min-h-screen bg-slate-50 text-slate-900 flex flex-col"}>
      {viewMode !== 'district' && (
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 h-14">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setViewMode('widget');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            SolCent
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            <button
              type="button"
              onClick={() => setViewMode('widget')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
                viewMode === 'widget'
                  ? 'text-slate-900 underline decoration-amber-600 decoration-2 underline-offset-4'
                  : ''
              }`}
            >
              Widget
            </button>
            <button
              type="button"
              onClick={() => openStreetDiagram()}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
                viewMode === 'street'
                  ? 'text-slate-900 underline decoration-amber-600 decoration-2 underline-offset-4'
                  : ''
              }`}
            >
              Street Map
            </button>
            <button
              type="button"
              onClick={openDistrictMap}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
                viewMode === 'district'
                  ? 'text-slate-900 underline decoration-amber-600 decoration-2 underline-offset-4'
                  : ''
              }`}
            >
              District Map
            </button>
            <button
              type="button"
              onClick={() => openStreetDiagram('daily-window-section')}
              className="py-1 whitespace-nowrap shrink-0 transition-colors hover:text-slate-900"
            >
              Daily Window
            </button>
            <button
              type="button"
              onClick={() => openStreetDiagram('cross-section-section')}
              className="py-1 whitespace-nowrap shrink-0 transition-colors hover:text-slate-900"
            >
              Cross-Section
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton />
          </div>
        </div>
      </header>
      )}

      <main id="top" className={viewMode === 'district' ? "relative h-[100dvh] min-h-0 w-full flex-1 overflow-hidden" : "mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-6 sm:py-8"}>
        {viewMode !== 'district' && (
        {/* Compact View & Time Controls Strip */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            {viewMode !== 'widget' ? (
              <button
                type="button"
                onClick={() => setViewMode('widget')}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors min-h-[40px] whitespace-nowrap"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Widget View
              </button>
            ) : (
              <div
                className="inline-flex rounded-lg bg-slate-200/70 p-1"
                role="group"
                aria-label="Widget layout density"
              >
                <button
                  type="button"
                  onClick={() => setCompactWidget(false)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap min-h-[34px] ${
                    !compactWidget
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  4×3 Widget
                </button>
                <button
                  type="button"
                  onClick={() => setCompactWidget(true)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap min-h-[34px] ${
                    compactWidget
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  4×2 Compact
                </button>
              </div>
            )}

            {viewMode !== 'district' && (
            <div className="text-xs text-slate-600 hidden sm:flex items-center gap-2">
              <span>Carrer del Consell de Cent</span>
              <span aria-hidden="true">·</span>
              <span>Vilamarí → Passeig de Gràcia</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">41.39°N 2.16°E</span>
            </div>
            )}
          </div>

          {/* Date Picker + Weather Refresh */}
          {viewMode !== 'district' && (
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 min-h-[40px]">
              <Calendar className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <input
                type="date"
                value={dateStr}
                onChange={(e) => handleDateChange(e.target.value)}
                aria-label="Select date for solar simulation"
                className="bg-transparent font-mono text-xs text-slate-900 focus:outline-none"
              />
            </label>

            <button
              type="button"
              onClick={() => void loadWeather()}
              disabled={weatherLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-60 transition-colors min-h-[40px] whitespace-nowrap"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${weatherLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {weather?.isLive ? 'Weather Live' : 'Refresh Weather'}
            </button>
          </div>
          )}
        </div>
        )}

        {/* VIEW 1: WIDGET MODE */}
        {viewMode === 'widget' && (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
            {/* Left Column: Tap-to-Open Home Screen Widget */}
            <div className="lg:col-span-6 space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                  Reference Street Sunlight Widget
                </h1>
                <span className="font-mono tabular-nums text-xs text-slate-500">
                  {isLiveNow ? `Now · ${formatMinutesHHMM(minutesOfDay)}` : formatMinutesHHMM(minutesOfDay)}
                </span>
                <button
                  type="button"
                  onClick={openDistrictMap}
                  className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800"
                >
                  District Map
                </button>
              </div>
              <p className="text-xs leading-relaxed text-slate-500">
                This is the original single-corridor reference model. Its fixed building-height assumption is not used for the district data map.
              </p>

              <SunWidgetCard
                snapshot={snapshot}
                dailyWindow={dailyWindow}
                minutesOfDay={minutesOfDay}
                isLiveNow={isLiveNow}
                weatherLabel={activeWeather.weatherLabel}
                temperatureC={activeWeather.temperatureC}
                cloudCoverPct={activeWeather.cloudCoverPct}
                weatherCode={activeWeather.weatherCode}
                onOpenStreetView={() => openStreetDiagram()}
                compact={compactWidget}
              />

              {/* Quick Time Preview Strip inside Widget View */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between text-xs text-slate-600 mb-2">
                  <span>Preview another hour today</span>
                  {!isLiveNow && (
                    <button
                      type="button"
                      onClick={handleResetLive}
                      className="font-medium text-amber-700 hover:underline"
                    >
                      Back to Live
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {[
                    { label: '10:00', m: 600 },
                    { label: '12:00', m: 720 },
                    { label: '14:00', m: 840 },
                    { label: '15:30', m: 930 },
                    { label: '17:00', m: 1020 },
                  ].map((slot) => (
                    <button
                      key={slot.label}
                      type="button"
                      onClick={() => handleScrubMinute(slot.m)}
                      className={`rounded-lg py-2 font-mono tabular-nums text-xs font-medium transition-colors min-h-[40px] ${
                        Math.abs(minutesOfDay - slot.m) <= 12
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {slot.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: Weather, Building Clearance & Exposure Color Key */}
            <div className="lg:col-span-6 space-y-5">
              {/* Today's Roof-Clearance Summary */}
              <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Daily Building Clearance &amp; Local Conditions
                </h2>
                <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                  This reference calculation assumes 21.5 m façades and a 20 m street width along the original Consell de Cent corridor. It is not a measured result for the three-neighbourhood district map.
                </p>

                <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-4">
                  <div>
                    <dt className="text-xs text-slate-500">Sun Window</dt>
                    <dd className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900">
                      {dailyWindow.streetSunStart && dailyWindow.streetSunEnd
                        ? `${dailyWindow.streetSunStart}–${dailyWindow.streetSunEnd}`
                        : 'Crossings only'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Peak Sun</dt>
                    <dd className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900">
                      {dailyWindow.peakSunTime} ({dailyWindow.peakStreetSunPct}%)
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Solar Angle</dt>
                    <dd className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900">
                      {snapshot.solar.altitudeDeg > 0
                        ? `${snapshot.solar.altitudeDeg.toFixed(1)}°`
                        : '0.0°'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Cloud Cover</dt>
                    <dd className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900">
                      {Math.round(activeWeather.cloudCoverPct)}%
                    </dd>
                  </div>
                </dl>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <Cloud className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    {activeWeather.weatherLabel} · {Math.round(activeWeather.temperatureC)}°C ·{' '}
                    {Math.round(activeWeather.directRadiationWm2)} W/m² direct
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Compass className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    Azimuth {snapshot.solar.azimuthDeg.toFixed(0)}°
                  </span>
                </div>
              </section>

              {/* Color Scale Meaning */}
              <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Widget Color Key
                </h2>
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                    <span className="mt-0.5 h-4 w-4 shrink-0 rounded-sm bg-amber-400 border border-amber-600" aria-hidden="true" />
                    <div>
                      <div className="text-xs font-semibold text-slate-900">Direct Sun (Gold)</div>
                      <div className="text-xs text-slate-600">Sun clears buildings &amp; sky is mostly clear (48%+ walk sun).</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-xl border border-orange-200 bg-orange-50 p-3">
                    <span className="mt-0.5 h-4 w-4 shrink-0 rounded-sm bg-orange-300 border border-orange-500" aria-hidden="true" />
                    <div>
                      <div className="text-xs font-semibold text-slate-900">Partial Sun (Apricot)</div>
                      <div className="text-xs text-slate-600">Crossings, plazas &amp; Muntanya sidewalk lit, or light clouds.</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-100 p-3">
                    <span className="mt-0.5 h-4 w-4 shrink-0 rounded-sm bg-[#536B7A]" aria-hidden="true" />
                    <div>
                      <div className="text-xs font-semibold text-slate-900">Building Shade (Blue-grey)</div>
                      <div className="text-xs text-slate-600">Solar altitude below Eixample facade roofline.</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <span className="mt-0.5 h-4 w-4 shrink-0 rounded-sm bg-slate-400" aria-hidden="true" />
                    <div>
                      <div className="text-xs font-semibold text-slate-900">Overcast / Rain (Mist)</div>
                      <div className="text-xs text-slate-600">Live Barcelona cloud cover blocks direct rays.</div>
                    </div>
                  </div>
                </div>

                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => openStreetDiagram()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white hover:bg-slate-800 transition-colors min-h-[44px]"
                  >
                    <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
                    Open Full Vilamarí → Passeig de Gràcia Street Diagram
                  </button>
                </div>
              </section>
            </div>
          </div>
        )}

        {/* VIEW 2: FULL STREET DIAGRAM & DAILY SOLAR TOOLS */}
        {viewMode === 'street' && (
          <div className="space-y-6">
            <StreetCorridorDiagram
              snapshot={snapshot}
              cloudCoverPct={activeWeather.cloudCoverPct}
              weatherCode={activeWeather.weatherCode}
            />

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
              <div id="daily-window-section" className="lg:col-span-7">
                <DailySunTimeline
                  dailyWindow={dailyWindow}
                  weather={weather}
                  dateStr={dateStr}
                  minutesOfDay={minutesOfDay}
                  isLiveNow={isLiveNow}
                  onChangeMinute={handleScrubMinute}
                  onResetLive={handleResetLive}
                />
              </div>

              <div id="cross-section-section" className="lg:col-span-5">
                <CrossSectionDiagram snapshot={snapshot} />
              </div>
            </div>
          </div>
        )}

        {viewMode === 'district' && <DistrictExplorer onBack={() => setViewMode('widget')} />}
      </main>

      {viewMode !== 'district' && <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6 py-4 text-xs text-slate-500">
          <span>
            {viewMode === 'district'
              ? 'SunnyWalk Eixample · municipal 3D building heights · OSM streets and sidewalks'
              : 'SolCent Barcelona · Astronomical solar position &amp; Open-Meteo weather'}
          </span>
          <span>
            {viewMode === 'district'
              ? 'Sidewalk geometry is limited to explicitly mapped OSM ways; sunlight is not yet calculated'
              : weather?.isCachedFallback
                ? 'Using cached weather observation'
                : 'Carrer del Consell de Cent (Vilamarí to Passeig de Gràcia)'}
          </span>
        </div>
      </footer>}

      {viewMode !== 'district' && <OfflineIndicator />}
    </div>
  );
}
