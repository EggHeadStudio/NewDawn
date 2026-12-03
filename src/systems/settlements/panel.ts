import type { CommunityRule } from './community';
import type { CommunityControls } from './runtime';

const labels = { residentLimit: 'Resident limit', followerLimit: 'Follower limit', radius: 'Territory cap (m)' };
const ranges = { residentLimit: [2, 24], followerLimit: [0, 12], radius: [12, 80] };
export function renderCommunityControls(root: HTMLElement, controls: CommunityControls, changed: () => void) {
  root.replaceChildren();
  const communities = controls.communities();
  if (!communities.length) { root.textContent = 'No inhabited enclosed homes yet.'; return; }
  for (const community of communities) {
    const section = document.createElement('section');
    section.dataset.communityId = community.id;
    const heading = document.createElement('h3');
    heading.textContent = community.name;
    const summary = document.createElement('p');
    summary.textContent = `Residents ${community.members.length}/${community.policy.residentLimit} · homes ${community.homeIds.length} · resident followers ${community.followers} · follower limit ${community.policy.followerLimit} · territory ${Math.round(community.radius)} m (cap ${community.policy.radius} m)`;
    section.append(heading, summary);
    const proposal = community.policy.proposal;
    if (proposal) {
      const progress = document.createElement('p');
      progress.textContent = `${labels[proposal.rule]} → ${proposal.value}: yes ${proposal.yes.length}, no ${proposal.no.length}, electorate ${proposal.electorate.length}. Majority required; closes next day.`;
      section.append(progress);
      if (proposal.electorate.includes('player') && !proposal.yes.includes('player') && !proposal.no.includes('player')) {
        for (const approve of [true, false]) {
          const button = document.createElement('button');
          button.className = 'secondary';
          button.dataset.action = approve ? 'vote-yes' : 'vote-no';
          button.textContent = approve ? 'VOTE YES' : 'VOTE NO';
          button.onclick = () => { controls.vote(community.id, approve); changed(); };
          section.append(button);
        }
      }
    } else if (community.members.includes('player')) {
      const ruleLabel = document.createElement('label');
      ruleLabel.textContent = 'Rule ';
      const select = document.createElement('select');
      select.dataset.communityRule = '';
      for (const [value, label] of Object.entries(labels)) select.add(new Option(label, value));
      ruleLabel.append(select);
      const valueLabel = document.createElement('label');
      valueLabel.textContent = 'Proposed value ';
      const input = document.createElement('input');
      input.type = 'number';
      input.step = '1';
      input.dataset.communityValue = '';
      const updateRange = () => {
        const rule = select.value as CommunityRule;
        input.min = String(ranges[rule][0]);
        input.max = String(ranges[rule][1]);
        input.value = String(community.policy[rule]);
      };
      select.onchange = updateRange;
      updateRange();
      valueLabel.append(input);
      const button = document.createElement('button');
      button.className = 'secondary';
      button.dataset.action = 'propose';
      button.textContent = 'PROPOSE RULE';
      button.onclick = () => { controls.propose(community.id, select.value as CommunityRule, Number(input.value)); changed(); };
      section.append(ruleLabel, valueLabel, button);
    }
    if (community.policy.lastDecision) {
      const result = document.createElement('p');
      result.dataset.voteResult = community.policy.lastDecision;
      result.textContent = `Last vote: ${community.policy.lastDecision}`;
      section.append(result);
    }
    root.append(section);
  }
}
