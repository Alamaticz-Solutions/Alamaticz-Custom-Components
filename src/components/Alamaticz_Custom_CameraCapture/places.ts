import { CITY_DATA } from './cityData';
import type { GeoPoint } from './metadata';

type City = { name: string; country: string; latitude: number; longitude: number; reach: number };

/** Farther than this from any listed city, a name would mislead, so none is given. */
const MAX_DISTANCE_KM = 100;
const EARTH_RADIUS_KM = 6371;

let cities: City[] | null = null;

/** Reads the list on first use, so fields that don't save a location do no extra work. */
const getCities = (): City[] => {
  if (!cities) {
    cities = CITY_DATA.flatMap((line) => {
      const [country, ...items] = line.split('|');
      return items.map((item) => {
        const [name, latitude, longitude, thousands] = item.split(';');
        return {
          name,
          country,
          latitude: Number(latitude) / 100,
          longitude: Number(longitude) / 100,
          // A larger city covers a larger area around its center
          reach: Math.sqrt(Number(thousands)),
        };
      });
    });
  }
  return cities;
};

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

const distanceKm = (from: GeoPoint, to: GeoPoint): number => {
  const dLat = toRadians(to.latitude - from.latitude);
  const dLng = toRadians(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) * Math.cos(toRadians(to.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
};

const getCountryName = (code: string): string => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
};

/**
 * Names the nearest city and its country, such as "Chennai, India". It works inside the browser and sends
 * nothing out. The result is approximate: near a border or a city edge, it can name a neighbor.
 */
export const findPlace = (point: GeoPoint | null): string | null => {
  if (!point) return null;
  let best: City | null = null;
  let bestScore = Infinity;
  getCities().forEach((city) => {
    // One degree of latitude is about 111 km, so this skips most cities without the full calculation
    if (Math.abs(city.latitude - point.latitude) > 1) return;
    const distance = distanceKm(point, city);
    const score = distance / city.reach;
    if (distance <= MAX_DISTANCE_KM && score < bestScore) {
      best = city;
      bestScore = score;
    }
  });
  if (!best) return null;
  const { name, country } = best as City;
  const countryName = getCountryName(country);
  return name === countryName ? name : `${name}, ${countryName}`;
};
