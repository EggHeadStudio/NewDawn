import { isFloorPiece, type StructuralPiece } from '../../construction';
import { planetDistanceMeters } from '../../planet';
import { indexResidentialShelter } from '../ownership/residential-shelter';
import { inspectIndexedResidenceOwnership } from '../ownership/residence-ownership';

export const MAX_COMMUNITIES = 64;
export type CommunityRule = 'residentLimit' | 'followerLimit' | 'radius';
export interface CommunityPerson {
  id: string;
  name?: string;
  health?: number;
  trust?: number;
  order?: string;
}
export interface CommunityVote {
  rule: CommunityRule;
  value: number;
  day: number;
  electorate: string[];
  yes: string[];
  no: string[];
}
export interface CommunityPolicy {
  anchor: string;
  residentLimit: number;
  followerLimit: number;
  radius: number;
  proposal?: CommunityVote;
  lastDecision?: 'passed' | 'rejected';
}
export interface CommunityState { policies: CommunityPolicy[] }
export interface Community {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  homeIds: string[];
  members: string[];
  followers: number;
  policy: CommunityPolicy;
}
const ruleBounds: Record<CommunityRule, readonly [number, number]> = {
  residentLimit: [2, 24], followerLimit: [0, 12], radius: [12, 80],
};
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const identifier = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 128;
const ids = (value: unknown): value is string[] => Array.isArray(value) && value.length <= 80
  && value.every(identifier) && new Set(value).size === value.length;
export function validCommunityRule(rule: unknown, value: unknown): rule is CommunityRule {
  return typeof rule === 'string' && Object.hasOwn(ruleBounds, rule) && Number.isInteger(value)
    && typeof value === 'number' && value >= ruleBounds[rule as CommunityRule][0] && value <= ruleBounds[rule as CommunityRule][1];
}
export function isCommunityState(value: unknown): value is CommunityState {
  if (!object(value) || !Array.isArray(value.policies) || value.policies.length > MAX_COMMUNITIES) return false;
  const anchors = new Set<string>();
  return value.policies.every(policy => {
    if (!object(policy) || !identifier(policy.anchor) || anchors.has(policy.anchor)
      || !validCommunityRule('residentLimit', policy.residentLimit) || !validCommunityRule('followerLimit', policy.followerLimit)
      || !validCommunityRule('radius', policy.radius)
      || (policy.lastDecision !== undefined && policy.lastDecision !== 'passed' && policy.lastDecision !== 'rejected')) return false;
    anchors.add(policy.anchor);
    if (policy.proposal === undefined) return true;
    const vote = policy.proposal;
    if (!object(vote) || !validCommunityRule(vote.rule, vote.value) || !Number.isInteger(vote.day)
      || typeof vote.day !== 'number' || vote.day < 1 || !ids(vote.electorate) || !vote.electorate.length
      || !ids(vote.yes) || !ids(vote.no)) return false;
    const { electorate, yes, no } = vote;
    return yes.every(id => electorate.includes(id)) && no.every(id => electorate.includes(id) && !yes.includes(id));
  });
}

