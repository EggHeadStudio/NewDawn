import { EARTH_RADIUS_METERS } from '../../geography';
import { planetDistanceMeters, planetPositionToGeographic } from '../../planet';
import type { WandererContact, WandererPoint } from './wanderers';

const CELL = 128;
function position(point: WandererPoint) {
  const geographic = planetPositionToGeographic(point.x, point.z);
  const latitude = geographic.latitude * Math.PI / 180, longitude = geographic.longitude * Math.PI / 180;
  const radius = EARTH_RADIUS_METERS * Math.cos(latitude);
  return [radius * Math.cos(longitude), EARTH_RADIUS_METERS * Math.sin(latitude), radius * Math.sin(longitude)];
}

/** Rebuilt only when construction changes; spherical cells also cover seams/poles. */
export function createWandererContacts<S, B>(deps: {
  revision(): number;
  contacts(): WandererContact<S, B>[];
}) {
  let revision = -1;
  const cells = new Map<string, WandererContact<S, B>[]>();
  return (point: WandererPoint, radius: number, limit: number) => {
    if (revision !== deps.revision()) {
      cells.clear();
      for (const contact of deps.contacts()) {
        const key = position(contact).map(value => Math.floor(value / CELL)).join(',');
        const bucket = cells.get(key) ?? [];
        bucket.push(contact); cells.set(key, bucket);
      }
      revision = deps.revision();
    }
    const center = position(point);
    // Construction bounds are at most 5m; add their radius to the cell query.
    const reach = radius + 5;
    const low = center.map(value => Math.floor((value - reach) / CELL));
    const high = center.map(value => Math.floor((value + reach) / CELL));
    const result: WandererContact<S, B>[] = [];
    for (let x = low[0]; x <= high[0]; x++) for (let y = low[1]; y <= high[1]; y++) for (let z = low[2]; z <= high[2]; z++) {
      for (const contact of cells.get(`${x},${y},${z}`) ?? []) {
        if (planetDistanceMeters(point, contact) > radius + contact.radius) continue;
        result.push(contact);
        if (result.length >= limit) return result;
      }
    }
    return result;
  };
}
