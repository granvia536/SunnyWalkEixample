import { BARCELONA_LAT, BARCELONA_LON } from './solar';

export interface HourlyWeatherPoint {
  timeIso: string; // e.g. "2026-12-07T13:00"
  hour: number;
  temperatureC: number;
  cloudCoverPct: number;
  weatherCode: number;
  directRadiationWm2: number;
  uvIndex: number;
}

export interface BarcelonaWeather {
  fetchedAt: string;
  isLive: boolean;
  isCachedFallback: boolean;
  temperatureC: number;
  cloudCoverPct: number;
  weatherCode: number;
  weatherLabel: string;
  directRadiationWm2: number;
  diffuseRadiationWm2: number;
  sunriseIso?: string;
  sunsetIso?: string;
  hourly: HourlyWeatherPoint[];
}

const CACHE_KEY = 'solcent_bcn_weather_v1';

export function describeWmoCode(code: number): string {
  if (code === 0) return 'Clear Sky';
  if (code === 1) return 'Mainly Clear';
  if (code === 2) return 'Partly Cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Coastal Fog';
  if (code >= 51 && code <= 57) return 'Light Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain Showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Variable Sky';
}

export async function fetchBarcelonaWeather(): Promise<BarcelonaWeather> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${BARCELONA_LAT}&longitude=${BARCELONA_LON}` +
    `&current=temperature_2m,cloud_cover,weather_code,direct_radiation,diffuse_radiation` +
    `&hourly=temperature_2m,cloud_cover,weather_code,direct_radiation,uv_index` +
    `&daily=sunrise,sunset&timezone=Europe%2FMadrid&forecast_days=2`;

  try {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }
    const data = await res.json();

    const current = data.current ?? {};
    const hourlyRaw = data.hourly ?? {};
    const times: string[] = hourlyRaw.time ?? [];

    const hourly: HourlyWeatherPoint[] = times.map((t: string, idx: number) => ({
      timeIso: t,
      hour: Number(t.slice(11, 13)),
      temperatureC: Number(hourlyRaw.temperature_2m?.[idx] ?? current.temperature_2m ?? 16),
      cloudCoverPct: Number(hourlyRaw.cloud_cover?.[idx] ?? current.cloud_cover ?? 20),
      weatherCode: Number(hourlyRaw.weather_code?.[idx] ?? current.weather_code ?? 1),
      directRadiationWm2: Number(hourlyRaw.direct_radiation?.[idx] ?? 0),
      uvIndex: Number(hourlyRaw.uv_index?.[idx] ?? 0),
    }));

    const parsed: BarcelonaWeather = {
      fetchedAt: new Date().toISOString(),
      isLive: true,
      isCachedFallback: false,
      temperatureC: Number(current.temperature_2m ?? 17),
      cloudCoverPct: Number(current.cloud_cover ?? 15),
      weatherCode: Number(current.weather_code ?? 1),
      weatherLabel: describeWmoCode(Number(current.weather_code ?? 1)),
      directRadiationWm2: Number(current.direct_radiation ?? 0),
      diffuseRadiationWm2: Number(current.diffuse_radiation ?? 0),
      sunriseIso: data.daily?.sunrise?.[0],
      sunsetIso: data.daily?.sunset?.[0],
      hourly,
    };

    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(parsed));
    } catch {
      // ignore storage quota errors
    }

    return parsed;
  } catch {
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as BarcelonaWeather;
        return { ...parsed, isLive: false, isCachedFallback: true };
      }
    } catch {
      // ignore parse errors
    }

    // Deterministic offline fallback when no cached observation exists
    return {
      fetchedAt: new Date().toISOString(),
      isLive: false,
      isCachedFallback: false,
      temperatureC: 16,
      cloudCoverPct: 20,
      weatherCode: 1,
      weatherLabel: 'Weather Offline (Assuming Clear)',
      directRadiationWm2: 0,
      diffuseRadiationWm2: 0,
      hourly: [],
    };
  }
}

export function getWeatherForMinute(
  weather: BarcelonaWeather | null,
  dateStr: string,
  minutesOfDay: number,
  isLiveNow: boolean
): {
  cloudCoverPct: number;
  weatherCode: number;
  weatherLabel: string;
  temperatureC: number;
  directRadiationWm2: number;
  uvIndex: number;
} {
  if (!weather) {
    return {
      cloudCoverPct: 15,
      weatherCode: 1,
      weatherLabel: 'Loading Weather',
      temperatureC: 16,
      directRadiationWm2: 0,
      uvIndex: 0,
    };
  }

  if (isLiveNow) {
    const currentHour = Math.floor(minutesOfDay / 60);
    const hourMatch = weather.hourly.find(
      (h) => h.timeIso.startsWith(dateStr) && h.hour === currentHour
    );
    return {
      cloudCoverPct: weather.cloudCoverPct,
      weatherCode: weather.weatherCode,
      weatherLabel: weather.weatherLabel,
      temperatureC: weather.temperatureC,
      directRadiationWm2: weather.directRadiationWm2,
      uvIndex: hourMatch?.uvIndex ?? 0,
    };
  }

  const targetHour = Math.min(23, Math.max(0, Math.floor(minutesOfDay / 60)));
  const match =
    weather.hourly.find(
      (h) => h.timeIso.startsWith(dateStr) && h.hour === targetHour
    ) ?? weather.hourly.find((h) => h.hour === targetHour);

  if (match) {
    return {
      cloudCoverPct: match.cloudCoverPct,
      weatherCode: match.weatherCode,
      weatherLabel: describeWmoCode(match.weatherCode),
      temperatureC: match.temperatureC,
      directRadiationWm2: match.directRadiationWm2,
      uvIndex: match.uvIndex,
    };
  }

  return {
    cloudCoverPct: weather.cloudCoverPct,
    weatherCode: weather.weatherCode,
    weatherLabel: weather.weatherLabel,
    temperatureC: weather.temperatureC,
    directRadiationWm2: weather.directRadiationWm2,
    uvIndex: 0,
  };
}
