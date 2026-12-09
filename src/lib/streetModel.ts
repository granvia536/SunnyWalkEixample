import { computeSolarPosition, formatMinutesHHMM, type SolarPosition } from './solar';

/**
 * Carrer del Consell de Cent geometry from Carrer de Vilamarí (0 m, SW)
 * to Passeig de Gràcia (~1,960 m, NE).
 * Bearing walking from Vilamarí -> Passeig de Gràcia is 45.1° (NE).
 * Transverse axis (NW Muntanya -> SE Mar) is 135.1° (SE).
 */
export const STREET_BEARING_DEG = 45.1;
export const STREET_WIDTH_M = 20.0;
export const TOTAL_LENGTH_M = 1960;

export interface CrossStreet {
  id: string;
  name: string;
  shortName: string;
  positionM: number; // Centerline position from Vilamarí (m)
  widthM: number; // Cross-street width (20m standard, 30m Rambla, 60m PdG)
  isSuperillaPlaza: boolean;
  note?: string;
}

export interface StreetBlock {
  index: number;
  id: string;
  fromCross: string;
  toCross: string;
  startM: number; // Street edge after cross-street
  endM: number; // Street edge before next cross-street
  seBuildingHeightM: number; // Mar side (blocks morning/midday sun)
  nwBuildingHeightM: number; // Muntanya side (blocks late afternoon sun)
  chamferM: number; // Eixample xamfrà corner bevel (~15m)
  seGap?: { startFrac: number; endFrac: number; heightM: number; label: string };
  nwGap?: { startFrac: number; endFrac: number; heightM: number; label: string };
  landmark?: string;
}

export const CROSS_STREETS: CrossStreet[] = [
  { id: 'vilamari', name: 'C. de Vilamarí', shortName: 'Vilamarí', positionM: 0, widthM: 20, isSuperillaPlaza: false, note: 'Start · Parc Joan Miró edge' },
  { id: 'entenca', name: "C. d'Entença", shortName: 'Entença', positionM: 133, widthM: 20, isSuperillaPlaza: false },
  { id: 'rocafort', name: 'C. de Rocafort', shortName: 'Rocafort', positionM: 266, widthM: 24, isSuperillaPlaza: true, note: 'Superilla Plaza' },
  { id: 'calabria', name: 'C. de Calàbria', shortName: 'Calàbria', positionM: 399, widthM: 20, isSuperillaPlaza: false },
  { id: 'viladomat', name: 'C. de Viladomat', shortName: 'Viladomat', positionM: 532, widthM: 20, isSuperillaPlaza: false },
  { id: 'borrell', name: 'C. del Comte Borrell', shortName: 'Borrell', positionM: 665, widthM: 26, isSuperillaPlaza: true, note: 'Superilla Plaza' },
  { id: 'urgell', name: "C. del Comte d'Urgell", shortName: 'Urgell', positionM: 798, widthM: 20, isSuperillaPlaza: false },
  { id: 'villarroel', name: 'C. de Villarroel', shortName: 'Villarroel', positionM: 931, widthM: 20, isSuperillaPlaza: false },
  { id: 'casanova', name: 'C. de Casanova', shortName: 'Casanova', positionM: 1064, widthM: 20, isSuperillaPlaza: false },
  { id: 'muntaner', name: 'C. de Muntaner', shortName: 'Muntaner', positionM: 1197, widthM: 20, isSuperillaPlaza: false },
  { id: 'aribau', name: "C. d'Aribau", shortName: 'Aribau', positionM: 1330, widthM: 20, isSuperillaPlaza: false },
  { id: 'enric-granados', name: "C. d'Enric Granados", shortName: 'E. Granados', positionM: 1463, widthM: 26, isSuperillaPlaza: true, note: 'Superilla Plaza' },
  { id: 'balmes', name: 'C. de Balmes', shortName: 'Balmes', positionM: 1596, widthM: 20, isSuperillaPlaza: false },
  { id: 'rambla', name: 'Rambla de Catalunya', shortName: 'Rambla Cat.', positionM: 1744, widthM: 32, isSuperillaPlaza: false, note: 'Wide Boulevard' },
  { id: 'passeig-gracia', name: 'Passeig de Gràcia', shortName: 'Pg. Gràcia', positionM: 1960, widthM: 60, isSuperillaPlaza: false, note: 'End · Wide Boulevard' },
];

