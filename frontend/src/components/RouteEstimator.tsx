import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Car, Clock, ArrowsDownUp, Mountains as Mountain, Info, MapPin, Circle, NavigationArrow, CircleNotch as Loader2, MagnifyingGlass } from '@phosphor-icons/react';
import api from '@/lib/api';
import { nearestAreaLabel } from '@/lib/hostQuickFill';
import { Box, Button, IconButton, Option, Status } from '@/components/ag';

export interface RouteDetail {
  distanceKm: number;
  durationHours: number;
  minFare: number;
  maxFare: number;
  hatchbackFare: number;
  suvFare: number;
  routeNote: string;
  /** Null for a trip the server worked out from the map rather than the checked table. */
  terrainDifficulty: 'Easy Plain' | 'Moderate Hill' | 'Winding Mountain' | 'Steep Ascent' | null;
  /** table: a checked route; road: OSRM road distance + fare curve; approx: straight line × hill factor. */
  source?: 'table' | 'road' | 'approx';
  /** Drivers who run this trip or work near its pickup. */
  driverCount?: number;
  /** Drivers' own per-trip prices for this route (server-matched), or null when none list it. */
  driverFares?: { min: number; max: number; count: number } | null;
}

const HUBS = [
  'Bagdogra Airport (IXB)',
  'NJP Railway Station',
  'Siliguri Junction (Tenzing Norgay Stand)',
  'Darjeeling Town (Chowk Bazaar / Clubside)',
  'Ghum Junction & Monastery',
  'Kalimpong Motor Stand',
  'Kurseong Motor Stand',
  'Mirik Lake & Simana Border',
];

/** Where each hub is (backend lib/places.ts; Darjeeling town = Chowk Bazaar). Keep the two in step. */
const HUB_POINT: Record<string, { lat: number; lng: number }> = {
  'Bagdogra Airport (IXB)': { lat: 26.6812, lng: 88.3286 },
  'NJP Railway Station': { lat: 26.6833, lng: 88.4429 },
  'Siliguri Junction (Tenzing Norgay Stand)': { lat: 26.7271, lng: 88.3953 },
  'Darjeeling Town (Chowk Bazaar / Clubside)': { lat: 27.0445, lng: 88.2635 },
  'Ghum Junction & Monastery': { lat: 27.0087, lng: 88.253 },
  'Kalimpong Motor Stand': { lat: 27.0594, lng: 88.4695 },
  'Kurseong Motor Stand': { lat: 26.88, lng: 88.279 },
  'Mirik Lake & Simana Border': { lat: 26.887, lng: 88.187 },
};

/** What the fields show for each hub. */
const HUB_SHORT: Record<string, string> = {
  'Bagdogra Airport (IXB)': 'ui.routeEstimator.hub.bagdogra',
  'NJP Railway Station': 'ui.routeEstimator.hub.njp',
  'Siliguri Junction (Tenzing Norgay Stand)': 'ui.routeEstimator.hub.siliguri',
  'Darjeeling Town (Chowk Bazaar / Clubside)': 'ui.routeEstimator.hub.darjeeling',
  'Ghum Junction & Monastery': 'ui.routeEstimator.hub.ghum',
  'Kalimpong Motor Stand': 'ui.routeEstimator.hub.kalimpong',
  'Kurseong Motor Stand': 'ui.routeEstimator.hub.kurseong',
  'Mirik Lake & Simana Border': 'ui.routeEstimator.hub.mirik',
};

