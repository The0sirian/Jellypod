import { createStore } from '../lib/store';
import { callMusicAssistant, listAllSpeakers, maStore, type Speaker } from './musicAssistant';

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
