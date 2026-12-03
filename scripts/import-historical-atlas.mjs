import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

const root = new URL('../public/assets/maps/', import.meta.url);
const sources = [
  ['ne_110m_admin_0_countries', '6866c877d39cba9c357620878839b336d569f8c662d3cfab4cb1dbe2d39c977f'],
  ['ne_110m_populated_places', 'a86028b083182b68c7620fc6e1a8a47ee547cb9cd2fb62ccbb78bea786440899'],
];
const data = [];
for (const [name, expected] of sources) {
  const response = await fetch(`https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/${name}.geojson`);
  if (!response.ok) throw new Error(`Natural Earth download failed: ${response.status}`);
  const text = await response.text();
  if (createHash('sha256').update(text).digest('hex') !== expected) throw new Error(`Source checksum changed: ${name}`);
  data.push(JSON.parse(text));
}
const round = value => Math.round(value * 1000) / 1000;
const countries = data[0].features.map(feature => ({
  name: feature.properties.NAME_EN || feature.properties.NAME,
  rings: (feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates)
    .map(polygon => polygon[0].map(([longitude, latitude]) => [round(longitude), round(latitude)])),
}));
const places = data[1].features.map(feature => ({
  name: feature.properties.NAME,
  longitude: round(feature.geometry.coordinates[0]), latitude: round(feature.geometry.coordinates[1]),
}));
await mkdir(root, { recursive: true });
await writeFile(new URL('historical-earth.json', root), `${JSON.stringify({ version: 1, countries, places })}\n`);
console.log(`Imported ${countries.length} historical country outlines and ${places.length} places (Natural Earth 5.1.2, public domain).`);
