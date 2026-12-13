const HOUR_MS = 60 * 60 * 1000;

export type ReminderKind = "24h" | "2h";

export type ReminderPlan = {
  send: ReminderKind[];
  /** Mark these as sent without a message, so a late start does not keep retrying them. */
  skip: ReminderKind[];
};

type ReminderBooking = {
  startsAt: Date;
  status: "confirmed" | "cancelled";
  reminder24hSent: boolean;
  reminder2hSent: boolean;
};

/**
 * Day-before note while the visit is still more than 2 hours away.
 * Inside the last 2 hours we only send the short reminder, and we skip the
 * day-before note so a restart does not deliver both at once.
 */
export function reminderPlan(booking: ReminderBooking, now: Date): ReminderPlan {
  if (booking.status !== "confirmed") return { send: [], skip: [] };
  const until = booking.startsAt.getTime() - now.getTime();
  if (until <= 0) return { send: [], skip: [] };

  const send: ReminderKind[] = [];
  const skip: ReminderKind[] = [];
  if (!booking.reminder24hSent) {
    if (until <= 24 * HOUR_MS && until > 2 * HOUR_MS) send.push("24h");
    else if (until <= 2 * HOUR_MS) skip.push("24h");
  }
  if (!booking.reminder2hSent && until <= 2 * HOUR_MS) send.push("2h");
  return { send, skip };
}
