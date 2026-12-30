export type Stage = { key: string; color: string; hint: string; closed: boolean };
export type Member = { id: string; name: string; color: string };
export type Company = { id: number; name: string; role: string; blocked: boolean };
export type CalItem = {
  id: string; kind: 'event' | 'follow_up' | 'task'; type: string; title: string; start: string; end: string; allDay: boolean;
  contactId?: string | null; contactName?: string | null; memberIds: string[]; location?: string | null; description?: string | null;
  taskStatus?: string; priority?: string;
};
export type LeadLite = { id: string; fullName: string; stage: string; phone: string | null; email: string | null; course: string | null; source: string; createdAt: string; nextFollowUp: string | null };
/** What deleting your account would do (from /api/auth/delete). */
export type DeletionPlan = { deletes: { id: number; name: string; people: number; leads: number }[]; leaves: { id: number; name: string }[] };
export type Home = {
  me: { id: string | null; name: string; email: string | null; role: string; isOwner: boolean; perms: Record<string, number> };
  company: { id: number; name: string; brandColor: string; logo: string | null; country: string | null };
  callOutcomes: { label: string; stage: string; outcome: string; followUpDays: number | null }[];
  companies: Company[];
  stages: Stage[];
  team: Member[];
  counts: { newToday: number | null; followupsToday: number | null; followupsOverdue: number | null; uncalled: number | null; tasksToday: number; tasksOverdue: number; tasksOpen: number; unread: number };
  agenda: CalItem[];
  recentLeads: LeadLite[];
  today: string;
  /** Missing from servers older than this app version. */
  licence?: { payment: 'ok' | 'due' | 'overdue' | 'blocked'; daysLeft: number; graceLeft: number; validUntil: string; payUrl: string };
};
export type Lead = LeadLite & {
  outcomeReason: string | null; callAttempts: number; recentContactAt: string | null; enquirySource: string | null; whenToStart: string | null;
  bestTimeToCall: string | null; campus: string | null; location: string | null; description: string | null; adCampaign: string | null; formName: string | null;
  owner: { id: string; name: string; color: string } | null; ownerId: string | null; stageUpdatedAt: string;
  notes?: { id: string; body: string; author: string; createdAt: string }[];
  activities?: { id: string; type: string; actor: string; title: string; detail: string | null; createdAt: string }[];
};
export type Task = {
  id: string; title: string; description: string | null; status: string; priority: string; dueDate: string | null; startDate: string | null;
  projectId: string | null; assigneeIds: string[]; createdBy: string | null; noteCount: number; lastNote: string | null; timeSec: number;
  completedAt: string | null; assignedAt: string | null; notesHidden?: boolean;
};
export type TaskDetail = Task & {
  comments: { id: string; author: string; body: string; createdAt: string; memberId: string | null; editedAt?: string | null }[];
  canManageNotes?: boolean;
  myTimer?: { taskId: string; startedAt: string; title: string } | null;
};
export type Project = { id: string; code: string | null; name: string; color: string; archived: boolean; status: string };
export type Notification = { id: string; kind: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string };
export type Todo = { id: string; source: 'todo' | 'task'; title: string; memberIds: string[]; createdBy: string | null; dueDate: string | null; remarks: string | null; critical: boolean; priority: string; status: 'open' | 'done'; createdAt: string };
export type SharedProject = { id: string; key: string; app: 'Zentra' | 'Taskboard'; status: string; project: string; code: string | null; company: string; invitedBy: string; at: string };
export type IssueProjects = { own: { id: string; code: string | null; name: string; status: string; open: number }[]; canIssues: boolean; shared: SharedProject[]; remoteError: string | null };
export type IssueStatus = { id: string; name: string; color: string; done: boolean; ownerOnly: boolean };
export type Issue = {
  id: string; n: number; title: string; ownerRemarks: string | null; teamRemarks: string | null; dueDate: string | null; statusId: string | null;
  assignee: string | null; assigneeName: string | null; raisedBy: string | null; raisedByName: string | null; completedAt: string | null; createdAt: string; updatedAt: string; events: number;
  can: { edit: string[]; final: boolean; delete: boolean };
};
export type IssueBoard = {
  project: { id: string; code: string | null; name: string; clientName?: string | null; startDate: string | null; endDate: string | null; status: string; ownerName: string | null };
  statuses: IssueStatus[]; issues: Issue[]; counts: Record<string, number>; overdue: number; total: number;
  people: { ref: string; name: string }[]; side: 'team' | 'shared'; me: string; can: { add: boolean; share: boolean; statuses: boolean; final: boolean }; app?: string;
};
