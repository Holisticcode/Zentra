import { router } from 'expo-router';
import { open } from './modules';

/** Website links inside notifications, turned into the matching app screen. */
export function openLink(link: string | null) {
  if (!link) return;
  const u = new URL(link, 'https://x');
  if (u.pathname === '/notifications') return router.push('/notifications');
  const task = u.searchParams.get('task');
  if (u.pathname.startsWith('/tasks') && task) return router.push(`/task/${task}`);
  if (u.pathname.startsWith('/tasks')) return router.push('/tasks');
  const lead = u.pathname.match(/^\/(?:leads|contacts)\/([\w-]+)/)?.[1] ?? u.searchParams.get('lead') ?? u.searchParams.get('contact');
  if (lead) return router.push(`/lead/${lead}`);
  if (u.pathname.startsWith('/leads') || u.pathname.startsWith('/contacts')) return router.push('/leads');
  if (u.pathname.startsWith('/issues')) { const p = u.searchParams.get('p'); return router.push(p ? `/issues/${encodeURIComponent(p)}` : '/issues'); }
  if (u.pathname.startsWith('/todo')) return router.push('/todo');
  if (u.pathname.startsWith('/calendar')) return router.push('/calendar');
  if (u.pathname.startsWith('/follow-ups')) return open('followups');
  open(u.pathname.slice(1), u.searchParams.get('c') ?? u.searchParams.get('project') ?? '');
}
