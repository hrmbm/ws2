import {
  CITY_CENTER_COORDS,
  DISTRICT_COORDS_BY_TOKEN,
  EAST_JAVA_DISTRICT_COORDS
} from './district-coords.js?v=20261124-hrga-workspace-22';

function cleanTokenPart(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function normGeoKey(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/\s*\(kota\)\s*/g, '')
    .replace(/^(kabupaten|kab\.?|kota|kecamatan|kec\.?)\s+/i, '')
    .replace(/[^a-z0-9]/g, '');
}

const NORMALIZED_CATALOG_INDEX = new Map();
for (const [token, coords] of Object.entries(DISTRICT_COORDS_BY_TOKEN)) {
  const sepIdx = token.indexOf(' - ');
  if (sepIdx < 0) continue;
  const cityPart = token.slice(0, sepIdx);
  const distPart = token.slice(sepIdx + 3);
  const isKota = /\(kota\)/i.test(distPart);
  const key = `${normGeoKey(cityPart)}|${normGeoKey(distPart)}|${isKota ? 'kota' : 'kab'}`;
  if (!NORMALIZED_CATALOG_INDEX.has(key)) {
    NORMALIZED_CATALOG_INDEX.set(key, { token, coords });
  }
  const looseKey = `${normGeoKey(cityPart)}|${normGeoKey(distPart)}`;
  if (!NORMALIZED_CATALOG_INDEX.has(looseKey)) {
    NORMALIZED_CATALOG_INDEX.set(looseKey, { token, coords });
  }
}

const NORMALIZED_EJ_INDEX = new Map();
const EJ_DISTRICT_ONLY_INDEX = new Map();
for (const [rawKey, coords] of Object.entries(EAST_JAVA_DISTRICT_COORDS)) {
  const [cityPart = '', distPart = ''] = rawKey.split('|');
  const normCity = normGeoKey(cityPart);
  const normDist = normGeoKey(distPart);
  if (!normDist) continue;
  const fullKey = `${normCity}|${normDist}`;
  if (!NORMALIZED_EJ_INDEX.has(fullKey)) {
    NORMALIZED_EJ_INDEX.set(fullKey, coords);
  }
  if (!EJ_DISTRICT_ONLY_INDEX.has(normDist)) {
    EJ_DISTRICT_ONLY_INDEX.set(normDist, []);
  }
  EJ_DISTRICT_ONLY_INDEX.get(normDist).push({ city: cityPart, district: distPart, coords });
}

const NORMALIZED_CITY_INDEX = new Map(
  Object.entries(CITY_CENTER_COORDS).map(([city, coords]) => [normGeoKey(city), coords])
);

