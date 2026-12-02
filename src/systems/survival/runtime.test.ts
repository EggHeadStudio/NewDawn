import { Group } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSurvivalRuntime } from './runtime';

function fixture() {
  const elements = new Map<string, {
    textContent: string;
    style: { width: string };
    classList: { toggle: ReturnType<typeof vi.fn>; add: ReturnType<typeof vi.fn> };
  }>();
  const element = (selector: string) => {
    if (!elements.has(selector)) elements.set(selector, {
      textContent: '', style: { width: '' }, classList: { toggle: vi.fn(), add: vi.fn() },
    });
    return elements.get(selector)!;
  };
  vi.stubGlobal('document', { querySelector: element });
  const player = new Group();
  const deps = {
    player, driving: false, waterLevel: -0.08,
    divingState: { diving: false, air: 30 },
    needs: { hunger: 100, thirst: 100 },
    rest: { stillSeconds: 0, healingCredit: 0 },
    resources: { wood: 0, stone: 0, food: 1, water: 1 },
    health: 60,
    updateNeedsUi: vi.fn(), updateResources: vi.fn(), rescuePlayer: vi.fn(),
    saveGame: vi.fn().mockResolvedValue(true),
  };
  return { deps, element, runtime: createSurvivalRuntime(deps) };
}

afterEach(() => vi.unstubAllGlobals());

describe('survival runtime', () => {
  it('updates deprivation and the needs display, rescuing when health is exhausted', () => {
    const { deps, element, runtime } = fixture();
    deps.needs.hunger = 0;
    deps.rest.stillSeconds = 2;
    runtime.updateNeeds(0.5);
    expect(deps.health).toBeCloseTo(59.975);
    expect(deps.rest.stillSeconds).toBe(0);
    expect(element('#healthBar').style.width).toBe(`${deps.health}%`);
    expect(deps.updateNeedsUi).toHaveBeenCalledOnce();
    runtime.updateNeeds(0.5);
    expect(deps.updateNeedsUi).toHaveBeenCalledOnce();
    runtime.updateNeeds(0.5);
    expect(deps.updateNeedsUi).toHaveBeenCalledTimes(2);
    deps.health = 0.01;
    runtime.updateNeeds(1);
    expect(deps.rescuePlayer).toHaveBeenCalledOnce();
  });

  it('tracks underwater air, damage, periodic saves and surface recovery', () => {
    const { deps, element, runtime } = fixture();
    deps.player.position.y = -2;
    deps.divingState = { diving: true, air: 2 };
    runtime.updateAir(5);
    expect(deps.divingState.air).toBe(0);
    expect(deps.health).toBe(48);
    expect(deps.saveGame).toHaveBeenCalledExactlyOnceWith(false);
    expect(element('#airVital').classList.toggle).toHaveBeenCalledWith('critical', true);
    expect(element('#airBar').style.width).toBe('0%');
    deps.player = new Group();
    deps.player.position.y = 0;
    runtime.updateAir(1);
    expect(deps.divingState.air).toBe(30);
    expect(element('#healthVital').classList.toggle).toHaveBeenLastCalledWith('hidden', false);
    expect(deps.saveGame).toHaveBeenCalledTimes(1);
  });

  it('preserves paid healing, periodic saves and interruption/reset behavior', () => {
    const { deps, element, runtime } = fixture();
    runtime.updateRest(5, true);
    expect(deps.resources.food).toBe(0);
    expect(deps.resources.water).toBe(0);
    expect(deps.saveGame).toHaveBeenCalledTimes(1);
    runtime.updateRest(4.5, true);
    expect(deps.health).toBeCloseTo(62.25);
    runtime.updateRest(0.6, true);
    expect(deps.saveGame).toHaveBeenCalledTimes(2);
    runtime.updateRest(0.1, false);
    expect(deps.saveGame).toHaveBeenCalledTimes(3);
    expect(element('#restStatus').classList.toggle).toHaveBeenLastCalledWith('hidden', true);
    runtime.resetRest();
    expect(element('#restStatus').classList.add).toHaveBeenCalledWith('hidden');
    runtime.updateRest(0.1, false);
    expect(deps.saveGame).toHaveBeenCalledTimes(3);
  });
});