export const STREET_BLOCKS: StreetBlock[] = CROSS_STREETS.slice(0, -1).map((cs, i) => {
  const next = CROSS_STREETS[i + 1];
  const startM = cs.positionM + cs.widthM / 2;
  const endM = next.positionM - next.widthM / 2;

  // Authentic Eixample building height profile (ground + 5 to 6 floors ~ 20m - 23.5m)
  // Plus notable lower gaps (school/courtyard at Calàbria-Viladomat, Seminari garden at Enric Granados-Balmes)
  let seHeight = 21.5;
  let nwHeight = 21.5;
  let seGap: StreetBlock['seGap'];
  let nwGap: StreetBlock['nwGap'];
  let landmark: string | undefined;

  if (i === 0) {
    seHeight = 20.0;
    nwHeight = 20.5;
    landmark = 'Parc Joan Miró approach';
  } else if (i === 2) {
    seHeight = 21.5;
    nwHeight = 22.0;
    landmark = 'Rocafort Green Hub';
  } else if (i === 3) {
    seHeight = 21.0;
    nwHeight = 21.0;
    seGap = { startFrac: 0.35, endFrac: 0.65, heightM: 9.0, label: 'Low courtyard terrace' };
  } else if (i === 5) {
    seHeight = 22.0;
    nwHeight = 21.5;
    landmark = 'Comte Borrell Hub';
  } else if (i === 7) {
    seHeight = 22.5;
    nwHeight = 22.0;
    landmark = 'Mercat del Ninot corridor';
  } else if (i === 10) {
    seHeight = 21.0;
    nwHeight = 21.0;
    seGap = { startFrac: 0.45, endFrac: 0.85, heightM: 11.5, label: 'Seminari garden setback' };
  } else if (i === 11) {
    seHeight = 21.0;
    nwHeight = 21.5;
    landmark = 'Enric Granados Hub';
  } else if (i === 12) {
    seHeight = 22.5;
    nwHeight = 22.0;
  } else if (i === 13) {
    seHeight = 23.0;
    nwHeight = 23.5;
    landmark = 'Casa Batlló / Pg. Gràcia approach';
  }

  return {
    index: i,
    id: `${cs.id}-${next.id}`,
    fromCross: cs.shortName,
    toCross: next.shortName,
    startM,
    endM,
    seBuildingHeightM: seHeight,
    nwBuildingHeightM: nwHeight,
    chamferM: 15,
    seGap,
    nwGap,
    landmark,
  };
});

export type SunExposureCategory = 'direct' | 'partial' | 'shade' | 'overcast' | 'night';

export interface CrossSectionAnalysis {
  criticalClearanceDeg: number; // Min sun altitude to clear SE/NW building onto street center
  clearanceMarginDeg: number; // solar.altitudeDeg - criticalClearanceDeg
  sunlitWidthPct: number; // 0..100 across the 20m cross-section mid-block
  nwSidewalkSunPct: number; // 0..100 (v in 0..5.5m)
  promenadeSunPct: number; // 0..100 (v in 5.5..14.5m)
  seSidewalkSunPct: number; // 0..100 (v in 14.5..20m)
  sunFromSide: 'SE' | 'NW' | 'AXIS' | 'NIGHT';
  shadowDepthM: number; // How far across the 20m street the shadow reaches
  effectiveBuildingHeightM: number;
}

export interface StreetSample {
  u: number; // meters from Vilamarí (0..1960)
  nwSun: boolean;
  centerSun: boolean;
  seSun: boolean;
  sunFraction: number; // 0..1 across street width at this u
  isIntersection: boolean;
}