export function resolveLeadDistrictLocation(lead = {}) {
  const exp = lead?.experience_details && typeof lead.experience_details === 'object'
    ? lead.experience_details
    : {};
  let rawCity = cleanTokenPart(lead.city || exp.city || exp.kota || exp.kabupaten || '');
  let rawDistrict = cleanTokenPart(lead.district || exp.district || exp.kecamatan || '');

  // Handle "City - District" combined strings if stored in district alone
  if (!rawCity && rawDistrict.includes(' - ')) {
    const [cPart, ...dRest] = rawDistrict.split(' - ');
    rawCity = cleanTokenPart(cPart);
    rawDistrict = cleanTokenPart(dRest.join(' - '));
  } else if (rawDistrict.includes(' - ') && rawCity && rawDistrict.toLowerCase().startsWith(`${rawCity.toLowerCase()} - `)) {
    rawDistrict = cleanTokenPart(rawDistrict.slice(rawCity.length + 3));
  }

  const isCustomArea = /^area\s*lain$/i.test(rawCity);
  const effectiveCity = isCustomArea ? '' : rawCity;

  // Handle comma-separated free text in Area lain like "Nganjuk, Kertosono" or "Kertosono - Nganjuk"
  let parsedCity = effectiveCity;
  let parsedDistrict = rawDistrict;
  if (isCustomArea && rawDistrict.includes(',')) {
    const parts = rawDistrict.split(',').map(cleanTokenPart).filter(Boolean);
    if (parts.length >= 2) {
      parsedDistrict = parts[0];
      parsedCity = parts[1];
    }
  }

  const displayLabel = [parsedDistrict || rawDistrict, parsedCity || (isCustomArea ? 'Area lain' : '')]
    .filter(Boolean)
    .join(', ');

  const districtKey = [
    normGeoKey(parsedCity || rawCity || 'unknown'),
    normGeoKey(parsedDistrict || rawDistrict || 'unknown')
  ].join('|');

  const geocodeQuery = [parsedDistrict || rawDistrict, parsedCity, 'Indonesia']
    .filter(Boolean)
    .join(', ');

  return {
    city: parsedCity,
    rawCity,
    district: parsedDistrict || rawDistrict,
    isCustomArea,
    displayLabel: displayLabel || 'Lokasi belum diisi',
    token: parsedCity && (parsedDistrict || rawDistrict) ? `${parsedCity} - ${parsedDistrict || rawDistrict}` : (parsedDistrict || rawDistrict || rawCity),
    districtKey,
    geocodeQuery
  };
}

export function lookupStaticDistrictCoord(city = '', district = '') {
  const cleanCity = cleanTokenPart(city);
  const cleanDist = cleanTokenPart(district);
  if (!cleanCity && !cleanDist) return null;

  const directToken = cleanCity && cleanDist ? `${cleanCity} - ${cleanDist}` : '';
  if (directToken && DISTRICT_COORDS_BY_TOKEN[directToken]) {
    const [lat, lng] = DISTRICT_COORDS_BY_TOKEN[directToken];
    return { lat, lng, precision: 'district', matchedLabel: directToken };
  }

  const nCity = normGeoKey(cleanCity);
  const nDist = normGeoKey(cleanDist);
  const isKota = /\(kota\)/i.test(cleanDist);

  if (nCity && nDist) {
    const exactTyped = NORMALIZED_CATALOG_INDEX.get(`${nCity}|${nDist}|${isKota ? 'kota' : 'kab'}`)
      || NORMALIZED_CATALOG_INDEX.get(`${nCity}|${nDist}`);
    if (exactTyped) {
      return {
        lat: exactTyped.coords[0],
        lng: exactTyped.coords[1],
        precision: 'district',
        matchedLabel: exactTyped.token
      };
    }

    const ejMatch = NORMALIZED_EJ_INDEX.get(`${nCity}|${nDist}`);
    if (ejMatch) {
      return {
        lat: ejMatch[0],
        lng: ejMatch[1],
        precision: 'district',
        matchedLabel: `${cleanCity} - ${cleanDist}`
      };
    }
  }

  // Common spelling variants across Pasuruan/Mojokerto/Malang
  const aliasDist = nDist === 'gedeg' ? 'gedek'
    : nDist === 'sumbermanjingwetan' ? 'sumbermanjing'
    : nDist;
  if (nCity && aliasDist !== nDist) {
    const ejAlias = NORMALIZED_EJ_INDEX.get(`${nCity}|${aliasDist}`);
    if (ejAlias) {
      return {
        lat: ejAlias[0],
        lng: ejAlias[1],
        precision: 'district',
        matchedLabel: `${cleanCity} - ${cleanDist}`
      };
    }
  }

  // If city is omitted (e.g., Area lain -> "Pandaan" or "Krian"), match unique East Java district
  if (!nCity && nDist) {
    const hits = EJ_DISTRICT_ONLY_INDEX.get(nDist) || [];
    if (hits.length === 1) {
      return {
        lat: hits[0].coords[0],
        lng: hits[0].coords[1],
        precision: 'district',
        matchedLabel: `${hits[0].city} - ${hits[0].district}`
      };
    }
  }

  // City-level fallback if district is custom/unknown inside a known city
  if (nCity && NORMALIZED_CITY_INDEX.has(nCity)) {
    const coords = NORMALIZED_CITY_INDEX.get(nCity);
    return {
      lat: coords[0],
      lng: coords[1],
      precision: 'city_fallback',
      matchedLabel: cleanCity
    };
  }

  return null;
}

