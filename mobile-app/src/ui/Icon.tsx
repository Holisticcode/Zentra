// One icon set for both phones: SF Symbols on iPhone, Material Symbols on Android (and web).
import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import type { ColorValue } from 'react-native';

const MAP = {
  home: ['house.fill', 'home'], leads: ['person.2.fill', 'group'], tasks: ['checklist', 'checklist'], calendar: ['calendar', 'calendar_month'],
  more: ['ellipsis.circle', 'more_horiz'], call: ['phone.fill', 'call'], mail: ['envelope.fill', 'mail'], chat: ['message.fill', 'chat'],
  sms: ['text.bubble.fill', 'sms'], search: ['magnifyingglass', 'search'], add: ['plus', 'add'], check: ['checkmark.circle.fill', 'check_circle'],
  circle: ['circle', 'radio_button_unchecked'], person: ['person.crop.circle', 'person'], bell: ['bell.fill', 'notifications'],
  logout: ['rectangle.portrait.and.arrow.right', 'logout'], bug: ['ladybug.fill', 'bug_report'], chevron: ['chevron.right', 'chevron_right'],
  back: ['chevron.left', 'chevron_left'], clock: ['clock.fill', 'schedule'], building: ['building.2.fill', 'apartment'], swap: ['arrow.left.arrow.right', 'swap_horiz'],
  close: ['xmark', 'close'], edit: ['pencil', 'edit'], bolt: ['bolt.fill', 'bolt'], trend: ['chart.line.uptrend.xyaxis', 'trending_up'],
  folder: ['folder.fill', 'folder'], flag: ['flag.fill', 'flag'], send: ['paperplane.fill', 'send'], warning: ['exclamationmark.triangle.fill', 'warning'],
  history: ['clock.arrow.circlepath', 'history'], web: ['safari.fill', 'language'], today: ['sun.max.fill', 'today'], alarm: ['alarm.fill', 'alarm'],
  lock: ['lock.fill', 'lock'], personAdd: ['person.badge.plus', 'person_add'], taskAdd: ['plus.circle.fill', 'add_task'], list: ['list.bullet', 'format_list_bulleted'],
  refresh: ['arrow.clockwise', 'refresh'], event: ['calendar.badge.clock', 'event'], note: ['note.text', 'edit'], done: ['checkmark', 'check'],
  filter: ['line.3.horizontal.decrease.circle', 'filter_list'], move: ['arrow.right.circle', 'arrow_forward'], attach: ['paperclip', 'attach_file'], copy: ['doc.on.doc', 'content_copy'],
  trash: ['trash', 'delete'], repeat: ['repeat', 'repeat'], group: ['person.3.fill', 'groups'], share: ['square.and.arrow.up', 'share'],
  open: ['arrow.up.right.square', 'open_in_new'], dot: ['circle.fill', 'circle'], dashboard: ['square.grid.2x2.fill', 'dashboard'],
} as const satisfies Record<string, readonly [SFSymbol, AndroidSymbol]>;

export type IconName = keyof typeof MAP;

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: ColorValue }) {
  const [ios, android] = MAP[name];
  return <SymbolView name={{ ios, android, web: android }} size={size} tintColor={color} />;
}
