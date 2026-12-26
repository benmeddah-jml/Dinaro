import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { billDueDate, formatDA } from './format';
import { billTypeNames } from './i18n';
import type { Bill, Language } from './types';

export const isNative = Capacitor.isNativePlatform();

function notificationId(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h) || 1;
}

let queue: Promise<void> = Promise.resolve();

/** Replace all scheduled bill reminders with ones matching the current bills. */
export function syncBillReminders(bills: Bill[], language: Language): void {
  if (!isNative) return;
  queue = queue.then(() => schedule(bills, language)).catch((e) => console.error('Reminders failed', e));
}

async function schedule(bills: Bill[], language: Language) {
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
