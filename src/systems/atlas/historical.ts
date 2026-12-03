import { moveGeographic } from '../../geography';
import { planetPositionToGeographic } from '../../planet';
import type { Community } from '../settlements/community';

interface HistoricalCountry { name: string; rings: [number, number][][] }
export interface HistoricalAtlas {
  version: 1;
  countries: HistoricalCountry[];
  places: { name: string; latitude: number; longitude: number }[];
}
type Project = (latitude: number, longitude: number) => { x: number; y: number };
export async function loadHistoricalAtlas(): Promise<HistoricalAtlas> {
  const response = await fetch(`${import.meta.env.BASE_URL}assets/maps/historical-earth.json`);
  if (!response.ok) throw new Error(`Historical map request failed: ${response.status}`);
  const data: unknown = await response.json();
  if (!data || typeof data !== 'object' || !('version' in data) || data.version !== 1
    || !('countries' in data) || !Array.isArray(data.countries) || data.countries.length > 300
    || !('places' in data) || !Array.isArray(data.places) || data.places.length > 1000) throw new Error('Invalid historical map');
  // This is a checksum-pinned bundled asset, not a save or runtime network feed.
  return data as HistoricalAtlas;
}
function outline(ctx: CanvasRenderingContext2D, points: { x: number; y: number }[], worldWidth: number) {
  for (const shift of [-worldWidth, 0, worldWidth]) {
    ctx.beginPath();
    let previous: { x: number; y: number } | undefined;
    for (const point of points) {
      if (!previous || Math.abs(point.x - previous.x) > worldWidth / 2) ctx.moveTo(point.x + shift, point.y);
      else ctx.lineTo(point.x + shift, point.y);
      previous = point;
    }
    ctx.stroke();
  }
}
export function drawHistoricalAtlas(ctx: CanvasRenderingContext2D, data: HistoricalAtlas, project: Project, worldWidth: number, zoom: number) {
  ctx.save();
  ctx.strokeStyle = '#d5b29b';
  ctx.fillStyle = '#f2d8be';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 5]);
  for (const country of data.countries) for (const ring of country.rings) {
    outline(ctx, ring.map(([longitude, latitude]) => project(latitude, longitude)), worldWidth);
  }
  ctx.setLineDash([]);
  ctx.font = '12px sans-serif';
  if (zoom >= 4) for (const place of data.places) {
    const point = project(place.latitude, place.longitude);
    if (point.x < 0 || point.x > ctx.canvas.width || point.y < 0 || point.y > ctx.canvas.height) continue;
    ctx.fillRect(point.x - 2, point.y - 2, 4, 4);
    ctx.fillText(place.name, point.x + 5, point.y - 4);
  }
  ctx.restore();
}
export function drawCommunityBorders(ctx: CanvasRenderingContext2D, communities: readonly Community[], project: Project, worldWidth: number) {
  ctx.save();
  ctx.strokeStyle = '#197858';
  ctx.fillStyle = '#b2ffe3';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([]);
  ctx.font = '13px sans-serif';
  for (const community of communities) {
    const center = planetPositionToGeographic(community.x, community.z);
    const projected = project(center.latitude, center.longitude);
    const ring = Array.from({ length: 49 }, (_, i) => {
      const point = moveGeographic(center, i * 360 / 48, community.radius);
      return project(point.latitude, point.longitude);
    });
    outline(ctx, ring, worldWidth);
    if (projected.x < 0 || projected.x > ctx.canvas.width || projected.y < 0 || projected.y > ctx.canvas.height) continue;
    ctx.beginPath();
    ctx.arc(projected.x, projected.y, 4, 0, Math.PI * 2);
    ctx.fill();
    const label = `${community.name.replace(/^Settlement: /, '')} (${community.members.length})`;
    const labelWidth = Math.min(ctx.measureText(label).width, ctx.canvas.width - 16);
    const labelX = Math.max(8, Math.min(projected.x + 8, ctx.canvas.width - labelWidth - 8));
    ctx.save();
    ctx.strokeStyle = '#faf4df';
    ctx.fillStyle = '#153f32';
    ctx.lineWidth = 3;
    ctx.strokeText(label, labelX, projected.y + 16, ctx.canvas.width - 16);
    ctx.fillText(label, labelX, projected.y + 16, ctx.canvas.width - 16);
    ctx.restore();
  }
  ctx.restore();
}
