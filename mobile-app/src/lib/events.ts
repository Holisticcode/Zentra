import { addDays, ymd } from './format';
import { api } from './api';
import type { CalItem } from './types';
import type { Form } from '@/ui/Editor';

const REMIND = [['0', 'At the start'], ['5', '5 min before'], ['15', '15 min before'], ['30', '30 min before'], ['60', '1 hour before'], ['1440', '1 day before']].map(([id, name]) => ({ id, name }));
const TYPES = [['meeting', 'Meeting'], ['call', 'Call'], ['follow_up', 'Follow-up'], ['reminder', 'Reminder'], ['other', 'Other']].map(([id, name]) => ({ id, name }));

/** The form for a new event, or for changing one. `start` values are exact moments. */
export function eventForm(e: Partial<CalItem> & { day?: string }): Form {
  const start = e.start ?? new Date(`${e.day ?? ymd(addDays(new Date(), 1))}T09:00:00`).toISOString();
  const { id } = e;
  const reminder = e.reminderMin === undefined ? '15' : e.reminderMin === null ? null : String(e.reminderMin);
  return {
    title: id ? 'Edit event' : 'New event',
    hint: e.contactName ? `With ${e.contactName}` : undefined,
    fields: 'title type allDay:bool start:time! end:time! location description:long memberIds:many reminderMin:pick',
    labels: { memberIds: 'People', reminderMin: 'Remind people', description: 'Notes' },
    choices: { type: TYPES, reminderMin: REMIND.some((r) => r.id === reminder) || !reminder ? REMIND : [...REMIND, { id: reminder, name: `${reminder} min before` }] },
    values: {
      type: 'meeting', allDay: false, memberIds: [], title: '', location: '', description: '', ...pick(e), start, end: e.end ?? new Date(+new Date(start) + 3_600_000).toISOString(), reminderMin: reminder,
    },
    path: id ? `/api/events/${id}` : '/api/events', method: id ? 'PATCH' : 'POST', label: id ? 'Save' : 'Add event',
    remove: id ? { label: 'Delete event', title: `Delete “${e.title}”?`, body: 'It’s removed for everyone invited.', run: () => api(`/api/events/${id}`, { method: 'DELETE' }) } : undefined,
  };
}
const KEEP = ['title', 'type', 'allDay', 'location', 'description', 'memberIds', 'contactId'] as const;
const pick = (e: Partial<CalItem>) => Object.fromEntries(KEEP.filter((k) => e[k] !== undefined && e[k] !== null).map((k) => [k, e[k]]));
