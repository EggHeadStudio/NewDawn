import type { StructuralPiece } from '../../construction';
import type { GameSystem } from '../../game/system';
import {
  canFollowCommunity, canJoinCommunity, castCommunityVote, deriveCommunities,
  proposeCommunityVote, resolveCommunityVote,
  type Community, type CommunityPerson, type CommunityRule, type CommunityState,
} from './community';

interface CommunityDependencies {
  structures(): readonly StructuralPiece[];
  people(): CommunityPerson[];
  player(): { x: number; z: number };
  day(): number;
  save(): void;
  toast(message: string): void;
}
export interface CommunityControls {
  refresh(): void;
  communities(): readonly Community[];
  propose(id: string, rule: CommunityRule, value: number): void;
  vote(id: string, approve: boolean): void;
}
export function createCommunityRuntime(deps: CommunityDependencies) {
  let state: CommunityState = { policies: [] };
  let communities: Community[] = [];
  let elapsed = 2;
  let unavailable = false;
  function refresh() {
    const derived = deriveCommunities(deps.structures(), deps.people(), state);
    if (derived.status !== 'ready') {
      if (!unavailable) {
        console.error('Community inspection unavailable:', derived.reason);
        deps.toast(`Settlement rules unavailable: ${derived.reason}`);
      }
      unavailable = true;
      return;
    }
    unavailable = false;
    communities = derived.communities;
    let changed = false;
    for (const community of communities) changed = resolveCommunityVote(community, deps.people(), deps.day()) || changed;
    if (changed) {
      deps.toast('Settlement vote concluded. The Atlas shows the result.');
      deps.save();
    }
  }
  const controls: CommunityControls = {
    refresh,
    communities: () => communities,
    propose(id, rule, value) {
      refresh();
      const community = communities.find(community => community.id === id);
      if (unavailable || !community) { deps.toast('Settlement is unavailable'); return; }
      const error = proposeCommunityVote(community, rule, value, deps.day());
      if (error) { deps.toast(error); return; }
      deps.toast('Rule proposed. Residents vote according to trust and available housing.');
      deps.save();
    },
    vote(id, approve) {
      refresh();
      const community = communities.find(community => community.id === id);
      if (unavailable || !community || !castCommunityVote(community, 'player', approve)) {
        deps.toast('Only eligible residents with an uncast ballot may vote'); return;
      }
      resolveCommunityVote(community, deps.people(), deps.day());
      deps.save();
    },
  };
  const system: GameSystem = {
    id: 'communities',
    init() {},
    update(ctx, dt) {
      if (!ctx.session.gameStarted) return;
      elapsed += dt;
      if (elapsed < 2) return;
      elapsed = 0;
      refresh();
    },
    onSave(_ctx, save) { save.communities = structuredClone(state); },
    onLoad(_ctx, save) {
      state = structuredClone(save.communities ?? { policies: [] });
      communities = [];
      elapsed = 2;
    },
  };
  return {
    ...controls, system,
    reset() { state = { policies: [] }; communities = []; elapsed = 2; unavailable = false; },
    canSettle(id: string, point: { x: number; z: number }) {
      refresh();
      return !unavailable && canJoinCommunity(communities, id, point);
    },
    canFollow(id: string) {
      refresh();
      return !unavailable && canFollowCommunity(communities, id, deps.player(), deps.people());
    },
  };
}
