// Browser notifications (the web UI in a browser, for example a server over the Dreamshift network): one system notification
// when a task newly lands in Needs you while the tab is in the background. Needs HTTPS or localhost.
import type { Task } from './api.ts';
import { t as tr } from './i18n.ts';

/** 'on': allowed; 'ask': the browser can ask; 'off': not possible here (no API, insecure page or blocked). */
export function canNotify(): 'on' | 'ask' | 'off' {
  if (typeof Notification === 'undefined' || !window.isSecureContext) return 'off';
  return Notification.permission === 'granted' ? 'on' : Notification.permission === 'default' ? 'ask' : 'off';
}

let seen: Set<string> | null = null;
let later = new Set<string>(); // the chats in Later at the last call

const WHY: Record<string, string> = {
  ask: 'has a question',
  done: 'is done',
  limit: 'hit a usage limit',
  error: 'stopped with an error',
  reply: 'waits for your reply',
  stopped: 'waits for your reply', // its reminder is due
};

/** Tasks that are new in Needs you since the last call. The first call only remembers the list. A chat the person
 *  stopped counts only when its reminder is due: it was in Later (`reminders`) at the last call. */
export function newInNeedsInput(input: Task[], reminders: Task[] = []): Task[] {
  const ids = new Set(input.map((t) => t.id));
  const fresh = seen ? input.filter((t) => !seen!.has(t.id) && (t.pending !== 'stopped' || later.has(t.id))) : [];
  seen = ids;
  later = new Set(reminders.map((t) => t.id));
  return fresh;
}

/** A system notification for a task that newly needs the person while the tab is in the background; a click brings
 *  the tab forward and opens that task (`open`). Returns the tasks that are new in Needs you (for the chime). */
export function notifyNew(input: Task[], reminders: Task[], open?: (id: string) => void): Task[] {
  const fresh = newInNeedsInput(input, reminders);
  if (!fresh.length || canNotify() !== 'on' || !document.hidden) return fresh;
  const t = fresh[0];
  const more = fresh.length > 1 ? tr(' (+{n} more)', { n: fresh.length - 1 }) : '';
  showChat(`${t.title}${more}`, { body: tr('Needs you: {why}', { why: tr(WHY[t.pending ?? ''] ?? 'needs you') }), tag: `taskdesk-${t.id}` }, t.id, open);
  return fresh;
}

/** Multiplayer: a teammate replied on or answered one of my tasks. A system notification while the tab is in the
 *  background (true); otherwise false, and the app shows it as a toast. Its click brings the tab forward and opens
 *  that task (`open`). */
export function notifyTeammate(text: string, taskId: string, open?: (id: string) => void): boolean {
  if (canNotify() !== 'on' || !document.hidden) return false;
  showChat(text, { tag: `taskdesk-mate-${taskId}` }, taskId, open);
  return true;
}

/** A system notification about a chat: a click brings the tab forward and opens it (`open`). */
export function showChat(title: string, opts: NotificationOptions, taskId: string, open?: (id: string) => void) {
  const n = new Notification(title, opts);
  n.onclick = () => {
    window.focus();
    open?.(taskId);
    n.close();
  };
}