export interface StreetSunlightSnapshot {
  solar: SolarPosition;
  crossSection: CrossSectionAnalysis;
  samples: StreetSample[];
  blockStats: Array<{
    blockId: string;
    fromCross: string;
    toCross: string;
    nwSunPct: number;
    centerSunPct: number;
    seSunPct: number;
    overallSunPct: number;
  }>;
  overallGeometricSunPct: number; // 0..100 along entire 1,960m walk (best-path / promenade weighted)
  nwSidewalkAvgPct: number;
  promenadeAvgPct: number;
  seSidewalkAvgPct: number;
  bestSideToWalk: 'Muntanya (NW)' | 'Center Promenade' | 'Mar (SE)' | 'All Equal';
  weatherAdjustedSunPct: number; // 0..100 factoring live cloud cover
  category: SunExposureCategory;
}

export interface DailySunWindow {
  sunriseTime: string | null;
  sunsetTime: string | null;
  streetSunStart: string | null; // First time overallGeometricSunPct >= 30%
  streetSunEnd: string | null; // Last time overallGeometricSunPct >= 30%
  peakSunTime: string;
  peakSolarAltitudeDeg: number;
  peakStreetSunPct: number;
  hourlyProfile: Array<{
    minutes: number;
    timeLabel: string;
    altitudeDeg: number;
    azimuthDeg: number;
    criticalAngleDeg: number;
    streetSunPct: number;
    promenadeSunPct: number;
    nwSunPct: number;
    seSunPct: number;
  }>;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/**
 * Checks whether a point (u, v) on the street floor is shadowed by a given building block,
 * including exact Eixample chamfered corner geometry and mid-block courtyard height gaps.
 * u = longitudinal position from Vilamarí (m), v = transverse position from NW facade (0..20m).
 */
function buildingHeightAt(u: number, v: number): number {
  // Street floor itself has no roof (v between 0 and 20)
  if (v > 0 && v < STREET_WIDTH_M) return 0;

  // Check cross-street intersections (open sky!)
  for (const cs of CROSS_STREETS) {
    if (Math.abs(u - cs.positionM) < cs.widthM / 2) {
      return 0;
    }
  }

  // Find which block u falls into
  for (const b of STREET_BLOCKS) {
    if (u >= b.startM && u <= b.endM) {
      // Check Eixample chamfered corners (xamfrà):
      // Near startM or endM within chamferM, the facade steps back at 45°,
      // effectively increasing clearance by (chamferM - distToCorner) along v!
      const distStart = u - b.startM;
      const distEnd = b.endM - u;
      const cornerDist = Math.min(distStart, distEnd);
      if (cornerDist < b.chamferM) {
        const setbackNeeded = b.chamferM - cornerDist;
        const distOutsideStreet = v <= 0 ? -v : v - STREET_WIDTH_M;
        if (distOutsideStreet < setbackNeeded) {
          return 0; // Inside chamfered xamfrà open plaza triangle
        }
      }

      const frac = (u - b.startM) / (b.endM - b.startM);
      if (v <= 0) {
        // NW (Muntanya) block
        if (b.nwGap && frac >= b.nwGap.startFrac && frac <= b.nwGap.endFrac) {
          return b.nwGap.heightM;
        }
        return b.nwBuildingHeightM;
      } else {
        // SE (Mar) block
        if (b.seGap && frac >= b.seGap.startFrac && frac <= b.seGap.endFrac) {
          return b.seGap.heightM;
        }
        return b.seBuildingHeightM;
      }
    }
  }

  return 0;
}

/**
 * Casts a ray from street point (u, v, z=0) toward the sun to see if any building blocks it.
 */
function isPointSunlit(u: number, v: number, solar: SolarPosition): boolean {
  if (solar.altitudeDeg <= 0.5) return false;

  const relAzRad = (solar.azimuthDeg - STREET_BEARING_DEG) * DEG2RAD;
  const su = Math.cos(relAzRad); // Along street (+ toward Pg. Gràcia)
  const sv = Math.sin(relAzRad); // Across street (+ toward SE/Mar)
  const tanAlt = Math.tan(solar.altitudeDeg * DEG2RAD);

  // If ray runs almost parallel to street corridor, check up to 140m along street;
  // otherwise crossing a single 100m-deep block takes at most ~100m horizontal travel.
  // Ray parameter t = horizontal distance (m). Height of ray at t is z = t * tanAlt.
  // Once z > 24m, no Eixample building can intercept the ray!
  const maxT = Math.min(180, 24.5 / Math.max(tanAlt, 0.02));
  const step = 2.5;

  for (let t = 2.0; t <= maxT; t += step) {
    const ru = u + su * t;
    const rv = v + sv * t;
    // Outside Eixample corridor bounds
    if (ru < -30 || ru > TOTAL_LENGTH_M + 40) return true;
    const h = buildingHeightAt(ru, rv);
    if (h > 0 && t * tanAlt < h) {
      return false;
    }
  }
  return true;
}

export function analyzeCrossSection(solar: SolarPosition): CrossSectionAnalysis {
  const avgH = 21.5;
  if (solar.altitudeDeg <= 0.5) {
    return {
      criticalClearanceDeg: 47.0,
      clearanceMarginDeg: solar.altitudeDeg - 47.0,
      sunlitWidthPct: 0,
      nwSidewalkSunPct: 0,
      promenadeSunPct: 0,
      seSidewalkSunPct: 0,
      sunFromSide: 'NIGHT',
      shadowDepthM: STREET_WIDTH_M,
      effectiveBuildingHeightM: avgH,
    };
  }

  const relAzRad = (solar.azimuthDeg - STREET_BEARING_DEG) * DEG2RAD;
  const sinRel = Math.sin(relAzRad);
  const absSin = Math.abs(sinRel);

  // Critical altitude to illuminate the street centerline (v = 10m, distance 10m from facade)
  const criticalToCenterDeg = Math.atan((avgH * absSin) / 10.0) * RAD2DEG;
  const tanAlt = Math.tan(solar.altitudeDeg * DEG2RAD);
  const shadowDepthM = Math.min(STREET_WIDTH_M, (avgH * absSin) / Math.max(tanAlt, 0.01));
  const sunlitWidthM = Math.max(0, STREET_WIDTH_M - shadowDepthM);

  let sunFromSide: CrossSectionAnalysis['sunFromSide'] = 'AXIS';
  if (absSin < 0.08) {
    sunFromSide = 'AXIS';
  } else if (sinRel > 0) {
    sunFromSide = 'SE';
  } else {
    sunFromSide = 'NW';
  }

  // Calculate lit interval [litStart, litEnd] across [0, 20]
  let litStart = 0;
  let litEnd = STREET_WIDTH_M;
  if (sunFromSide === 'SE') {
    // SE building at v=20 casts shadow from 20 inward to (20 - shadowDepthM)
    litStart = 0;
    litEnd = Math.max(0, STREET_WIDTH_M - shadowDepthM);
  } else if (sunFromSide === 'NW') {
    // NW building at v=0 casts shadow from 0 inward to shadowDepthM
    litStart = Math.min(STREET_WIDTH_M, shadowDepthM);
    litEnd = STREET_WIDTH_M;
  }

  const overlap = (a1: number, a2: number, b1: number, b2: number) =>
    Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));

  const nwSidewalkSunPct = Math.round((overlap(litStart, litEnd, 0, 5.5) / 5.5) * 100);
  const promenadeSunPct = Math.round((overlap(litStart, litEnd, 5.5, 14.5) / 9.0) * 100);
  const seSidewalkSunPct = Math.round((overlap(litStart, litEnd, 14.5, 20.0) / 5.5) * 100);

  return {
    criticalClearanceDeg: Number(criticalToCenterDeg.toFixed(1)),
    clearanceMarginDeg: Number((solar.altitudeDeg - criticalToCenterDeg).toFixed(1)),
    sunlitWidthPct: Math.round((sunlitWidthM / STREET_WIDTH_M) * 100),
    nwSidewalkSunPct,
    promenadeSunPct,
    seSidewalkSunPct,
    sunFromSide,
    shadowDepthM: Number(shadowDepthM.toFixed(1)),
    effectiveBuildingHeightM: avgH,
  };
}