const ROUTE_DATA: Record<string, Omit<RouteDetail, 'driverCount' | 'driverFares' | 'source'>> = {
  // Bagdogra Airport (IXB)
  'Bagdogra Airport (IXB)->Darjeeling Town (Chowk Bazaar / Clubside)': { distanceKm: 68, durationHours: 3.0, minFare: 2800, maxFare: 4500, hatchbackFare: 2800, suvFare: 4200, routeNote: 'Scenic climb via Rohini Road & Ghum Hill Pass', terrainDifficulty: 'Winding Mountain' },
  'Bagdogra Airport (IXB)->Ghum Junction & Monastery': { distanceKm: 62, durationHours: 2.7, minFare: 2600, maxFare: 4200, hatchbackFare: 2600, suvFare: 4000, routeNote: 'Direct climb to highest railway elevation (2,258m)', terrainDifficulty: 'Winding Mountain' },
  'Bagdogra Airport (IXB)->Kalimpong Motor Stand': { distanceKm: 76, durationHours: 2.8, minFare: 2900, maxFare: 4800, hatchbackFare: 2900, suvFare: 4400, routeNote: 'River Teesta highway via Sevoke Coronation Bridge', terrainDifficulty: 'Moderate Hill' },
  'Bagdogra Airport (IXB)->Kurseong Motor Stand': { distanceKm: 42, durationHours: 1.8, minFare: 2200, maxFare: 4000, hatchbackFare: 2200, suvFare: 3600, routeNote: 'Direct climb via Pankhabari / Rohini Road', terrainDifficulty: 'Steep Ascent' },
  'Bagdogra Airport (IXB)->Mirik Lake & Simana Border': { distanceKm: 53, durationHours: 2.2, minFare: 2400, maxFare: 4200, hatchbackFare: 2400, suvFare: 3800, routeNote: 'Smooth Tea Garden highway via Dudhia & Mirik Lake', terrainDifficulty: 'Moderate Hill' },
  'Bagdogra Airport (IXB)->NJP Railway Station': { distanceKm: 16, durationHours: 0.6, minFare: 800, maxFare: 1400, hatchbackFare: 800, suvFare: 1300, routeNote: 'Bypass Highway via Fulbari / Mahananda', terrainDifficulty: 'Easy Plain' },
  'Bagdogra Airport (IXB)->Siliguri Junction (Tenzing Norgay Stand)': { distanceKm: 14, durationHours: 0.5, minFare: 700, maxFare: 1200, hatchbackFare: 700, suvFare: 1100, routeNote: 'City Corridor via Matigara & Hill Cart Road', terrainDifficulty: 'Easy Plain' },

  // NJP Railway Station
  'NJP Railway Station->Darjeeling Town (Chowk Bazaar / Clubside)': { distanceKm: 71, durationHours: 3.2, minFare: 2800, maxFare: 4600, hatchbackFare: 2800, suvFare: 4300, routeNote: 'Parallels historic DHR Toy Train tracks via Sonada', terrainDifficulty: 'Winding Mountain' },
  'NJP Railway Station->Ghum Junction & Monastery': { distanceKm: 65, durationHours: 2.9, minFare: 2700, maxFare: 4400, hatchbackFare: 2700, suvFare: 4100, routeNote: 'Hill Cart Road climb via Kurseong & Sonada', terrainDifficulty: 'Winding Mountain' },
  'NJP Railway Station->Kalimpong Motor Stand': { distanceKm: 73, durationHours: 2.8, minFare: 2800, maxFare: 4800, hatchbackFare: 2800, suvFare: 4400, routeNote: 'Teesta Valley highway via Sevoke Forest Sanctuary', terrainDifficulty: 'Moderate Hill' },
  'NJP Railway Station->Kurseong Motor Stand': { distanceKm: 45, durationHours: 2.0, minFare: 2200, maxFare: 4200, hatchbackFare: 2200, suvFare: 3700, routeNote: 'Giddapahar Pine forest bypass', terrainDifficulty: 'Steep Ascent' },
  'NJP Railway Station->Mirik Lake & Simana Border': { distanceKm: 56, durationHours: 2.2, minFare: 2500, maxFare: 4500, hatchbackFare: 2500, suvFare: 3900, routeNote: 'Tea estate route via Simana Viewpoint', terrainDifficulty: 'Moderate Hill' },
  'NJP Railway Station->Siliguri Junction (Tenzing Norgay Stand)': { distanceKm: 8, durationHours: 0.3, minFare: 400, maxFare: 800, hatchbackFare: 400, suvFare: 700, routeNote: 'City arterial route along Hill Cart Road', terrainDifficulty: 'Easy Plain' },

  // Siliguri Junction (Tenzing Norgay Stand)
  'Siliguri Junction (Tenzing Norgay Stand)->Darjeeling Town (Chowk Bazaar / Clubside)': { distanceKm: 62, durationHours: 2.5, minFare: 2500, maxFare: 4200, hatchbackFare: 2500, suvFare: 3900, routeNote: 'Hill Cart Road via Sukna Forest & Tindharia', terrainDifficulty: 'Winding Mountain' },
  'Siliguri Junction (Tenzing Norgay Stand)->Ghum Junction & Monastery': { distanceKm: 55, durationHours: 2.3, minFare: 2400, maxFare: 4000, hatchbackFare: 2400, suvFare: 3700, routeNote: 'Hill Cart Road climb to Ghum Monastery (2,258m)', terrainDifficulty: 'Winding Mountain' },
  'Siliguri Junction (Tenzing Norgay Stand)->Kalimpong Motor Stand': { distanceKm: 65, durationHours: 2.4, minFare: 2600, maxFare: 4300, hatchbackFare: 2600, suvFare: 4000, routeNote: 'Coronation Bridge & NH10 Teesta Corridor', terrainDifficulty: 'Moderate Hill' },
  'Siliguri Junction (Tenzing Norgay Stand)->Kurseong Motor Stand': { distanceKm: 36, durationHours: 1.5, minFare: 1900, maxFare: 3500, hatchbackFare: 1900, suvFare: 3200, routeNote: 'Direct Hill Cart Road climb', terrainDifficulty: 'Steep Ascent' },
  'Siliguri Junction (Tenzing Norgay Stand)->Mirik Lake & Simana Border': { distanceKm: 46, durationHours: 1.8, minFare: 2100, maxFare: 3800, hatchbackFare: 2100, suvFare: 3400, routeNote: 'Dudhia River bridge & Mechi Valley route', terrainDifficulty: 'Moderate Hill' },

  // Darjeeling & Ghum
  'Darjeeling Town (Chowk Bazaar / Clubside)->Ghum Junction & Monastery': { distanceKm: 7, durationHours: 0.3, minFare: 400, maxFare: 800, hatchbackFare: 400, suvFare: 700, routeNote: 'Local ridge road via Batasia Loop', terrainDifficulty: 'Moderate Hill' },
  'Darjeeling Town (Chowk Bazaar / Clubside)->Kalimpong Motor Stand': { distanceKm: 50, durationHours: 2.2, minFare: 2500, maxFare: 4200, hatchbackFare: 2500, suvFare: 3800, routeNote: 'Peshok Tea Garden viewpoint & Teesta Confluence', terrainDifficulty: 'Winding Mountain' },
  'Darjeeling Town (Chowk Bazaar / Clubside)->Kurseong Motor Stand': { distanceKm: 31, durationHours: 1.3, minFare: 1800, maxFare: 3400, hatchbackFare: 1800, suvFare: 3000, routeNote: 'Hill Cart Road via Batasia Loop & Ghum', terrainDifficulty: 'Moderate Hill' },
  'Darjeeling Town (Chowk Bazaar / Clubside)->Mirik Lake & Simana Border': { distanceKm: 49, durationHours: 2.1, minFare: 2300, maxFare: 4000, hatchbackFare: 2300, suvFare: 3600, routeNote: 'Indo-Nepal border road via Pashupati Market', terrainDifficulty: 'Winding Mountain' },
  'Ghum Junction & Monastery->Kalimpong Motor Stand': { distanceKm: 52, durationHours: 2.1, minFare: 2400, maxFare: 4100, hatchbackFare: 2400, suvFare: 3700, routeNote: 'Peshok Road via 6th Mile & Teesta Bridge', terrainDifficulty: 'Winding Mountain' },
  'Ghum Junction & Monastery->Kurseong Motor Stand': { distanceKm: 24, durationHours: 1.0, minFare: 1400, maxFare: 2600, hatchbackFare: 1400, suvFare: 2400, routeNote: 'Highland ridge road via Sonada & Hope Town', terrainDifficulty: 'Moderate Hill' },
  'Ghum Junction & Monastery->Mirik Lake & Simana Border': { distanceKm: 42, durationHours: 1.8, minFare: 2000, maxFare: 3600, hatchbackFare: 2000, suvFare: 3300, routeNote: 'Scenic pine forest highway via Jorepokhri & Simana', terrainDifficulty: 'Winding Mountain' },

  // Kalimpong, Kurseong, Mirik
  'Kalimpong Motor Stand->Kurseong Motor Stand': { distanceKm: 68, durationHours: 2.5, minFare: 2600, maxFare: 4300, hatchbackFare: 2600, suvFare: 3900, routeNote: 'Teesta Valley & Ghum Junction bypass', terrainDifficulty: 'Winding Mountain' },
  'Kalimpong Motor Stand->Mirik Lake & Simana Border': { distanceKm: 88, durationHours: 3.2, minFare: 3200, maxFare: 5000, hatchbackFare: 3200, suvFare: 4600, routeNote: 'Long scenic ridge highway via Peshok', terrainDifficulty: 'Winding Mountain' },
  'Kurseong Motor Stand->Mirik Lake & Simana Border': { distanceKm: 34, durationHours: 1.3, minFare: 1800, maxFare: 3300, hatchbackFare: 1800, suvFare: 3000, routeNote: 'Pine forests & Tea estates scenic road', terrainDifficulty: 'Moderate Hill' },
};

