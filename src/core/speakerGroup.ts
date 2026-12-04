import { createStore } from '../lib/store';
import { callMusicAssistant, listAllSpeakers, maStore, saveMusicAssistant, type SavedGroup, type Speaker } from './musicAssistant';

/** The speakers that can join this one, and which already have. */
export const groupStore = createStore<{ members: string[] }>({ members: [] });

export async function loadGroup(leaderId: string): Promise<Speaker[]> {
  const all = await listAllSpeakers();
  const leader = all.find((s) => s.player_id === leaderId);
  if (!leader) throw new Error('Speaker not available');
  const members = leader.group_members ?? [];
  groupStore.set({ members });
  const { hidden } = maStore.get();
  // can_group_with holds player ids, or a provider when all of its players can group with each other.
  const can = new Set(leader.can_group_with ?? []);
  return all.filter((s) => s.player_id !== leaderId && (members.includes(s.player_id)
    || (!hidden.includes(s.player_id) && (can.has(s.player_id) || (!!s.provider && can.has(s.provider))))));
}

export async function toggleMember(leaderId: string, id: string) {
  const { members } = groupStore.get();
  const joined = members.includes(id);
  await callMusicAssistant('players/cmd/set_members', {
    target_player: leaderId, [joined ? 'player_ids_to_remove' : 'player_ids_to_add']: [id],
  });
  groupStore.set({ members: joined ? members.filter((m) => m !== id) : [...members, id] });
}

export interface MemberVolume { id: string; name: string; volume: number }

/** The speaker and those playing along, each with its volume (0..1). */
export async function groupVolumes(leaderId: string): Promise<MemberVolume[]> {
  const all = await listAllSpeakers();
  const members = all.find((s) => s.player_id === leaderId)?.group_members ?? [];
  return [leaderId, ...members.filter((m) => m !== leaderId)].flatMap((id) => {
    const s = all.find((x) => x.player_id === id);
    return s ? [{ id, name: s.name, volume: (s.volume_level ?? 0) / 100 }] : [];
  });
}

/** Keeps the group as it is now, under this name (the same name replaces it). */
export const saveGroup = (name: string, leader: string) => saveMusicAssistant({
  groups: [...maStore.get().groups.filter((g) => g.name !== name), { name, leader, members: groupStore.get().members.filter((m) => m !== leader) }],
});

export const deleteGroup = (name: string) => saveMusicAssistant({ groups: maStore.get().groups.filter((g) => g.name !== name) });

/** Makes the leader's group exactly the saved one and returns the leader. Speakers that are away are left out. */
export async function applyGroup(group: SavedGroup): Promise<Speaker> {
  const all = await listAllSpeakers();
  const leader = all.find((s) => s.player_id === group.leader);
  if (!leader) throw new Error('Speaker not available');
  const now = (leader.group_members ?? []).filter((id) => id !== group.leader);
  const add = group.members.filter((id) => !now.includes(id) && all.some((s) => s.player_id === id));
  const remove = now.filter((id) => !group.members.includes(id));
  if (add.length || remove.length) {
    await callMusicAssistant('players/cmd/set_members', { target_player: group.leader, player_ids_to_add: add, player_ids_to_remove: remove });
  }
  return leader;
}