/**
 * Arranges N leads sharing the same kecamatan side-by-side ("jejer-jejer")
 * in a centered horizontal row (wrapping cleanly into multi-row grid if > maxPerRow).
 */
export function computeJejerPinCoordinates(baseLat, baseLng, index = 0, total = 1, options = {}) {
  const lat0 = Number(baseLat);
  const lng0 = Number(baseLng);
  if (!Number.isFinite(lat0) || !Number.isFinite(lng0)) return null;
  const count = Math.max(1, Number(total) || 1);
  const idx = Math.max(0, Math.min(count - 1, Number(index) || 0));
  if (count === 1) {
    return { lat: lat0, lng: lng0, row: 0, col: 0 };
  }

  const maxPerRow = Math.max(2, Number(options.maxPerRow) || 5);
  const lngStep = Number.isFinite(Number(options.lngStep)) ? Number(options.lngStep) : 0.0026;
  const latStep = Number.isFinite(Number(options.latStep)) ? Number(options.latStep) : 0.0024;

  const cols = Math.min(count, maxPerRow);
  const totalRows = Math.ceil(count / cols);
  const row = Math.floor(idx / cols);
  const col = idx % cols;
  const itemsInThisRow = row === totalRows - 1 ? count - row * cols : cols;

  const lngOffset = (col - (itemsInThisRow - 1) / 2) * lngStep;
  const latOffset = ((totalRows - 1) / 2 - row) * latStep;

  return {
    lat: Math.round((lat0 + latOffset) * 1e6) / 1e6,
    lng: Math.round((lng0 + lngOffset) * 1e6) / 1e6,
    row,
    col
  };
}

export const DEFAULT_PERMANENT_MAP_PINS = [
  {
    id: 'kantor-pasuruan',
    name: 'Kantor Pasuruan',
    lat: -7.622228,
    lng: 112.709341,
    active: true
  },
  {
    id: 'kantor-surabaya',
    name: 'Kantor Surabaya',
    lat: -7.295438,
    lng: 112.706691,
    active: true
  }
];

export function parseGeoCoord(raw) {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).trim().replace(/\s+/g, '').replace(',', '.');
  if (!cleaned || !/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return Math.round(num * 1e6) / 1e6;
}

export function formatGeoCoordInput(value) {
  const num = parseGeoCoord(value);
  return num === null ? '' : String(num);
}

export function normalizePermanentMapPins(rawList = []) {
  if (!Array.isArray(rawList)) return [];
  const seenIds = new Set();
  const out = [];
  rawList.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return;
    const name = cleanTokenPart(raw.name || raw.label || '');
    const lat = parseGeoCoord(raw.lat ?? raw.lintang);
    const lng = parseGeoCoord(raw.lng ?? raw.lon ?? raw.bujur);
    if (!name || lat === null || lng === null) return;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return;

    const baseId = String(raw.id || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      || `pin-${idx + 1}`;
    let id = baseId;
    let suffix = 2;
    while (seenIds.has(id)) {
      id = `${baseId}-${suffix++}`;
    }
    seenIds.add(id);
    out.push({
      id,
      name,
      lat,
      lng,
      active: raw.active !== false
    });
  });
  return out;
}

export function resolvePermanentMapPins(storedValue) {
  if (storedValue === undefined || storedValue === null) {
    return DEFAULT_PERMANENT_MAP_PINS.map(pin => ({ ...pin }));
  }
  return normalizePermanentMapPins(storedValue);
}

