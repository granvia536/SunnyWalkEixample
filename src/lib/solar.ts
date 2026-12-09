export const BARCELONA_LAT = 41.3879;
export const BARCELONA_LON = 2.1600;
export const BARCELONA_TZ = 'Europe/Madrid';

export interface SolarPosition {
  altitudeDeg: number; // Degrees above horizon (-90 to +90)
  azimuthDeg: number; // Degrees clockwise from North (0 = N, 90 = E, 180 = S, 270 = W)
  declinationDeg: number;
  equationOfTimeMin: number;
  clearSkyIrradianceWm2: number;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/**
 * Returns current date string (YYYY-MM-DD) and minutes from midnight in Europe/Madrid.
 */
export function getBarcelonaNow(): { dateStr: string; minutesOfDay: number } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BARCELONA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }

  const hour = Number(map.hour === '24' ? '0' : map.hour);
  const minute = Number(map.minute);
  return {
    dateStr: `${map.year}-${map.month}-${map.day}`,
    minutesOfDay: hour * 60 + minute,
  };
}

/**
 * Computes the UTC offset in minutes for Europe/Madrid on a given local dateStr & minutesOfDay.
 */
function getMadridOffsetMinutes(dateStr: string, minutesOfDay: number): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const h = Math.floor(minutesOfDay / 60);
  const min = Math.floor(minutesOfDay % 60);
  const approxUtc = new Date(Date.UTC(y, m - 1, d, h, min));

  const tzPart = new Intl.DateTimeFormat('en-US', {
    timeZone: BARCELONA_TZ,
    timeZoneName: 'shortOffset',
  })
    .formatToParts(approxUtc)
    .find((p) => p.type === 'timeZoneName')?.value;

  // tzPart looks like "GMT+1" or "GMT+2"
  const match = tzPart?.match(/GMT([+-]\d+)(?::(\d+))?/);
  if (!match) return 60;
  const hrs = Number(match[1]);
  const mins = Number(match[2] ?? '0');
  return hrs * 60 + (hrs >= 0 ? mins : -mins);
}

/**
 * Converts a Barcelona local date (YYYY-MM-DD) and minutes of day (0..1439) to a UTC Date.
 */
export function barcelonaLocalToDate(dateStr: string, minutesOfDay: number): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const offsetMin = getMadridOffsetMinutes(dateStr, minutesOfDay);
  const utcMs = Date.UTC(y, m - 1, d, 0, minutesOfDay) - offsetMin * 60_000;
  return new Date(utcMs);
}

/**
 * Formats minutes of day (0..1439) as HH:MM.
 */