// Route notes and terrain names are shown to the traveller, so each English text maps to a
// translation key. The server's /routes/estimate answer carries the same English notes.
const NOTE_KEYS: Record<string, string> = {
  'Scenic climb via Rohini Road & Ghum Hill Pass': 'ui.routeEstimator.notes.bagdogra_darjeeling',
  'Direct climb to highest railway elevation (2,258m)': 'ui.routeEstimator.notes.bagdogra_ghum',
  'River Teesta highway via Sevoke Coronation Bridge': 'ui.routeEstimator.notes.bagdogra_kalimpong',
  'Direct climb via Pankhabari / Rohini Road': 'ui.routeEstimator.notes.bagdogra_kurseong',
  'Smooth Tea Garden highway via Dudhia & Mirik Lake': 'ui.routeEstimator.notes.bagdogra_mirik',
  'Bypass Highway via Fulbari / Mahananda': 'ui.routeEstimator.notes.bagdogra_njp',
  'City Corridor via Matigara & Hill Cart Road': 'ui.routeEstimator.notes.bagdogra_siliguri',
  'Parallels historic DHR Toy Train tracks via Sonada': 'ui.routeEstimator.notes.njp_darjeeling',
  'Hill Cart Road climb via Kurseong & Sonada': 'ui.routeEstimator.notes.njp_ghum',
  'Teesta Valley highway via Sevoke Forest Sanctuary': 'ui.routeEstimator.notes.njp_kalimpong',
  'Giddapahar Pine forest bypass': 'ui.routeEstimator.notes.njp_kurseong',
  'Tea estate route via Simana Viewpoint': 'ui.routeEstimator.notes.njp_mirik',
  'City arterial route along Hill Cart Road': 'ui.routeEstimator.notes.njp_siliguri',
  'Hill Cart Road via Sukna Forest & Tindharia': 'ui.routeEstimator.notes.siliguri_darjeeling',
  'Hill Cart Road climb to Ghum Monastery (2,258m)': 'ui.routeEstimator.notes.siliguri_ghum',
  'Coronation Bridge & NH10 Teesta Corridor': 'ui.routeEstimator.notes.siliguri_kalimpong',
  'Direct Hill Cart Road climb': 'ui.routeEstimator.notes.siliguri_kurseong',
  'Dudhia River bridge & Mechi Valley route': 'ui.routeEstimator.notes.siliguri_mirik',
  'Local ridge road via Batasia Loop': 'ui.routeEstimator.notes.darjeeling_ghum',
  'Peshok Tea Garden viewpoint & Teesta Confluence': 'ui.routeEstimator.notes.darjeeling_kalimpong',
  'Hill Cart Road via Batasia Loop & Ghum': 'ui.routeEstimator.notes.darjeeling_kurseong',
  'Indo-Nepal border road via Pashupati Market': 'ui.routeEstimator.notes.darjeeling_mirik',
  'Peshok Road via 6th Mile & Teesta Bridge': 'ui.routeEstimator.notes.ghum_kalimpong',
  'Highland ridge road via Sonada & Hope Town': 'ui.routeEstimator.notes.ghum_kurseong',
  'Scenic pine forest highway via Jorepokhri & Simana': 'ui.routeEstimator.notes.ghum_mirik',
  'Teesta Valley & Ghum Junction bypass': 'ui.routeEstimator.notes.kalimpong_kurseong',
  'Long scenic ridge highway via Peshok': 'ui.routeEstimator.notes.kalimpong_mirik',
  'Pine forests & Tea estates scenic road': 'ui.routeEstimator.notes.kurseong_mirik',
  'Same pickup and drop location selected': 'ui.routeEstimator.notes.same_location',
  'Scenic mountain highway route': 'ui.routeEstimator.notes.default',
};

