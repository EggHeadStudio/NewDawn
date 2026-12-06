import { atlasBiomeAtCell, atlasBiomeColors } from './biomes';
import { ATLAS_TILE_SIZE, AtlasDetailCache, atlasReliefShade, sampleAtlasTile, visibleAtlasTiles, type AtlasTile } from './detail';
import type { AtlasRoutePoint } from './measurement';
import { climateZone, geographicBearing, geographicDistanceMeters, moveGeographic, regionIdForCoordinates, seasonsForLatitude,
  type AtlasState, type GeographicPosition, type MapMarker } from '../../geography';
import type { World } from '../../world';
import { geographicToPlanetPosition } from '../../planet';
import type { Community } from '../settlements/community';
import { drawCommunityBorders, drawHistoricalAtlas, loadHistoricalAtlas, type HistoricalAtlas } from './historical';

interface AtlasRenderSource {
  readonly state: AtlasState;
  readonly seed: number;
  readonly world: Pick<World, 'heightAt' | 'earthTerrain' | 'atlasBiome'>;
  readonly day: number;
  readonly destination: { latitude: number; longitude: number } | null;
  readonly routePoints: readonly AtlasRoutePoint[];
  readonly communities?: readonly Community[];
  readonly livingBorders?: boolean;
  readonly historicalBorders?: boolean;
  atlasZoom(): number;
  atlasPosition(): GeographicPosition;
  visibleAtlasMarkers(): MapMarker[];
  toast(message: string): void;
}

export class AtlasRenderer {
  private readonly raster = document.createElement('canvas');
  private rasterSeed: number | undefined;
  private rasterEarth: boolean | undefined;
  private readonly detailCache = new AtlasDetailCache();
  private readonly tileImages = new WeakMap<AtlasTile, { canvas: HTMLCanvasElement; completed: number }>();
  private frame: number | null = null;
  private historical: HistoricalAtlas | null = null;
  private historicalRequested = false;
  private historicalFailed = false;

  constructor(private readonly source: AtlasRenderSource) {
    this.raster.width = 360;
    this.raster.height = 180;
    window.addEventListener('resize', () => this.draw());
  }

  clear() {
    this.detailCache.clear();
  }

  draw() {
    if (this.frame === null) this.frame = requestAnimationFrame(this.render);
  }

