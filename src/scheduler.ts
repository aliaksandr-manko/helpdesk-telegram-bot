import { GrammyError, type Bot } from "grammy";
import type { ReminderKind } from "./booking/reminders.js";
import { reminderPlan } from "./booking/reminders.js";
import type { BotContext } from "./bot/context.js";
import { formatWhen, serviceName } from "./bot/present.js";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { isLang, t } from "./i18n/index.js";
import { logger } from "./logger.js";

const TICK_MS = 60_000;
const HOUR_MS = 60 * 60 * 1000;

async function claim(id: number, kind: ReminderKind): Promise<boolean> {
  const data = kind === "24h" ? { reminder24hSent: true } : { reminder2hSent: true };
  const where = kind === "24h"
    ? { id, status: "confirmed" as const, reminder24hSent: false }
    : { id, status: "confirmed" as const, reminder2hSent: false };
  const result = await prisma.booking.updateMany({ where, data });
  return result.count === 1;
}

async function release(id: number, kind: ReminderKind): Promise<void> {
  const data = kind === "24h" ? { reminder24hSent: false } : { reminder2hSent: false };
  await prisma.booking.update({ where: { id }, data });
}

export async function deliverReminders(bot: Bot<BotContext>, now = new Date()): Promise<void> {
  const until = new Date(now.getTime() + 24 * HOUR_MS);
  const bookings = await prisma.booking.findMany({
    where: {
      status: "confirmed",
      startsAt: { gt: now, lte: until },
      OR: [{ reminder24hSent: false }, { reminder2hSent: false }],
    },
    include: { user: true, service: true, master: true },
    orderBy: { startsAt: "asc" },
    take: 50,
  });

  for (const booking of bookings) {
    const plan = reminderPlan(booking, now);
    for (const kind of plan.skip) {
      await claim(booking.id, kind);
    }
    for (const kind of plan.send) {
      const claimed = await claim(booking.id, kind);
      if (!claimed) continue;
      const lang = isLang(booking.user.language) ? booking.user.language : "en";
      const text = t(lang, kind === "24h" ? "reminders.h24" : "reminders.h2", {
        business: config.businessName,
        service: serviceName(booking.service, lang),
        master: booking.master.name,
        when: formatWhen(booking.startsAt, lang, config.timeZone),
        id: booking.id,
      });
      try {
        await bot.api.sendMessage(booking.user.telegramId, text);
        logger.info({ bookingId: booking.id, kind }, "reminder sent");
      } catch (err) {
        if (err instanceof GrammyError && err.error_code === 403) {
          logger.info({ bookingId: booking.id }, "reminder skipped, user blocked the bot");
          continue;
        }
        await release(booking.id, kind);
        logger.error({ err, bookingId: booking.id, kind }, "reminder failed");
        if (err instanceof GrammyError && err.error_code === 429) return;
      }
    }
  }
}

export function startScheduler(bot: Bot<BotContext>): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await deliverReminders(bot);
    } catch (err) {
      logger.error({ err }, "reminder tick failed");
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => void tick(), TICK_MS);
  void tick();
  return () => clearInterval(timer);
}