export function formatLeadPinName(fullName = '', maxChars = 16) {
  const clean = cleanTokenPart(fullName);
  if (!clean) return 'Kandidat';
  if (clean.length <= maxChars) return clean;
  const parts = clean.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    const firstTwo = `${parts[0]} ${parts[1]}`;
    if (firstTwo.length <= maxChars) return firstTwo;
    const shortSecond = `${parts[0]} ${parts[1][0]}.`;
    if (shortSecond.length <= maxChars) return shortSecond;
  }
  return `${clean.slice(0, Math.max(4, maxChars - 1)).trimEnd()}…`;
}

export function computeJejerPixelOffset(index = 0, total = 1, options = {}) {
  const count = Math.max(1, Number(total) || 1);
  const idx = Math.max(0, Math.min(count - 1, Number(index) || 0));
  if (count === 1) return { dx: 0, dy: 0, row: 0, col: 0 };

  const maxPerRow = Math.max(2, Number(options.maxPerRow) || 5);
  const stepX = Number.isFinite(Number(options.stepX)) ? Number(options.stepX) : 34;
  const stepY = Number.isFinite(Number(options.stepY)) ? Number(options.stepY) : 42;

  const cols = Math.min(count, maxPerRow);
  const totalRows = Math.ceil(count / cols);
  const row = Math.floor(idx / cols);
  const col = idx % cols;
  const itemsInThisRow = row === totalRows - 1 ? count - row * cols : cols;

  return {
    dx: Math.round((col - (itemsInThisRow - 1) / 2) * stepX),
    dy: Math.round((row - (totalRows - 1) / 2) * stepY),
    row,
    col
  };
}

function estimatePinLabelWidth(label = '', maxPinWidth = 108, minPinWidth = 64) {
  const len = String(label || '').trim().length;
  return Math.min(maxPinWidth, Math.max(minPinWidth, Math.round(len * 6.4 + 22)));
}

function rectsOverlap(a, b, pad = 4) {
  return !(
    a.right + pad <= b.left ||
    a.left >= b.right + pad ||
    a.bottom + pad <= b.top ||
    a.top >= b.bottom + pad
  );
}

/**
 * Computes screen-space pixel offsets around each cluster anchor for named pins
 * so jejer-jejer pins inside a kecamatan AND nearby clusters / permanent office pins
 * stay cleanly separated with zero bounding-box collisions.
 */
