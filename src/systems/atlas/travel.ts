import type { Object3D } from 'three';
import { findAtlasLanding, type LandingProbe } from '../../atlas-landing';
import { MAX_AIR_SECONDS, type DivingState } from '../../diving';
import { regionIdForCoordinates, type AtlasState, type GeographicPosition } from '../../geography';
import { geographicToPlanetPosition, nearestPlanetPosition, planetPositionToGeographic } from '../../planet';
import type { World } from '../../world';

type TravelControl = { disabled: boolean };
type TravelPanel = {
  classList: Pick<DOMTokenList, 'add'>;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
};

export interface AtlasTravelDependencies {
  readonly state: AtlasState;
  readonly player: Pick<Object3D, 'position'>;
  readonly world: Pick<World, 'updateChunks'>;
  readonly destination: { latitude: number; longitude: number } | null;
  readonly driving: boolean;
  readonly climbing: boolean;
  readonly buildMode: boolean;
  readonly toolMode: string;
  readonly divingState: DivingState;
  readonly panel: TravelPanel;
  readonly confirmation: { classList: Pick<DOMTokenList, 'add'> };
  pending: boolean;
  choice: 'selection' | 'return' | null;
  playerGeographic: GeographicPosition;
  swimming: boolean;
  grounded: boolean;
  playerVerticalVelocity: number;
  surfacing: boolean;
  diveStartTime: number;
  prone: boolean;
  pronePending: boolean;
  proneBlend: number;
  pendingGroundJump: number | null;
  cameraReady: boolean;
  controls(): Iterable<TravelControl>;
  landingProbe(destination: GeographicPosition, returning: boolean): (position: GeographicPosition) => LandingProbe;
  toast(message: string): void;
  saveGame(notify: boolean): Promise<boolean>;
  clearMovement(): void;
  setJumpLabel(): void;
  updateRuntimeFrame(): void;
  rebaseWorld(): void;
  projectWorldEntities(): void;
  updateAtlasDestination(): void;
}

export function createAtlasTravel(deps: AtlasTravelDependencies) {
  return async function travelFromAtlas() {
    if (deps.pending || !deps.choice) return;
    if (deps.driving || deps.climbing || deps.buildMode || deps.toolMode !== 'normal') {
      deps.toast('Exit the vehicle, ladder or tool before map travel');
      return;
    }
    const destination = deps.choice === 'return' ? deps.state.returnPosition
      : deps.destination && {
        ...deps.destination, altitude: 0, planetId: 'new-dawn-earth' as const,
        regionId: regionIdForCoordinates(deps.destination.latitude, deps.destination.longitude),
      };
    if (!destination) return;
    const previous = {
      position: deps.player.position.clone(),
      geographic: { ...deps.playerGeographic },
      returnPosition: deps.state.returnPosition && { ...deps.state.returnPosition },
      swimming: deps.swimming, grounded: deps.grounded, verticalVelocity: deps.playerVerticalVelocity,
      diving: { ...deps.divingState }, surfacing: deps.surfacing, diveStartTime: deps.diveStartTime,
      prone: deps.prone, pronePending: deps.pronePending, proneBlend: deps.proneBlend,
      pendingGroundJump: deps.pendingGroundJump,
    };
    const disabled = new Map<TravelControl, boolean>();
    const controls = deps.controls();
    deps.pending = true;
    for (const control of controls) { disabled.set(control, control.disabled); control.disabled = true; }
    deps.panel.setAttribute('aria-busy', 'true');
    let saved = false;
    const restore = () => {
      deps.player.position.copy(previous.position);
      deps.playerGeographic = previous.geographic;
      deps.state.returnPosition = previous.returnPosition;
      deps.swimming = previous.swimming;
      deps.grounded = previous.grounded;
      deps.playerVerticalVelocity = previous.verticalVelocity;
      Object.assign(deps.divingState, previous.diving);
      deps.surfacing = previous.surfacing;
      deps.diveStartTime = previous.diveStartTime;
      deps.prone = previous.prone;
      deps.pronePending = previous.pronePending;
      deps.proneBlend = previous.proneBlend;
      deps.pendingGroundJump = previous.pendingGroundJump;
      deps.world.updateChunks(previous.position.x, previous.position.z, true);
      deps.setJumpLabel();
    };
    try {
      const landing = findAtlasLanding(destination, deps.landingProbe(destination, deps.choice === 'return'));
      if (landing.status !== 'clear') {
        deps.toast(landing.status === 'unavailable' ? 'Map travel unavailable: collision data could not be verified'
          : 'No safe landing found near the selected point');
        return;
      }
      const raw = geographicToPlanetPosition(landing.position.latitude, landing.position.longitude);
      const point = nearestPlanetPosition(raw.x, raw.z, previous.position.x, previous.position.z);
      deps.world.updateChunks(point.x, point.z, true);
      deps.player.position.set(point.x, landing.position.altitude, point.z);
      deps.playerGeographic = { ...landing.position };
      deps.state.returnPosition = planetPositionToGeographic(previous.position.x, previous.position.z, previous.position.y);
      deps.swimming = landing.water;
      deps.grounded = !landing.water;
      deps.playerVerticalVelocity = 0;
      Object.assign(deps.divingState, { diving: false, air: MAX_AIR_SECONDS });
      deps.surfacing = false;
      deps.diveStartTime = 0;
      deps.prone = false;
      deps.pronePending = false;
      deps.proneBlend = 0;
      deps.pendingGroundJump = null;
      deps.clearMovement();
      deps.setJumpLabel();
      if (!await deps.saveGame(false)) { restore(); return; }
      saved = true;
      deps.updateRuntimeFrame();
      deps.rebaseWorld();
      deps.projectWorldEntities();
      deps.cameraReady = false;
      deps.choice = null;
      deps.confirmation.classList.add('hidden');
      deps.panel.classList.add('hidden');
      deps.toast('Map travel complete');
    } catch (error) {
      console.error('Could not complete map travel', error);
      if (!saved) {
        restore();
        deps.toast('Map travel failed; the previous location was retained');
      } else {
        deps.toast('Map travel was saved; reload to restore the destination');
      }
    } finally {
      deps.pending = false;
      for (const [control, wasDisabled] of disabled) control.disabled = wasDisabled;
      deps.panel.removeAttribute('aria-busy');
      deps.updateAtlasDestination();
    }
  };
}
