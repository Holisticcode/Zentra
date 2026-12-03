// Rows shared by Home, Calendar and Leads.
import { router } from 'expo-router';
import { Linking, Pressable, View } from 'react-native';
import { dialable, time } from '@/lib/format';
import type { CalItem, LeadLite } from '@/lib/types';
import { Icon } from './Icon';
import { Avatar, Pill, Text, tap } from './kit';
import { alpha, useTheme } from './theme';

export const KIND_COLOR: Record<string, string> = { meeting: '#6366F1', call: '#0EA5E9', follow_up: '#F59E0B', reminder: '#EC4899', task: '#10B981', done: '#334155', other: '#64748B' };
export function agendaColor(a: CalItem) {
  if (a.kind === 'task') return a.taskStatus === 'done' || a.taskStatus === 'closed' ? KIND_COLOR.done : KIND_COLOR.task;
  return a.kind === 'follow_up' ? KIND_COLOR.follow_up : KIND_COLOR[a.type] ?? KIND_COLOR.other;
}
export function openAgenda(a: CalItem) {
  if (a.kind === 'task') router.push(`/task/${a.id.replace(/^task-/, '')}`);
  else if (a.contactId) router.push(`/lead/${a.contactId}`);
}
export function AgendaRow({ a }: { a: CalItem }) {
  const { c } = useTheme();
  const color = agendaColor(a), done = a.kind === 'task' && (a.taskStatus === 'done' || a.taskStatus === 'closed');
  const kind = a.kind === 'task' ? (done ? 'Task done' : 'Task due') : a.kind === 'follow_up' ? 'Follow-up' : a.type.charAt(0).toUpperCase() + a.type.slice(1);
  return (
    <Pressable onPress={() => { tap(); openAgenda(a); }} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: pressed ? c.surface2 : 'transparent' })}>
      <View style={{ width: 46, alignItems: 'center' }}>
        <Text v="caption" tone="ink2">{a.allDay ? 'All day' : time(a.start)}</Text>
      </View>
      <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: color }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text v="strong" numberOfLines={1} style={done ? { textDecorationLine: 'line-through', color: c.ink3 } : undefined}>{a.title}</Text>
        <Text v="caption" tone="ink3" numberOfLines={1}>{kind}{a.contactName ? ` · ${a.contactName}` : ''}{a.location ? ` · ${a.location}` : ''}</Text>
      </View>
    </Pressable>
  );
}

export function LeadRow({ l, color, sub }: { l: LeadLite; color: string; sub?: string }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={() => { tap(); router.push(`/lead/${l.id}`); }} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: pressed ? c.surface2 : 'transparent' })}>
      <Avatar name={l.fullName} color={color} size={44} />
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text v="strong" numberOfLines={1}>{l.fullName}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pill label={l.stage} color={color} />
          <Text v="caption" tone="ink3" numberOfLines={1} style={{ flexShrink: 1 }}>{sub ?? l.course ?? l.source}</Text>
        </View>
      </View>
      {l.phone && (
        <Pressable onPress={() => { tap('medium'); void Linking.openURL(`tel:${dialable(l.phone!)}`); }} accessibilityLabel={`Call ${l.fullName}`} hitSlop={6}
          style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: alpha(c.ok, 0.14), alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="call" size={18} color={c.ok} />
        </Pressable>
      )}
    </Pressable>
  );
}