const TERRAIN_KEYS: Record<string, string> = {
  'Easy Plain': 'ui.routeEstimator.terrain.easy_plain',
  'Moderate Hill': 'ui.routeEstimator.terrain.moderate_hill',
  'Winding Mountain': 'ui.routeEstimator.terrain.winding_mountain',
  'Steep Ascent': 'ui.routeEstimator.terrain.steep_ascent',
};

function normalizeHub(s: string): string {
  const lower = s.toLowerCase();
  if (lower.includes('bagdogra')) return 'bagdogra';
  if (lower.includes('njp')) return 'njp';
  if (lower.includes('siliguri')) return 'siliguri';
  if (lower.includes('darjeeling')) return 'darjeeling';
  if (lower.includes('ghum')) return 'ghum';
  if (lower.includes('kalimpong')) return 'kalimpong';
  if (lower.includes('kurseong')) return 'kurseong';
  if (lower.includes('mirik')) return 'mirik';
  return lower;
}

function getRouteInfo(fromLoc: string, toLoc: string): RouteDetail {
  const normF = normalizeHub(fromLoc);
  const normT = normalizeHub(toLoc);

  if (normF === normT) {
    return {
      distanceKm: 0,
      durationHours: 0,
      minFare: 0,
      maxFare: 0,
      hatchbackFare: 0,
      suvFare: 0,
      routeNote: 'Same pickup and drop location selected',
      terrainDifficulty: 'Easy Plain',
      driverCount: 0,
    };
  }

  const matchedKey = Object.keys(ROUTE_DATA).find((k) => {
    const [kF, kT] = k.split('->');
    const normKF = normalizeHub(kF);
    const normKT = normalizeHub(kT);
    return (normKF === normF && normKT === normT) || (normKF === normT && normKT === normF);
  });

  const hit = matchedKey ? ROUTE_DATA[matchedKey] : null;
  // No driver count or driver prices here: only the server knows them (routes/routeEstimator.ts).
  if (hit) return { ...hit };

  return {
    distanceKm: 55,
    durationHours: 2.3,
    minFare: 2500,
    maxFare: 4200,
    hatchbackFare: 2500,
    suvFare: 3800,
    routeNote: 'Scenic mountain highway route',
    terrainDifficulty: 'Winding Mountain',
  };
}