  private atlasImage() {
    const { seed, world } = this.source;
    const earth = world.earthTerrain;
    if (this.rasterSeed === seed && this.rasterEarth === !!earth) return this.raster;
    const context = this.raster.getContext('2d')!;
    const image = context.createImageData(this.raster.width, this.raster.height);
    for (let latitude = -90; latitude < 90; latitude++) {
      for (let longitude = -180; longitude < 180; longitude++) {
        let biome;
        let shade = 0;
        if (earth) {
          const point = geographicToPlanetPosition(latitude + 0.5, longitude + 0.5);
          const ground = earth.height(point.x, point.z, seed);
          biome = world.atlasBiome(point.x, point.z, ground);
          shade = atlasReliefShade(ground);
        } else biome = atlasBiomeAtCell(latitude, longitude, seed);
        const color = Number.parseInt(atlasBiomeColors[biome].slice(1), 16);
        const index = ((89 - latitude) * this.raster.width + longitude + 180) * 4;
        image.data[index] = (color >> 16) + shade;
        image.data[index + 1] = ((color >> 8) & 255) + shade;
        image.data[index + 2] = (color & 255) + shade;
        image.data[index + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
    this.rasterSeed = seed;
    this.rasterEarth = !!earth;
    return this.raster;
  }

  private readonly render = () => {
    const { state: atlasState, seed, world, day, destination: atlasDestination, routePoints,
      atlasZoom, atlasPosition, visibleAtlasMarkers, toast } = this.source;
    this.frame = null;
    if (document.querySelector('#atlasPanel')!.classList.contains('hidden')) return;
    const canvas = document.querySelector<HTMLCanvasElement>('#atlasCanvas')!;
    // Keep labels in CSS pixels instead of shrinking the desktop raster on phones.
    const displayWidth = Math.max(1, Math.round(canvas.clientWidth));
    const displayHeight = Math.max(1, Math.round(canvas.clientHeight));
    if (canvas.width !== displayWidth) canvas.width = displayWidth;
    if (canvas.height !== displayHeight) canvas.height = displayHeight;
    const ctx = canvas.getContext('2d')!;
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    const ocean = ctx.createLinearGradient(0, 0, 0, height);
    ocean.addColorStop(0, '#91aaa0');
    ocean.addColorStop(1, '#557f7a');
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, width, height);

    const zoom = atlasZoom();
    const viewWidth = 360 / zoom;
    const viewHeight = 180 / zoom;
    const project = (latitude: number, longitude: number) => ({
      x: ((((longitude - atlasState.centerLongitude + 180) % 360 + 360) % 360 - 180) / viewWidth + 0.5) * width,
      y: ((atlasState.centerLatitude + viewHeight / 2 - latitude) / viewHeight) * height,
    });

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    const west = atlasState.centerLongitude - viewWidth / 2;
    const east = atlasState.centerLongitude + viewWidth / 2;
    const north = Math.min(90, atlasState.centerLatitude + viewHeight / 2);
    const south = Math.max(-90, atlasState.centerLatitude - viewHeight / 2);
    for (const shift of [-360, 0, 360]) {
      const left = Math.max(west, -180 + shift);
      const right = Math.min(east, 180 + shift);
      if (left >= right || south >= north) continue;
      ctx.drawImage(this.atlasImage(), left + 180 - shift, 90 - north, right - left, north - south,
        (left - west) / viewWidth * width, (atlasState.centerLatitude + viewHeight / 2 - north) / viewHeight * height,
        (right - left) / viewWidth * width, (north - south) / viewHeight * height);
    }

    let budget = 512;
    let incomplete = false;
    try {
      for (const placement of visibleAtlasTiles(atlasState.centerLatitude, atlasState.centerLongitude, zoom)) {
        const tile = this.detailCache.get(placement.level, placement.x, placement.y, seed);
        if (tile.completed < ATLAS_TILE_SIZE ** 2) {
          if (budget > 0) budget -= sampleAtlasTile(tile, seed, budget, (x, z) => world.heightAt(x, z),
            world.earthTerrain ? (x, z, height) => world.atlasBiome(x, z, height) : undefined);
          if (tile.completed < ATLAS_TILE_SIZE ** 2) incomplete = true;
        }
        if (!tile.completed) continue;
        let image = this.tileImages.get(tile);
        if (!image) {
          const tileCanvas = document.createElement('canvas');
          tileCanvas.width = tileCanvas.height = ATLAS_TILE_SIZE;
          image = { canvas: tileCanvas, completed: 0 };
          this.tileImages.set(tile, image);
        }
        if (image.completed !== tile.completed) {
          const tileContext = image.canvas.getContext('2d')!;
          const pixels = tileContext.createImageData(ATLAS_TILE_SIZE, ATLAS_TILE_SIZE);
          pixels.data.set(tile.pixels);
          tileContext.putImageData(pixels, 0, 0);
          image.completed = tile.completed;
        }
        ctx.drawImage(image.canvas, placement.left * width, placement.top * height,
          placement.width * width + 0.5, placement.height * height + 0.5);
      }
    } catch (error) {
      console.error('Could not sample atlas terrain', error);
      toast('Map terrain is unavailable');
      incomplete = false;
    }
    canvas.setAttribute('aria-busy', String(incomplete));
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.strokeStyle = '#4e5f54';
    ctx.lineWidth = 1;
    for (let lon = -180; lon <= 180; lon += 30) {
      const a = project(-90, lon);
      const b = project(90, lon);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const y = project(lat, 0).y;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.restore();

    if (this.source.historicalBorders) {
      canvas.dataset.historical = this.historical ? 'ready' : this.historicalFailed ? 'unavailable' : 'loading';
      if (this.historical) drawHistoricalAtlas(ctx, this.historical, project, width * zoom, zoom);
      else if (!this.historicalRequested) {
        this.historicalRequested = true;
        void loadHistoricalAtlas().then(data => { this.historical = data; this.draw(); }).catch(error => {
          this.historicalFailed = true;
          console.error('Could not load historical atlas', error);
          canvas.dataset.historical = 'unavailable';
          toast('Historical map unavailable. Toggle the layer to retry. Living settlements and travel remain available.');
        });
      }
    } else {
      canvas.dataset.historical = 'off';
      if (this.historicalFailed) { this.historicalRequested = false; this.historicalFailed = false; }
    }
    if (this.source.livingBorders) drawCommunityBorders(ctx, this.source.communities ?? [], project, width * zoom);

    if (routePoints.length) {
      ctx.save();
      ctx.strokeStyle = '#b93b2e';
      ctx.fillStyle = '#b93b2e';
      ctx.lineWidth = 3;
      const worldWidth = width * zoom;
      for (let index = 1; index < routePoints.length; index++) {
        const from = routePoints[index - 1], to = routePoints[index];
        const distance = geographicDistanceMeters(from, to), bearing = geographicBearing(from, to);
        let previous = project(from.latitude, from.longitude);
        for (let step = 1; step <= 16; step++) {
          const currentGeo = step === 16 ? to : moveGeographic({ ...from, altitude: 0 }, bearing, distance * step / 16);
          const current = project(currentGeo.latitude, currentGeo.longitude);
          let x = current.x;
          if (x - previous.x > worldWidth / 2) x -= worldWidth;
          if (previous.x - x > worldWidth / 2) x += worldWidth;
          for (const shift of [-worldWidth, 0, worldWidth]) {
            ctx.beginPath();
            ctx.moveTo(previous.x + shift, previous.y);
            ctx.lineTo(x + shift, current.y);
            ctx.stroke();
          }
          previous = current;
        }
      }
      routePoints.forEach((point, index) => {
        const projected = project(point.latitude, point.longitude);
        if (projected.x < 0 || projected.x > width || projected.y < 0 || projected.y > height) return;
        ctx.beginPath();
        ctx.arc(projected.x, projected.y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillText(String(index + 1), projected.x + 8, projected.y - 7);
      });
      ctx.restore();
    }

    const position = atlasPosition();
    const player = project(position.latitude, position.longitude);
    ctx.fillStyle = '#f1cf70';
    ctx.strokeStyle = '#263b36';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(player.x, player.y - 11);
    ctx.lineTo(player.x - 7, player.y + 8);
    ctx.lineTo(player.x + 7, player.y + 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#263b36';
    ctx.font = '700 11px Georgia';
    for (const marker of visibleAtlasMarkers()) {
      const point = project(marker.latitude, marker.longitude);
      if (point.x < 0 || point.x > width || point.y < 0 || point.y > height) continue;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = marker.kind === 'settlement' ? '#b95e48' : '#263b36';
      ctx.fill();
      ctx.fillStyle = '#263b36';
      ctx.fillText(marker.name, point.x + 9, point.y + 3);
    }

    if (atlasDestination) {
      const point = project(atlasDestination.latitude, atlasDestination.longitude);
      if (point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height) {
        ctx.strokeStyle = '#b93b2e';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(point.x, point.y, 9, 0, Math.PI * 2);
        ctx.moveTo(point.x - 14, point.y);
        ctx.lineTo(point.x + 14, point.y);
        ctx.moveTo(point.x, point.y - 14);
        ctx.lineTo(point.x, point.y + 14);
        ctx.stroke();
      }
    }

    ctx.fillStyle = '#263b36';
    ctx.font = '700 12px monospace';
    ctx.fillText(`${position.latitude.toFixed(3)}°, ${position.longitude.toFixed(3)}°`, 12, height - 14);
    const levelSeason = seasonsForLatitude(position.latitude, day);
    ctx.fillText(`${climateZone(position.latitude, position.altitude, 800, 0.5, seed)} · ${levelSeason.toUpperCase()}`, 12, height - 34);

    document.querySelector('#atlasZoom')!.textContent = `${zoom < 10 ? Math.round(zoom * 10) / 10 : Math.round(zoom)}×`;
    document.querySelector('#atlasCoordinates')!.innerHTML =
      `LAT ${position.latitude.toFixed(4)}°<br>LON ${position.longitude.toFixed(4)}°<br>REGION ${regionIdForCoordinates(position.latitude, position.longitude)}`;
    if (incomplete) this.draw();
  };
}