/**
 * Computes weather transmission factor (0..1) from live cloud cover & direct radiation.
 */
export function computeWeatherTransmission(
  cloudCoverPct: number,
  weatherCode?: number
): number {
  // Rain/storm/fog codes reduce direct solar exposure sharply
  if (weatherCode !== undefined && weatherCode >= 51) {
    return 0.12;
  }
  if (cloudCoverPct <= 15) return 1.0;
  if (cloudCoverPct <= 40) return 0.82;
  if (cloudCoverPct <= 70) return 0.48;
  if (cloudCoverPct <= 88) return 0.25;
  return 0.12;
}

export function classifyExposure(
  solarAltitudeDeg: number,
  geomSunPct: number,
  cloudCoverPct: number,
  weatherCode?: number
): SunExposureCategory {
  if (solarAltitudeDeg <= 0.5) return 'night';
  const transmission = computeWeatherTransmission(cloudCoverPct, weatherCode);
  if (transmission <= 0.2 && geomSunPct >= 15) return 'overcast';
  const effective = geomSunPct * transmission;
  if (effective >= 48) return 'direct';
  if (effective >= 18) return 'partial';
  if (cloudCoverPct >= 80 && geomSunPct < 18) return 'overcast';
  return 'shade';
}

/**
 * Full 1,960m real-time ray-traced street sunlight snapshot.
 */