/** One end of the trip: a hub of the checked table, a searched place, or the phone's position. */
type Place = { label: string; lat: number; lng: number; hub?: string; here?: boolean };

const hubPlace = (hub: string): Place => ({ label: hub, hub, ...HUB_POINT[hub] });
const START_FROM = hubPlace('Bagdogra Airport (IXB)');
const START_TO = hubPlace('Darjeeling Town (Chowk Bazaar / Clubside)');

interface SearchResult { display_name: string; lat: number; lon: number }

/**
 * A place field: the checked hubs at once, geocoder results as you type (the backend's
 * /geocode/search, as LocationPicker), and "Use my location" where `here` is set.
 */
function PlaceField({ label, icon, value, onPick, here, testId }: {
  label: string; icon: React.ReactNode; value: Place; onPick: (p: Place) => void; here?: boolean; testId: string;
}) {
  const { t } = useTranslation();
  const shown = value.hub ? t(HUB_SHORT[value.hub]) : value.label;
  const [query, setQuery] = useState(shown);
  const [editing, setEditing] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [msg, setMsg] = useState('');
  const [locating, setLocating] = useState(false);

  // A pick, or a swap, puts the place's name back in the box.
  useEffect(() => { if (!editing) setQuery(shown); }, [shown, editing]);

  const typed = editing ? query.trim() : '';
  // While the box still shows the picked place, every hub is offered, not just that one.
  const filter = typed && typed !== shown ? typed.toLowerCase() : '';
  const hubMatches = useMemo(
    () => HUBS.filter((h) => !filter || t(HUB_SHORT[h]).toLowerCase().includes(filter) || h.toLowerCase().includes(filter)),
    [filter, t],
  );

  // The map search runs on Enter (or the "Search for …" row), never per keystroke: this card is on
  // the home page, and the geocoder behind /geocode/search (OpenStreetMap Nominatim) allows about one
  // request a second for the whole app and asks for no search-as-you-type. The hubs filter as you type.
  const reqId = useRef(0);
  useEffect(() => {
    // Results and messages belong to the text they were searched for; new text drops them.
    reqId.current += 1;
    setResults([]);
    setMsg('');
    setSearching(false);
  }, [filter]);

  const canSearch = filter.length >= 3;
  const search = async () => {
    if (!canSearch || searching) return;
    const id = ++reqId.current;
    setSearching(true);
    setMsg('');
    try {
      const { data } = await api.get('/geocode/search', { params: { q: filter } });
      if (id !== reqId.current) return;
      setResults(data.results || []);
      if (!data.results?.length) setMsg(t('locationPicker.no_results'));
    } catch {
      if (id !== reqId.current) return;
      setResults([]);
      setMsg(t('locationPicker.search_failed'));
    } finally {
      if (id === reqId.current) setSearching(false);
    }
  };

  const pick = (p: Place) => { reqId.current += 1; onPick(p); setEditing(false); setResults([]); setSearching(false); };

  const useHere = () => {
    setMsg('');
    if (!navigator.geolocation) { setMsg(t('ob.quick.no_gps')); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude, longitude } = pos.coords;
        const near = nearestAreaLabel(latitude, longitude);
        // `here` marks a place with no name to search drivers by (none of ours within 15 km).
        pick({ label: near ?? t('ui.routeEstimator.my_location'), lat: latitude, lng: longitude, here: !near });
      },
      () => { setLocating(false); setMsg(t('ob.quick.no_gps')); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  };

  // Buttons in the list keep focus in the box (mousedown) so the list does not close under the tap.
  const row = 'w-full flex items-start gap-2 px-4 py-2.5 text-left text-sm text-[var(--ink-strong)] hover:bg-[var(--soft)]';
  const keep = { onMouseDown: (e: React.SyntheticEvent) => e.preventDefault(), onTouchStart: (e: React.SyntheticEvent) => e.preventDefault() };

  return (
    <div className="relative min-w-0">
      <span className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-[var(--r)]" aria-hidden="true">
        {locating || searching ? <Loader2 size={18} className="animate-spin text-[var(--ink-muted)]" /> : icon}
      </span>
      <input
        value={query}
        onChange={(e) => { setQuery(e.target.value); setEditing(true); }}
        onFocus={(e) => { setEditing(true); e.target.select(); }}
        onBlur={() => setTimeout(() => setEditing(false), 150)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }}
        enterKeyHint="search"
        placeholder={label}
        aria-label={label}
        data-testid={testId}
        className="ag-in !pl-12"
      />
      {editing && (here || canSearch || hubMatches.length > 0 || results.length > 0 || !!msg) && (
        <ul className="absolute z-30 mt-1 w-full max-h-72 overflow-y-auto rounded-[18px] border border-[var(--hairline)] bg-[var(--surface)] shadow-lg">
          {here && (
            <li>
              <button type="button" {...keep} onClick={useHere} className={row} data-testid={`${testId}-here`}>
                <NavigationArrow size={16} weight="fill" className="text-[var(--r)] flex-shrink-0 mt-0.5" />
                <span>{locating ? t('ob.quick.locating') : t('ui.routeEstimator.use_my_location')}</span>
              </button>
            </li>
          )}
          {hubMatches.length > 0 && <li className="ag-eyebrow px-4 pt-3 pb-1">{t('locationPicker.popular')}</li>}
          {hubMatches.map((h) => (
            <li key={h}>
              <button type="button" {...keep} onClick={() => pick(hubPlace(h))} className={row}>
                <Mountain size={16} className="text-[var(--r)] flex-shrink-0 mt-0.5" />
                <span className="line-clamp-2">{t(HUB_SHORT[h])}</span>
              </button>
            </li>
          ))}
          {canSearch && results.length === 0 && !msg && (
            <li className={hubMatches.length > 0 || here ? 'border-t border-[var(--hairline)]' : undefined}>
              <button type="button" {...keep} onClick={search} disabled={searching} className={row} data-testid={`${testId}-search`}>
                <MagnifyingGlass size={16} className="text-[var(--r)] flex-shrink-0 mt-0.5" />
                <span className="line-clamp-2">
                  {searching ? t('ui.routeEstimator.searching') : t('ui.routeEstimator.search_for', { q: query.trim() })}
                </span>
              </button>
            </li>
          )}
          {results.length > 0 && <li className="ag-eyebrow px-4 pt-3 pb-1 border-t border-[var(--hairline)]">{t('locationPicker.results')}</li>}
          {results.map((r, i) => (
            <li key={`${r.lat},${r.lon},${i}`}>
              <button type="button" {...keep} onClick={() => pick({ label: r.display_name.split(',').slice(0, 2).join(','), lat: r.lat, lng: r.lon })}
                className={row} data-testid={`${testId}-result-${i}`}>
                <MapPin size={16} className="text-[var(--r)] flex-shrink-0 mt-0.5" />
                <span className="line-clamp-2">{r.display_name}</span>
              </button>
            </li>
          ))}
          {msg && <li className="ag-small px-4 py-2.5">{msg}</li>}
        </ul>
      )}
      {!editing && msg && <p className="ag-err mt-1" role="alert">{msg}</p>}
    </div>
  );
}