export function resolveLeadClusterScreenPlacements({
  fixedPins = [],
  clusters = [],
  zoom = 10,
  maxPinWidth = 112,
  pinHeight = 28,
  stepX = 116,
  stepY = 34
} = {}) {
  const occupied = (fixedPins || []).map(pin => {
    const w = estimatePinLabelWidth(pin?.name || '', 156, 94) + 18;
    const h = 30;
    const x = Number(pin?.x) || 0;
    const y = Number(pin?.y) || 0;
    return { left: x - w / 2, right: x + w / 2, top: y - h, bottom: y };
  });

  const sortedClusters = [...(clusters || [])].sort((a, b) => (a.y - b.y) || (a.x - b.x));
  const placementsByClusterKey = {};

  const candidateNudges = [[0, 0]];
  for (const r of [24, 46, 68, 92, 118]) {
    candidateNudges.push(
      [0, r],
      [0, -r],
      [r, 0],
      [-r, 0],
      [Math.round(r * 0.85), Math.round(r * 0.7)],
      [-Math.round(r * 0.85), Math.round(r * 0.7)],
      [Math.round(r * 0.85), -Math.round(r * 0.7)],
      [-Math.round(r * 0.85), -Math.round(r * 0.7)]
    );
  }

  for (const cluster of sortedClusters) {
    const items = Array.isArray(cluster.items) ? cluster.items : [];
    const total = items.length;
    const cx = Number(cluster.x) || 0;
    const cy = Number(cluster.y) || 0;
    const maxPerRow = total <= 3
      ? Math.max(2, total)
      : (zoom >= 12 ? Math.min(total, 4) : 2);

    const baseBoxes = items.map((item, idx) => {
      const { dx, dy } = computeJejerPixelOffset(idx, total, { maxPerRow, stepX, stepY });
      const w = estimatePinLabelWidth(item?.label || item?.name || '', maxPinWidth, 62);
      return {
        dx,
        dy,
        w,
        h: pinHeight
      };
    });

    let chosenShift = [0, 0];
    let chosenRects = null;

    for (const [ox, oy] of candidateNudges) {
      const shiftedRects = baseBoxes.map(b => {
        const px = cx + b.dx + ox;
        const py = cy + b.dy + oy;
        return {
          left: px - b.w / 2,
          right: px + b.w / 2,
          top: py - b.h,
          bottom: py
        };
      });
      const collides = shiftedRects.some(r => occupied.some(occ => rectsOverlap(r, occ, 4)));
      if (!collides) {
        chosenShift = [ox, oy];
        chosenRects = shiftedRects;
        break;
      }
    }

    if (!chosenRects) {
      chosenRects = baseBoxes.map(b => {
        const px = cx + b.dx;
        const py = cy + b.dy;
        return { left: px - b.w / 2, right: px + b.w / 2, top: py - b.h, bottom: py };
      });
    }

    for (const rect of chosenRects) {
      occupied.push(rect);
    }

    placementsByClusterKey[cluster.districtKey] = baseBoxes.map(b => ({
      dx: b.dx + chosenShift[0],
      dy: b.dy + chosenShift[1]
    }));
  }

  return { placementsByClusterKey };
}

export function getLeadPinTone(unified = {}, scoreDisplay = {}, lead = {}) {
  const scoring = scoreDisplay?.scoring;
  if (scoring && typeof scoring === 'object' && typeof scoring.recommended === 'boolean') {
    return scoring.recommended
      ? { tone: 'green', hex: '#15803d', label: 'Qualified' }
      : { tone: 'gold', hex: '#b45309', label: 'Below Min' };
  }

  const storedScoring = lead?.experience_details?._scoring;
  if (storedScoring && typeof storedScoring === 'object' && typeof storedScoring.recommended === 'boolean') {
    return storedScoring.recommended
      ? { tone: 'green', hex: '#15803d', label: 'Qualified' }
      : { tone: 'gold', hex: '#b45309', label: 'Below Min' };
  }

  const rec = String(lead?.recommendation || '').trim().toLowerCase();
  const unifiedLabel = String(unified?.label || '').trim().toLowerCase();
  const hasPosRec = /\brecomm?ended\b/.test(unifiedLabel);
  const hasNegRec = /\bnot recomm?ended\b/.test(unifiedLabel);
  const isRecommended = rec === 'recommended'
    || rec === 'recomended'
    || rec === 'direkomendasikan'
    || (hasPosRec && !hasNegRec);

  if (isRecommended) {
    return { tone: 'green', hex: '#15803d', label: 'Qualified' };
  }
  return { tone: 'gold', hex: '#b45309', label: 'Below Min' };
}