export function computeStreetSunlight(
  dateStr: string,
  minutesOfDay: number,
  cloudCoverPct = 10,
  weatherCode?: number
): StreetSunlightSnapshot {
  const solar = computeSolarPosition(dateStr, minutesOfDay);
  const crossSection = analyzeCrossSection(solar);

  const samples: StreetSample[] = [];
  const stepM = 8; // 246 longitudinal slices along 1,960m

  let nwCount = 0;
  let centerCount = 0;
  let seCount = 0;

  for (let u = 0; u <= TOTAL_LENGTH_M; u += stepM) {
    const isIntersection = CROSS_STREETS.some((cs) => Math.abs(u - cs.positionM) <= cs.widthM / 2);
    // Sample 5 transverse lanes: NW sidewalk (2.5m), Center-NW (7m), Center (10m), Center-SE (13m), SE sidewalk (17.5m)
    const nwSun = isPointSunlit(u, 2.5, solar);
    const c1 = isPointSunlit(u, 7.0, solar);
    const c2 = isPointSunlit(u, 10.0, solar);
    const c3 = isPointSunlit(u, 13.0, solar);
    const seSun = isPointSunlit(u, 17.5, solar);

    const centerSun = [c1, c2, c3].filter(Boolean).length >= 2;
    const sunFraction = ([nwSun, c1, c2, c3, seSun].filter(Boolean).length) / 5;

    if (nwSun) nwCount++;
    if (centerSun) centerCount++;
    if (seSun) seCount++;

    samples.push({
      u,
      nwSun,
      centerSun,
      seSun,
      sunFraction,
      isIntersection,
    });
  }

  const total = samples.length || 1;
  const nwSidewalkAvgPct = Math.round((nwCount / total) * 100);
  const promenadeAvgPct = Math.round((centerCount / total) * 100);
  const seSidewalkAvgPct = Math.round((seCount / total) * 100);

  // Per-block summary
  const blockStats = STREET_BLOCKS.map((b) => {
    const inBlock = samples.filter((s) => s.u >= b.startM && s.u <= b.endM);
    const n = inBlock.length || 1;
    const bNw = Math.round((inBlock.filter((s) => s.nwSun).length / n) * 100);
    const bCenter = Math.round((inBlock.filter((s) => s.centerSun).length / n) * 100);
    const bSe = Math.round((inBlock.filter((s) => s.seSun).length / n) * 100);
    const bAll = Math.round(
      (inBlock.reduce((acc, s) => acc + s.sunFraction, 0) / n) * 100
    );
    return {
      blockId: b.id,
      fromCross: b.fromCross,
      toCross: b.toCross,
      nwSunPct: bNw,
      centerSunPct: bCenter,
      seSunPct: bSe,
      overallSunPct: bAll,
    };
  });

  // Best-side / corridor walking exposure
  const overallGeometricSunPct = Math.round(
    (samples.reduce((acc, s) => acc + s.sunFraction, 0) / total) * 100
  );

  let bestSideToWalk: StreetSunlightSnapshot['bestSideToWalk'] = 'All Equal';
  const maxSide = Math.max(nwSidewalkAvgPct, promenadeAvgPct, seSidewalkAvgPct);
  const minSide = Math.min(nwSidewalkAvgPct, promenadeAvgPct, seSidewalkAvgPct);
  if (maxSide - minSide >= 8) {
    if (nwSidewalkAvgPct === maxSide) bestSideToWalk = 'Muntanya (NW)';
    else if (promenadeAvgPct === maxSide) bestSideToWalk = 'Center Promenade';
    else bestSideToWalk = 'Mar (SE)';
  }

  const transmission = computeWeatherTransmission(cloudCoverPct, weatherCode);
  const weatherAdjustedSunPct = Math.round(overallGeometricSunPct * transmission);
  const category = classifyExposure(
    solar.altitudeDeg,
    overallGeometricSunPct,
    cloudCoverPct,
    weatherCode
  );

  return {
    solar,
    crossSection,
    samples,
    blockStats,
    overallGeometricSunPct,
    nwSidewalkAvgPct,
    promenadeAvgPct,
    seSidewalkAvgPct,
    bestSideToWalk,
    weatherAdjustedSunPct,
    category,
  };
}

