import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { CapacitorCalendar } from '@ebarooni/capacitor-calendar';
import { billDueDate, formatDA } from './format';
import { billTypeNames } from './i18n';
import type { Bill, BillType, Debt, Language } from './types';

/** Symbol and calendar color of each bill type. */
const BILL_STYLE: Record<BillType, [string, string]> = {
  electricity: ['⚡', '#FDD835'],
  water: ['💧', '#1E88E5'],
  internet: ['🌐', '#8E24AA'],
  phone: ['📱', '#43A047'],
  rent: ['🏠', '#6D4C41'],
  bank_interest: ['🏦', '#546E7A'],
  charity: ['🤲', '#D81B60'],
  other: ['📌', '#FB8C00'],
};

export const isNative = Capacitor.isNativePlatform();

function notificationId(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h) || 1;
}

let queue: Promise<void> = Promise.resolve();

/** Replace all scheduled bill reminders with ones matching the current bills. */
export function syncBillReminders(bills: Bill[], debts: Debt[], language: Language): void {
  if (!isNative) return;
  queue = queue.then(() => schedule(bills, debts, language)).catch((e) => console.error('Reminders failed', e));
}

/** Ask once at launch so later reminders can be delivered. */
export async function askNotificationPermission(): Promise<void> {
  if (!isNative) return;
  const { display } = await LocalNotifications.checkPermissions();
  if (display.startsWith('prompt')) await LocalNotifications.requestPermissions();
}

/** One reminder the day before a debt is due and one on the day, at 9:00. */
function debtReminders(debts: Debt[], language: Language) {
  return debts.flatMap((debt) => {
    if (debt.is_settled || !debt.due_date) return [];
    const [y, m, d] = debt.due_date.split('-').map(Number);
    const mine = debt.direction === 'owed_by_me';
    const title = language === 'ar' ? (mine ? 'موعد تسديد دين' : 'موعد استلام دين') : mine ? 'Dette à payer' : 'Dette à recevoir';
    return [1, 0].flatMap((before) => {
      const at = new Date(y, m - 1, d - before, 9, 0);
      if (at.getTime() <= Date.now()) return [];
      return [{
        id: notificationId(`${debt.id}-${before}`),
        title,
        body: `${debt.person_name} · ${formatDA(debt.amount)} · ${d}/${m}`,
        schedule: { at, allowWhileIdle: true },
      }];
    });
  });
}

async function schedule(bills: Bill[], debts: Debt[], language: Language) {
  const { notifications: pending } = await LocalNotifications.getPending();
  if (pending.length) await LocalNotifications.cancel({ notifications: pending });

  const upcoming = bills.flatMap((bill) => {
    if (bill.is_paid || bill.reminder_days === null) return [];
    const due = billDueDate(bill.period_month, bill.due_day);
    if (!due) return [];
    const at = new Date(due.getFullYear(), due.getMonth(), due.getDate() - bill.reminder_days, 9, 0);
    if (at.getTime() <= Date.now()) return [];
    const name = bill.custom_name || billTypeNames[bill.type][language];
    const date = `${due.getDate()}/${due.getMonth() + 1}`;
    return [{
      id: notificationId(bill.id),
      title: language === 'ar' ? 'تذكير بفاتورة' : 'Rappel de facture',
      body: `${name} · ${formatDA(bill.amount)} · ${date}`,
      schedule: { at, allowWhileIdle: true },
    }];
  });
  upcoming.push(...debtReminders(debts, language));
  if (!upcoming.length) return;

  let { display } = await LocalNotifications.checkPermissions();
  if (display !== 'granted') ({ display } = await LocalNotifications.requestPermissions());
  if (display === 'granted') await LocalNotifications.schedule({ notifications: upcoming });
}

/** Blob downloads do nothing inside the Android WebView, so share the file instead. */
export async function shareTextFile(filename: string, text: string): Promise<void> {
  const { uri } = await Filesystem.writeFile({
    path: filename,
    data: text,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  });
  await Share.share({ title: filename, files: [uri] });
}

type Events = Record<string, { id: string; sig: string }>;
let calendarQueue: Promise<void> = Promise.resolve();

/** Keep one calendar event for every bill that asked for it. */
export function syncBillCalendar(bills: Bill[], language: Language): void {
  if (!isNative) return;
  calendarQueue = calendarQueue.then(() => syncEvents(bills, language)).catch((e) => console.error('Calendar failed', e));
}

async function syncEvents(bills: Bill[], language: Language) {
  const events: Events = JSON.parse(localStorage.getItem('calendar_events') || '{}');
  const wanted = new Map<string, { title: string; start: number; color: string }>();
  for (const bill of bills) {
    const due = bill.calendar ? billDueDate(bill.period_month, bill.due_day) : null;
    if (!due) continue;
    const name = bill.custom_name || billTypeNames[bill.type][language];
    const [symbol, color] = BILL_STYLE[bill.type];
    const title = `${bill.is_paid ? '✓ ' : ''}${symbol} ${name} · ${formatDA(bill.amount)}`;
    wanted.set(bill.id, { title, color, start: new Date(due.getFullYear(), due.getMonth(), due.getDate(), 9).getTime() });
  }
  const sigOf = (w: { title: string; start: number; color: string }) => `${w.title}|${w.start}|${w.color}`;
  const stale = Object.keys(events).filter((k) => !wanted.has(k) || sigOf(wanted.get(k)!) !== events[k].sig);
  const missing = [...wanted.keys()].filter((k) => !events[k] || stale.includes(k));
  if (!stale.length && !missing.length) return;

  const { result } = await CapacitorCalendar.requestFullCalendarAccess();
  if (result !== 'granted') return;
  const save = () => localStorage.setItem('calendar_events', JSON.stringify(events));
  for (const key of stale) {
    // The person may already have removed the event in the calendar app.
    await CapacitorCalendar.deleteEvent({ id: events[key].id }).catch(() => undefined);
    delete events[key];
    save();
  }
  for (const key of missing) {
    const w = wanted.get(key)!;
    const { id } = await CapacitorCalendar.createEvent({ title: w.title, color: w.color, startDate: w.start, endDate: w.start + 3600000 });
    events[key] = { id, sig: sigOf(w) };
    save();
  }
}