export function filterLeadMapEntries(entries = [], filters = {}) {
  const q = String(filters.query || '').trim().toLowerCase();
  const posFilter = String(filters.position || '').trim().toLowerCase();
  const cityFilter = String(filters.city || '').trim().toLowerCase();
  const rawToneFilter = String(filters.tone || '').trim().toLowerCase();
  const toneFilter = rawToneFilter === 'qualified'
    ? 'green'
    : (rawToneFilter === 'below_min' || rawToneFilter === 'below min' || rawToneFilter === 'bellow min'
      ? 'gold'
      : rawToneFilter);

  return (entries || []).filter(entry => {
    const row = entry?.row || {};
    const loc = resolveLeadDistrictLocation(row);
    const pinTone = getLeadPinTone(entry.unified, entry.scoreDisplay, row);

    if (posFilter && String(row.position || '').trim().toLowerCase() !== posFilter) return false;
    if (cityFilter) {
      const targetCity = (loc.city || loc.rawCity || '').toLowerCase();
      if (targetCity !== cityFilter) return false;
    }
    if (toneFilter && pinTone.tone !== toneFilter) return false;
    if (q) {
      const hay = `${entry.searchText || ''} ${loc.displayLabel} ${loc.city} ${loc.district}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function buildLeadMapDataset(entries = [], customCoordCache = {}) {
  const groupsMap = new Map();
  const unmappedLeads = [];
  const unresolvedQueriesMap = new Map();

  for (const entry of (entries || [])) {
    const row = entry?.row || {};
    const location = resolveLeadDistrictLocation(row);
    const customHit = customCoordCache?.[location.districtKey] || null;
    const staticHit = (!location.district && !location.city)
      ? null
      : lookupStaticDistrictCoord(location.city, location.district);

    const coord = customHit && Number.isFinite(Number(customHit.lat)) && Number.isFinite(Number(customHit.lng))
      ? {
          lat: Number(customHit.lat),
          lng: Number(customHit.lng),
          precision: customHit.precision || 'geocoded',
          matchedLabel: location.displayLabel
        }
      : staticHit;

    if (!coord) {
      unmappedLeads.push({ entry, location });
      if (location.district && !unresolvedQueriesMap.has(location.districtKey)) {
        unresolvedQueriesMap.set(location.districtKey, {
          districtKey: location.districtKey,
          query: location.geocodeQuery
        });
      }
      continue;
    }

    const clusterKey = coord.precision === 'city_fallback'
      ? `city|${normGeoKey(location.city || location.rawCity)}|${normGeoKey(location.district || 'other')}`
      : location.districtKey;

    if (!groupsMap.has(clusterKey)) {
      groupsMap.set(clusterKey, {
        districtKey: clusterKey,
        rawDistrictKey: location.districtKey,
        label: location.displayLabel || coord.matchedLabel,
        city: location.city || location.rawCity || '-',
        district: location.district || '-',
        lat: coord.lat,
        lng: coord.lng,
        precision: coord.precision,
        items: []
      });
    }
    groupsMap.get(clusterKey).items.push({ entry, location });
  }

  const mappedLeads = [];
  const districtClusters = [];

  for (const cluster of groupsMap.values()) {
    const total = cluster.items.length;
    let qualifiedCount = 0;

    const positionedItems = cluster.items.map((item, idx) => {
      const pos = computeJejerPinCoordinates(cluster.lat, cluster.lng, idx, total);
      const pinTone = getLeadPinTone(item.entry.unified, item.entry.scoreDisplay, item.entry.row);
      if (pinTone.tone === 'green') qualifiedCount += 1;
      const positioned = {
        ...item,
        lat: pos.lat,
        lng: pos.lng,
        baseLat: cluster.lat,
        baseLng: cluster.lng,
        precision: cluster.precision,
        districtKey: cluster.districtKey,
        districtIndex: idx,
        districtTotal: total,
        pinTone
      };
      mappedLeads.push(positioned);
      return positioned;
    });

    districtClusters.push({
      districtKey: cluster.districtKey,
      label: cluster.label,
      city: cluster.city,
      district: cluster.district,
      lat: cluster.lat,
      lng: cluster.lng,
      precision: cluster.precision,
      count: total,
      qualifiedCount,
      items: positionedItems
    });
  }

  districtClusters.sort((a, b) => (b.count - a.count) || a.label.localeCompare(b.label, 'id'));

  return {
    mappedLeads,
    unmappedLeads,
    districtClusters,
    unresolvedQueries: [...unresolvedQueriesMap.values()]
  };
}