export default function RouteEstimator() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [from, setFrom] = useState<Place>(START_FROM);
  const [to, setTo] = useState<Place>(START_TO);
  const [vehicleType, setVehicleType] = useState<'hatchback' | 'suv'>('hatchback');
  const [routeInfo, setRouteInfo] = useState<RouteDetail | null>(() => getRouteInfo(START_FROM.label, START_TO.label));
  const [failed, setFailed] = useState(false);

  // Two hubs: the checked figures at once, then the server's (with drivers' own prices). Any other
  // place: nothing until the server has the road distance, so no made-up number flashes up.
  useEffect(() => {
    let cancelled = false;
    const local = from.hub && to.hub ? getRouteInfo(from.hub, to.hub) : null;
    setRouteInfo(local);
    setFailed(false);
    api
      .get('/routes/estimate', {
        params: { from: from.hub ?? from.label, to: to.hub ?? to.label, fromLat: from.lat, fromLng: from.lng, toLat: to.lat, toLng: to.lng },
      })
      .then((r) => {
        if (!cancelled && r.data && typeof r.data.distanceKm === 'number') setRouteInfo(r.data);
      })
      .catch(() => {
        if (!cancelled && !local) setFailed(true);
      });
    return () => { cancelled = true; };
  }, [from, to]);

  const info = routeInfo;
  const selectedFare = info ? (vehicleType === 'suv' ? info.suvFare : info.hatchbackFare) : 0;
  const drivers = info?.driverFares && info.driverFares.count > 0 ? info.driverFares : null;
  const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
  // 2.7 → "2 h 40 min", 0.5 → "30 min": rounded to 5 minutes, as a driver would quote it.
  const duration = (hours: number) => {
    const total = Math.max(5, Math.round((hours * 60) / 5) * 5);
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (!h) return t('ui.routeEstimator.dur_m', { m });
    return m ? t('ui.routeEstimator.dur_hm', { h, m }) : t('ui.routeEstimator.dur_h', { h });
  };

  // The ride search matches place words: a hub's first word ("Bagdogra"), a place's own name.
  const searchWord = (p: Place) => (p.here ? '' : p.hub ? p.hub.split(' ')[0] : p.label.split(',')[0].replace(/^Near /, '').trim());
  const handleSearchDrivers = () => {
    const q = new URLSearchParams({ type: 'driver', cab: vehicleType });
    if (searchWord(from)) q.set('from', searchWord(from));
    if (searchWord(to)) q.set('to', searchWord(to));
    nav(`/search?${q}`);
  };

  const sameSpot = info?.distanceKm === 0;
  const terrain = info?.terrainDifficulty ? (TERRAIN_KEYS[info.terrainDifficulty] ? t(TERRAIN_KEYS[info.terrainDifficulty]) : info.terrainDifficulty) : null;
  const note = !info ? '' : info.source === 'road' ? t('ui.routeEstimator.source_road')
    : info.source === 'approx' && !info.routeNote ? t('ui.routeEstimator.source_approx')
    : NOTE_KEYS[info.routeNote] ? t(NOTE_KEYS[info.routeNote]) : info.routeNote;
  const swap = () => { setFrom(to); setTo(from); };

  return (
    <Box data-testid="route-estimator">
      <div className="flex items-center gap-3">
        <span className="ag-micon" aria-hidden="true"><Car /></span>
        <h3 className="min-w-0 flex-1">{t('estimator.title')}</h3>
        {!!info?.driverCount && (
          <Status tone="info" className="flex-none">{t('ui.routeEstimator.drivers_n', { count: info.driverCount })}</Status>
        )}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <div className="grid gap-2">
          <PlaceField label={t('estimator.from')} icon={<Circle size={16} weight="bold" />} value={from} onPick={setFrom} here testId="estimator-from" />
          <PlaceField label={t('estimator.to')} icon={<MapPin size={18} weight="fill" />} value={to} onPick={setTo} testId="estimator-to" />
        </div>
        <IconButton small label={t('ui.routeEstimator.swap')} onClick={swap} data-testid="estimator-swap">
          <ArrowsDownUp aria-hidden="true" />
        </IconButton>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Option on={vehicleType === 'hatchback'} onClick={() => setVehicleType('hatchback')}
          title={t('ui.routeEstimator.sedan')} sub={t('ui.routeEstimator.sedan_sub')} />
        <Option on={vehicleType === 'suv'} onClick={() => setVehicleType('suv')}
          title={t('ui.routeEstimator.suv_short')} sub={t('ui.routeEstimator.suv_sub')} />
      </div>

      {!info ? (
        <p className="ag-small m-0 flex items-center gap-2" role="status" aria-live="polite">
          {failed ? t('ui.routeEstimator.failed') : <><Loader2 size={16} className="animate-spin" aria-hidden="true" /> {t('ui.routeEstimator.working_out')}</>}
        </p>
      ) : sameSpot ? (
        <p className="ag-small m-0">{note}</p>
      ) : (
        <div className="rounded-2xl border border-[var(--warmline)] bg-[var(--surface)] p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="ag-small">{t('ui.routeEstimator.one_way')}</span>
            <span className="ag-price" data-testid="estimator-fare">{inr(selectedFare)}</span>
          </div>
          <p className="ag-small m-0 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{info.distanceKm} {t('ui.routeEstimator.unit_km')}</span>
            <span className="flex items-center gap-1"><Clock size={14} aria-hidden="true" /> {duration(info.durationHours)}</span>
            {terrain && <span className="flex items-center gap-1"><Mountain size={14} aria-hidden="true" /> {terrain}</span>}
          </p>
          {note && <p className="ag-small m-0 mt-1" data-testid="estimator-note">{note}</p>}
          {/* Drivers' own listed prices when any list this route. */}
          {drivers && (
            <p className="ag-small m-0 mt-1 text-[var(--ink-strong)]">
              {t('ui.routeEstimator.drivers_charge', {
                count: drivers.count,
                range: drivers.min === drivers.max ? inr(drivers.min) : `${inr(drivers.min)}–${inr(drivers.max)}`,
              })}
            </p>
          )}
        </div>
      )}

      <p className="ag-small m-0 flex items-start gap-2">
        <Info size={16} className="mt-0.5 flex-none text-[var(--r)]" aria-hidden="true" />
        <span>{t('ui.routeEstimator.notice_short')}</span>
      </p>

      <Button go block onClick={handleSearchDrivers} data-testid="estimator-search-drivers">
        {t('ui.routeEstimator.find_drivers')}
      </Button>
    </Box>
  );
}
