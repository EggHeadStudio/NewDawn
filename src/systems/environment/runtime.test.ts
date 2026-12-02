import { Color, DirectionalLight, Fog, Group, HemisphereLight, Scene, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { weatherForDay, type Weather } from '../../calendar';
import { ShelterIndex } from '../../shelter';
import { createEnvironmentRuntime } from './runtime';

function fixture() {
  const scene = new Scene();
  scene.background = new Color('#92c7cf');
  scene.fog = new Fog('#92c7cf', 42, 92);
  const ambient = new HemisphereLight();
  const sun = new DirectionalLight();
  const moon = new DirectionalLight();
  const player = new Group();
  player.position.set(5, 4, 6);
  const vehicle = new Group();
  vehicle.position.set(20, 5, 30);
  const shelter = new ShelterIndex();
  const world = { heightAt: vi.fn((_x: number, _z: number) => 10), setSeason: vi.fn() };
  const live = { world, player, driving: false, minute: 720, day: 1, seed: 1847, latitude: 0 };
  const precipitation = {
    update: vi.fn((_weather: Weather, _focus: Vector3, _dt: number, _shelter?: ShelterIndex, _wind = 0) => {}),
  };
  const time = { textContent: '' };
  const season = { textContent: '' };
  const shelterStatus = { textContent: '', classList: { toggle: vi.fn() } };
  const elements: Record<string, unknown> = {
    '#timeText': time, '#seasonText': season, '#shelterStatus': shelterStatus,
  };
  vi.stubGlobal('document', { querySelector: (selector: string) => elements[selector] });
  const update = createEnvironmentRuntime({
    scene, ambient, sun, moon, precipitation, shelter, vehicle,
    get world() { return live.world; },
    get player() { return live.player; },
    get driving() { return live.driving; },
    get gameMinutes() { return live.minute; },
    get day() { return live.day; },
    get seed() { return live.seed; },
    renderDistance: 1, graphicsQuality: 'medium', fogStart: 42, fogEnd: 92,
    atlasPosition: () => ({ latitude: live.latitude }),
  });
  return { scene, ambient, sun, moon, shelter, vehicle, live, precipitation, time, season, shelterStatus, update };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('environment runtime', () => {
  it('uses the live location and vehicle for seasonal weather and shelter', () => {
    const f = fixture();
    const rainySeed = Array.from({ length: 100 }, (_, seed) => seed)
      .find(seed => weatherForDay(1, seed) === 'Rain');
    expect(rainySeed).toBeDefined();
    f.live.seed = rainySeed!;
    f.live.latitude = 85;
    vi.spyOn(f.shelter, 'status').mockReturnValue('sheltered');
    f.live.driving = true;
    const polar = f.update(0.25, 1.2);
    expect(polar.weather).toBe('Snow');
    expect(f.precipitation.update).toHaveBeenLastCalledWith('Snow', f.vehicle.position, 0.25, f.shelter, 1.2);
    expect(f.shelter.status).toHaveBeenLastCalledWith(20, 5, 30);
    expect(f.shelterStatus.classList.toggle).toHaveBeenLastCalledWith('hidden', false);
    expect(f.shelterStatus.textContent).toBe('SHELTERED');
    expect(f.time.textContent).toBe('12:00');

    f.live.latitude = 0;
    f.live.driving = false;
    f.live.player = new Group();
    f.live.player.position.set(8, 2, 9);
    f.live.world = { heightAt: vi.fn(() => 20), setSeason: vi.fn() };
    const tropical = f.update(0.25, 0.4);
    expect(tropical.weather).toBe('Rain');
    expect(tropical.season).toBe('Spring');
    expect(f.live.world.heightAt).toHaveBeenCalledWith(8, 9);
    expect(f.live.world.setSeason).toHaveBeenCalledWith('Spring');
    expect(f.precipitation.update).toHaveBeenLastCalledWith('Rain', f.live.player.position, 0.25, f.shelter, 0.4);
  });

  it('updates daylight, shadow and fog consistently as time changes', () => {
    const f = fixture();
    f.live.day = 80;
    const noon = f.update(1, 0);
    expect(noon.lighting.daylight).toBeGreaterThan(0.9);
    expect(f.sun.castShadow).toBe(true);
    expect(f.moon.castShadow).toBe(false);
    expect((f.scene.fog as Fog).color.equals(f.scene.background as Color)).toBe(true);
    const noonSun = f.sun.intensity;
    f.live.minute = 0;
    const midnight = f.update(1, 0);
    expect(midnight.lighting.daylight).toBeLessThan(noon.lighting.daylight);
    expect(f.sun.castShadow).toBe(false);
    expect(f.sun.intensity).toBeLessThan(noonSun);
    expect(f.time.textContent).toBe('00:00');
    expect((f.scene.fog as Fog).far).toBeLessThan(92);
  });
});