export function formatMinutesHHMM(minutesOfDay: number): string {
  const clamped = ((Math.round(minutesOfDay) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * NOAA / Meeus solar position calculation for Barcelona (41.3879° N, 2.1600° E).
 */
export function computeSolarPosition(
  dateStr: string,
  minutesOfDay: number,
  lat = BARCELONA_LAT,
  lon = BARCELONA_LON
): SolarPosition {
  const utcDate = barcelonaLocalToDate(dateStr, minutesOfDay);
  const jd = utcDate.getTime() / 86_400_000 + 2440587.5;
  const jc = (jd - 2451545.0) / 36525.0;

  const geomMeanLongSun = (280.46646 + jc * (36000.76983 + jc * 0.0003032)) % 360;
  const geomMeanAnomSun = 357.52911 + jc * (35999.05029 - 0.0001537 * jc);
  const eccentEarthOrbit = 0.016708634 - jc * (0.000042037 + 0.0000001267 * jc);

  const sunEqOfCtr =
    Math.sin(geomMeanAnomSun * DEG2RAD) *
      (1.914602 - jc * (0.004817 + 0.000014 * jc)) +
    Math.sin(2 * geomMeanAnomSun * DEG2RAD) * (0.019993 - 0.000101 * jc) +
    Math.sin(3 * geomMeanAnomSun * DEG2RAD) * 0.000289;

  const sunTrueLong = geomMeanLongSun + sunEqOfCtr;
  const sunAppLong =
    sunTrueLong - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * jc) * DEG2RAD);

  const meanObliqEcliptic =
    23 +
    (26 + (21.448 - jc * (46.815 + jc * (0.00059 - jc * 0.001813))) / 60) / 60;
  const obliqCorr =
    meanObliqEcliptic + 0.00256 * Math.cos((125.04 - 1934.136 * jc) * DEG2RAD);

  const sunDeclinRad = Math.asin(
    Math.sin(obliqCorr * DEG2RAD) * Math.sin(sunAppLong * DEG2RAD)
  );
  const declinationDeg = sunDeclinRad * RAD2DEG;

  const varY = Math.tan((obliqCorr / 2) * DEG2RAD) ** 2;
  const eqOfTimeMin =
    4 *
    RAD2DEG *
    (varY * Math.sin(2 * geomMeanLongSun * DEG2RAD) -
      2 * eccentEarthOrbit * Math.sin(geomMeanAnomSun * DEG2RAD) +
      4 *
        eccentEarthOrbit *
        varY *
        Math.sin(geomMeanAnomSun * DEG2RAD) *
        Math.cos(2 * geomMeanLongSun * DEG2RAD) -
      0.5 * varY * varY * Math.sin(4 * geomMeanLongSun * DEG2RAD) -
      1.25 * eccentEarthOrbit * eccentEarthOrbit * Math.sin(2 * geomMeanAnomSun * DEG2RAD));

  const utcMinutes =
    utcDate.getUTCHours() * 60 +
    utcDate.getUTCMinutes() +
    utcDate.getUTCSeconds() / 60;

  const trueSolarTimeMin = (((utcMinutes + eqOfTimeMin + 4 * lon) % 1440) + 1440) % 1440;
  let hourAngleDeg = trueSolarTimeMin / 4 - 180;
  if (hourAngleDeg < -180) hourAngleDeg += 360;

  const latRad = lat * DEG2RAD;
  const haRad = hourAngleDeg * DEG2RAD;

  const cosZenith = Math.max(
    -1,
    Math.min(
      1,
      Math.sin(latRad) * Math.sin(sunDeclinRad) +
        Math.cos(latRad) * Math.cos(sunDeclinRad) * Math.cos(haRad)
    )
  );
  const zenithDeg = Math.acos(cosZenith) * RAD2DEG;
  const rawElevation = 90 - zenithDeg;

  // Approximate atmospheric refraction correction
  let refractionDeg = 0;
  if (rawElevation > 85) {
    refractionDeg = 0;
  } else if (rawElevation > 5) {
    const t = Math.tan(rawElevation * DEG2RAD);
    refractionDeg =
      (58.1 / t - 0.07 / t ** 3 + 0.000086 / t ** 5) / 3600;
  } else if (rawElevation > -0.575) {
    refractionDeg =
      (1735 +
        rawElevation *
          (-518.2 +
            rawElevation *
              (103.4 + rawElevation * (-12.79 + rawElevation * 0.711)))) /
      3600;
  } else {
    refractionDeg = -20.772 / Math.tan(rawElevation * DEG2RAD) / 3600;
  }

  const altitudeDeg = rawElevation + refractionDeg;

  // Solar azimuth clockwise from North
  const sinZenith = Math.sin(zenithDeg * DEG2RAD);
  let azimuthDeg = 180;
  if (sinZenith > 1e-6) {
    const cosAz = Math.max(
      -1,
      Math.min(
        1,
        (Math.sin(latRad) * cosZenith - Math.sin(sunDeclinRad)) /
          (Math.cos(latRad) * sinZenith)
      )
    );
    const baseAz = Math.acos(cosAz) * RAD2DEG;
    azimuthDeg = hourAngleDeg > 0 ? (baseAz + 180) % 360 : (540 - baseAz) % 360;
  }

  // Simple clear-sky direct normal / horizontal irradiance model (W/m²)
  let clearSkyIrradianceWm2 = 0;
  if (altitudeDeg > 0) {
    const airMass =
      1 / (Math.sin(altitudeDeg * DEG2RAD) + 0.50572 * (altitudeDeg + 6.07995) ** -1.6364);
    const dni = 1361 * 0.7 ** (airMass ** 0.678);
    clearSkyIrradianceWm2 = Math.round(dni * Math.sin(altitudeDeg * DEG2RAD));
  }

  return {
    altitudeDeg,
    azimuthDeg,
    declinationDeg,
    equationOfTimeMin: eqOfTimeMin,
    clearSkyIrradianceWm2,
  };
}