/**
 * Computes the full-day solar clearance window on Consell de Cent (15-min intervals).
 */
export function computeDailySunWindow(dateStr: string): DailySunWindow {
  const hourlyProfile: DailySunWindow['hourlyProfile'] = [];
  let sunriseMin: number | null = null;
  let sunsetMin: number | null = null;
  let streetStartMin: number | null = null;
  let streetEndMin: number | null = null;
  let peakSolarAltitudeDeg = -90;
  let peakStreetSunPct = 0;
  let peakSunMin = 780;

  // Coarse 15-min scan from 05:30 to 21:45
  for (let m = 330; m <= 1305; m += 15) {
    const snap = computeStreetSunlight(dateStr, m, 0);
    const { solar, crossSection, overallGeometricSunPct } = snap;

    if (solar.altitudeDeg > 0 && sunriseMin === null) sunriseMin = m;
    if (solar.altitudeDeg > 0) sunsetMin = m;

    // Street-level sun window: at least 30% of the corridor / promenade receives direct rays
    if (overallGeometricSunPct >= 30 && streetStartMin === null) {
      streetStartMin = m;
    }
    if (overallGeometricSunPct >= 30) {
      streetEndMin = m;
    }

    if (solar.altitudeDeg > peakSolarAltitudeDeg) {
      peakSolarAltitudeDeg = solar.altitudeDeg;
    }
    if (overallGeometricSunPct > peakStreetSunPct) {
      peakStreetSunPct = overallGeometricSunPct;
      peakSunMin = m;
    }

    hourlyProfile.push({
      minutes: m,
      timeLabel: formatMinutesHHMM(m),
      altitudeDeg: Number(solar.altitudeDeg.toFixed(1)),
      azimuthDeg: Number(solar.azimuthDeg.toFixed(1)),
      criticalAngleDeg: crossSection.criticalClearanceDeg,
      streetSunPct: overallGeometricSunPct,
      promenadeSunPct: snap.promenadeAvgPct,
      nwSunPct: snap.nwSidewalkAvgPct,
      seSunPct: snap.seSidewalkAvgPct,
    });
  }

  return {
    sunriseTime: sunriseMin !== null ? formatMinutesHHMM(sunriseMin) : null,
    sunsetTime: sunsetMin !== null ? formatMinutesHHMM(sunsetMin) : null,
    streetSunStart: streetStartMin !== null ? formatMinutesHHMM(streetStartMin) : null,
    streetSunEnd: streetEndMin !== null ? formatMinutesHHMM(streetEndMin) : null,
    peakSunTime: formatMinutesHHMM(peakSunMin),
    peakSolarAltitudeDeg: Number(peakSolarAltitudeDeg.toFixed(1)),
    peakStreetSunPct,
    hourlyProfile,
  };
}
