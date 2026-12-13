import { Context, type SessionFlavor } from "grammy";
import type { Lang } from "../i18n/index.js";

export type BookingDraft = {
  serviceId?: number;
  masterId?: number;
  date?: string;
  time?: string;
  rescheduleId?: number;
};

export type SessionData = {
  lang?: Lang;
  awaitingFaqSearch?: boolean;
  awaitingBroadcast?: boolean;
  booking?: BookingDraft;
};

export type BotContext = Context & SessionFlavor<SessionData>;

export function clearFlow(session: SessionData): void {
  session.awaitingFaqSearch = false;
  session.awaitingBroadcast = false;
  delete session.booking;
}
