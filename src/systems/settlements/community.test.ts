import { describe, expect, it } from 'vitest';
import type { StructuralPiece, StructureOwner } from '../../construction';
import {
  canFollowCommunity, canJoinCommunity, castCommunityVote, communityAt, deriveCommunities,
  isCommunityState, proposeCommunityVote, resolveCommunityVote, type CommunityState,
} from './community';

function home(id: string, x: number, owner: StructureOwner): StructuralPiece[] {
  const piece = (suffix: string, kind: StructuralPiece['kind'], dx: number, z: number, rotation: 0 | 1 = 0): StructuralPiece =>
    ({ id: `${id}-${suffix}`, kind, x: x + dx, z, y: 2, level: 0, rotation, open: false, ...(kind === 'floor' ? { owner } : {}) });
  return [piece('floor', 'floor', 0, 0), piece('roof', 'roof', 0, 0),
    piece('north-frame', 'doorframe', 0, -1), piece('north', 'door', 0, -1),
    piece('south', 'wall', 0, 1), piece('west', 'wall', -1, 0, 1), piece('east', 'wall', 1, 0, 1)];
}
const people = [{ id: 'aino', health: 100, trust: 70, order: 'follow' }];
function village(state: CommunityState = { policies: [] }) {
  const result = deriveCommunities([...home('a', 0, 'player'), ...home('b', 8, 'aino')], people, state);
  if (result.status !== 'ready') throw new Error(result.reason);
  expect(result.status).toBe('ready');
  expect(result.communities).toHaveLength(1);
  return result.communities[0];
}
describe('living communities and votes', () => {
  it('grows and shrinks from habitable owned homes and living owners, never map markers', () => {
    const state: CommunityState = { policies: [] };
    const community = village(state);
    expect(community.members).toEqual(['aino', 'player']);
    expect(community.followers).toBe(1);
    expect(community.radius).toBe(28);
    const result = deriveCommunities([...home('a', 0, 'player'), ...home('b', 8, 'aino')], [{ ...people[0], health: 0 }], state);
    expect(result).toMatchObject({ status: 'ready', communities: [{ members: ['player'], radius: 20 }] });
    expect(deriveCommunities(home('a', 0, 'player').filter(piece => piece.kind !== 'roof'), [], state))
      .toEqual({ status: 'ready', communities: [] });
  });
  it('requires a resident majority and preserves pending ballots across reload', () => {
    const state: CommunityState = { policies: [] };
    const community = village(state);
    expect(proposeCommunityVote(community, 'followerLimit', 1, 1, 'outsider')).toBeTruthy();
    expect(proposeCommunityVote(community, 'followerLimit', 1, 1)).toBeNull();
    expect(castCommunityVote(community, 'outsider', true)).toBe(false);
    expect(castCommunityVote(community, 'player', true)).toBe(true);
    expect(castCommunityVote(community, 'player', true)).toBe(false);
    const restored = village(JSON.parse(JSON.stringify(state)));
    expect(resolveCommunityVote(restored, people, 1)).toBe(true);
    expect(restored.policy.followerLimit).toBe(1);
    expect(restored.policy.lastDecision).toBe('passed');
    expect(canFollowCommunity([restored], 'newcomer', { x: 0, z: 0 }, people)).toBe(false);
    expect(canFollowCommunity([restored], 'aino', { x: 0, z: 0 }, people)).toBe(true);
  });
  it('does not evict residents, forge ballots or count dead owners toward a pending decision', () => {
    const state: CommunityState = { policies: [] };
    const community = village(state);
    expect(proposeCommunityVote(community, 'residentLimit', 1, 1)).toBeTruthy();
    expect(proposeCommunityVote(community, 'residentLimit', 2, 1)).toBeNull();
    castCommunityVote(community, 'player', true);
    resolveCommunityVote(community, people, 1);
    expect(canJoinCommunity([community], 'newcomer', { x: 0, z: 0 })).toBe(false);
    expect(canJoinCommunity([community], 'aino', { x: 0, z: 0 })).toBe(true);
    expect(canJoinCommunity([community], 'newcomer', { x: 100, z: 100 })).toBe(true);
    expect(proposeCommunityVote(community, 'radius', 80, 2)).toBeNull();
    community.members = ['player'];
    castCommunityVote(community, 'player', true);
    expect(resolveCommunityVote(community, people, 2)).toBe(true);
    expect(community.policy.lastDecision).toBe('rejected');
    expect(community.policy.radius).toBe(50);
    expect(isCommunityState({ policies: [{ ...community.policy,
      proposal: { rule: 'radius', value: 80, day: 2, electorate: ['player'], yes: ['outsider'], no: [] } }] })).toBe(false);
  });
  it('retains the governance anchor when a home is added and bounds a sprawling chain', () => {
    const state: CommunityState = { policies: [] };
    const community = village(state);
    community.policy.followerLimit = 1;
    const result = deriveCommunities([...home('0', -8, 'aino'), ...home('a', 0, 'player'), ...home('b', 8, 'aino')], people, state);
    expect(result).toMatchObject({ status: 'ready', communities: [{ id: community.id, policy: { followerLimit: 1 } }] });
    const chain = deriveCommunities(Array.from({ length: 10 }, (_, i) => home(String(i), i * 32, 'player')).flat(), [], state);
    expect(chain.status === 'ready' && chain.communities.length).toBeGreaterThan(1);
    expect(isCommunityState(state)).toBe(true);
  });
  it('resolves overlapping influence deterministically without changing private home membership', () => {
    const original = village();
    const a = { ...original, id: 'a', x: 0, radius: 40 };
    const b = { ...original, id: 'b', x: 10, radius: 40 };
    expect(communityAt([b, a], { x: 1, z: 0 })?.id).toBe('a');
    expect(communityAt([a, b], { x: 9, z: 0 })?.id).toBe('b');
    expect(communityAt([b, { ...a, x: 10 }], { x: 10, z: 0 })?.id).toBe('a');
    expect(a.members).toEqual(original.members);
    expect(b.homeIds).toEqual(original.homeIds);
  });
});
