// Task statuses and priorities, with the same names and colours as the website.
export const STATUS: Record<string, { label: string; color: string }> = {
  todo: { label: 'To do', color: '#64748B' }, in_progress: { label: 'In progress', color: '#3B82F6' }, review: { label: 'Review', color: '#A855F7' },
  done: { label: 'Done', color: '#16A34A' }, closed: { label: 'Closed', color: '#334155' },
};
export const PRIORITY: Record<string, { label: string; color: string }> = {
  urgent: { label: 'Urgent', color: '#E5484D' }, high: { label: 'High', color: '#F97316' }, normal: { label: 'Normal', color: '#3B82F6' }, low: { label: 'Low', color: '#94A3B8' },
};
export const finished = (s: string) => s === 'done' || s === 'closed';
