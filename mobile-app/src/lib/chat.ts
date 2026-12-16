import type { Home } from './types';

export type Attachment = { id: string; name: string; size: number; mime: string | null };
export type Person = { id: string; name: string; color: string; designation: string | null; presence: 'online' | 'away' | 'offline'; lastSeenAt: string | null };
export type Channel = {
  id: string; kind: 'direct' | 'group' | 'general'; name: string | null; isAdmin: boolean; memberIds: string[]; unread: number; mentioned: number; lastMessageAt: string;
  last: { body: string; member_id: string | null; created_at: string; attachment: Attachment | null } | null;
};
export type Channels = { channels: Channel[]; people: Person[] };
export type Message = { id: string; memberId: string | null; body: string; createdAt: string; attachment: Attachment | null; mentions: string[] };
export type Read = { memberId: string; lastReadAt: string };

/** The other person in a direct conversation. */
export const other = (ch: Channel, me: string | null | undefined) => ch.memberIds.find((x) => x !== me);
export const channelName = (ch: Channel, list: Channels, home: Home | null) => {
  if (ch.kind !== 'direct') return ch.name || 'Group';
  const id = other(ch, home?.me.id);
  return list.people.find((p) => p.id === id)?.name ?? home?.team.find((m) => m.id === id)?.name ?? 'Former team member';
};