export function deriveCommunities(pieces: readonly StructuralPiece[], people: readonly CommunityPerson[], state: CommunityState):
  { status: 'ready'; communities: Community[] } | { status: 'unavailable'; reason: string } {
  const indexed = indexResidentialShelter(pieces);
  if (indexed.status !== 'ready') return { status: 'unavailable', reason: indexed.reason };
  const living = new Set(['player', ...people.filter(person => (person.health ?? 100) > 0).map(person => person.id)]);
  const visited = new Set<string>();
  const homes: { id: string; owner: string; x: number; z: number }[] = [];
  let probes = 0;
  for (const piece of pieces) {
    if (!isFloorPiece(piece.kind) || !piece.owner || !living.has(piece.owner) || visited.has(piece.id)) continue;
    if (++probes > 256) return { status: 'unavailable', reason: 'Too many homes to inspect safely' };
    const found = inspectIndexedResidenceOwnership(indexed.index, { x: piece.x, y: piece.y + 0.18, z: piece.z });
    if (found.status === 'unavailable') return { status: 'unavailable', reason: found.reason };
    if (found.status !== 'complete' || !found.owner || !living.has(found.owner)) continue;
    found.residence.floorIds.forEach(id => visited.add(id));
    const anchor = [...found.residence.floorIds].sort()[0];
    const floor = indexed.index.byId.get(anchor)!;
    homes.push({ id: anchor, owner: found.owner, x: floor.x, z: floor.z });
    if (homes.length > 128) return { status: 'unavailable', reason: 'Community home limit reached' };
  }
  homes.sort((a, b) => a.id.localeCompare(b.id));
  const groups: typeof homes[] = [];
  for (const home of homes) {
    const connected = groups.filter(group => group.some(other => planetDistanceMeters(home, other) <= 40)
      && group.every(other => planetDistanceMeters(home, other) <= 64));
    const compatible = connected.filter((group, i) => connected.slice(0, i).every(other =>
      group.every(a => other.every(b => planetDistanceMeters(a, b) <= 64))));
    if (!compatible.length) groups.push([home]);
    else {
      compatible[0].push(home, ...compatible.slice(1).flat());
      for (const group of compatible.slice(1)) groups.splice(groups.indexOf(group), 1);
    }
  }
  if (groups.length > MAX_COMMUNITIES) return { status: 'unavailable', reason: 'Community limit reached' };
  const communities = groups.map(group => {
    const homeIds = group.map(home => home.id).sort();
    const existing = state.policies.filter(policy => homeIds.includes(policy.anchor)).sort((a, b) => a.anchor.localeCompare(b.anchor))[0];
    const policy = existing ?? { anchor: homeIds[0], residentLimit: 12, followerLimit: 3, radius: 50 };
    const members = [...new Set(group.map(home => home.owner))].sort();
    const center = group.find(home => home.id === policy.anchor)!;
    const resident = people.find(person => person.id === center.owner);
    const founder = center.owner === 'player' ? 'Player' : resident?.name
      || (['aino', 'leena', 'taru'].includes(center.owner) ? center.owner[0].toUpperCase() + center.owner.slice(1) : 'Survivor');
    return { id: policy.anchor, name: `Settlement: ${founder}`, x: center.x, z: center.z,
      radius: Math.min(policy.radius, 12 + group.length * 8), homeIds, members,
      followers: people.filter(person => members.includes(person.id) && person.order === 'follow' && (person.health ?? 100) > 0).length,
      policy };
  }).sort((a, b) => a.id.localeCompare(b.id));
  state.policies = communities.map(community => community.policy);
  return { status: 'ready', communities };
}

export function communityAt(communities: readonly Community[], point: { x: number; z: number }) {
  return communities.filter(community => planetDistanceMeters(community, point) <= community.radius)
    .sort((a, b) => planetDistanceMeters(a, point) / a.radius - planetDistanceMeters(b, point) / b.radius || a.id.localeCompare(b.id))[0];
}
export function canJoinCommunity(communities: readonly Community[], id: string, point: { x: number; z: number }) {
  const community = communityAt(communities, point);
  return !community || community.members.includes(id) || community.members.length < community.policy.residentLimit;
}
export function canFollowCommunity(communities: readonly Community[], id: string, player: { x: number; z: number }, people: readonly CommunityPerson[]) {
  const community = communityAt(communities, player);
  return !community || people.some(person => person.id === id && person.order === 'follow')
    || people.filter(person => person.order === 'follow' && (person.health ?? 100) > 0).length < community.policy.followerLimit;
}
export function proposeCommunityVote(community: Community, rule: CommunityRule, value: number, day: number, proposer = 'player') {
  if (!community.members.includes(proposer)) return 'Only a resident may propose a rule';
  if (community.policy.proposal) return 'A vote is already open';
  if (!validCommunityRule(rule, value)) return 'Rule value is out of range';
  if (rule === 'residentLimit' && value < community.members.length) return 'Existing residents cannot be evicted by this vote';
  community.policy.proposal = { rule, value, day, electorate: [...community.members], yes: [], no: [] };
  delete community.policy.lastDecision;
  return null;
}
export function castCommunityVote(community: Community, voter: string, approve: boolean) {
  const vote = community.policy.proposal;
  if (!vote || !vote.electorate.includes(voter) || vote.yes.includes(voter) || vote.no.includes(voter)) return false;
  (approve ? vote.yes : vote.no).push(voter);
  return true;
}
export function resolveCommunityVote(community: Community, people: readonly CommunityPerson[], day: number) {
  const vote = community.policy.proposal;
  if (!vote) return false;
  const sameResidents = vote.electorate.length === community.members.length && vote.electorate.every(id => community.members.includes(id));
  if (sameResidents) for (const person of people) {
    if (!vote.electorate.includes(person.id) || (person.health ?? 100) <= 0) continue;
    const crowded = community.members.length >= community.policy.residentLimit - 1;
    const approve = vote.rule === 'residentLimit'
      ? vote.value >= community.members.length && (crowded || (person.trust ?? 30) >= 50)
      : (person.trust ?? 30) >= 50;
    castCommunityVote(community, person.id, approve);
  }
  const passed = sameResidents && vote.yes.length > vote.electorate.length / 2;
  if (!passed && sameResidents && day <= vote.day && vote.no.length < Math.ceil(vote.electorate.length / 2)) return false;
  if (passed) community.policy[vote.rule] = vote.value;
  community.policy.lastDecision = passed ? 'passed' : 'rejected';
  delete community.policy.proposal;
  community.radius = Math.min(community.policy.radius, 12 + community.homeIds.length * 8);
  return true;
}
