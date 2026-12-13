import { InlineKeyboard, type Bot } from "grammy";
import { buildBusyByDay } from "../booking/day-plan.js";
import { canChange, datesWithSlots, generateSlots } from "../booking/availability.js";
import { cancelOwnedBooking, saveBooking } from "../booking/store.js";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { t, type Lang } from "../i18n/index.js";
import { logger } from "../logger.js";
import { addDays, isoWeekday, isValidISODate, localDateISO, localMinutes, parseMinutes, zonedDateTime } from "../time.js";
import type { BookingDraft, BotContext } from "./context.js";
import { columns, mainMenu } from "./keyboards.js";
import { formatDayLabel, formatPrice, formatWhen, serviceName } from "./present.js";
import { ack, showScreen } from "./ui.js";
import { ensureUser, type Customer } from "./users.js";

const NOTICE_MS = () => config.cancelNoticeHours * 60 * 60 * 1000;

function backRow(lang: Lang, data: string) {
  return [{ label: t(lang, "common.back"), data }];
}

async function loadOffer(draft: BookingDraft) {
  if (!draft.serviceId || !draft.masterId) return null;
  const now = new Date();
  const today = localDateISO(now, config.timeZone);
  const from = zonedDateTime(today, "00:00", config.timeZone);
  const last = addDays(today, config.bookingDays - 1);
  const to = zonedDateTime(addDays(last, 1), "00:00", config.timeZone);

  const service = await prisma.service.findFirst({ where: { id: draft.serviceId, active: true } });
  const master = await prisma.master.findFirst({
    where: {
      id: draft.masterId,
      active: true,
      services: { some: { serviceId: draft.serviceId } },
    },
  });
  if (!service || !master) return null;

  const [hours, bookings] = await Promise.all([
    prisma.workingHours.findMany({ where: { masterId: master.id } }),
    prisma.booking.findMany({
      where: {
        masterId: master.id,
        status: "confirmed",
        startsAt: { lt: to },
        endsAt: { gt: from },
        ...(draft.rescheduleId ? { id: { not: draft.rescheduleId } } : {}),
      },
    }),
  ]);

  const dayList = Array.from({ length: config.bookingDays }, (_, index) => addDays(today, index));
  return {
    service,
    master,
    now,
    today,
    nowMin: localMinutes(now, config.timeZone),
    hoursByWeekday: new Map(hours.map((row) => [row.weekday, { startMin: row.startMin, endMin: row.endMin }])),
    busyByDay: buildBusyByDay(bookings, dayList, config.timeZone),
  };
}

async function openServices(ctx: BotContext, user: Customer): Promise<void> {
  ctx.session.awaitingFaqSearch = false;
  ctx.session.awaitingBroadcast = false;
  ctx.session.booking = {};
  const services = await prisma.service.findMany({ where: { active: true }, orderBy: { id: "asc" } });
  await ack(ctx);
  if (services.length === 0) {
    await showScreen(ctx, t(user.language, "booking.noServices"), mainMenu(user.language));
    return;
  }
  await showScreen(
    ctx,
    t(user.language, "booking.pickService"),
    columns(
      services.map((service) => ({
        label: `${serviceName(service, user.language)} · ${service.durationMin} min`,
        data: `book:s:${service.id}`,
      })),
      1,
      backRow(user.language, "nav:menu"),
    ),
  );
}

async function openMasters(ctx: BotContext, user: Customer, serviceId: number): Promise<void> {
  const service = await prisma.service.findFirst({ where: { id: serviceId, active: true } });
  if (!service) {
    await openServices(ctx, user);
    return;
  }
  ctx.session.booking = { serviceId };
  const masters = await prisma.master.findMany({
    where: { active: true, services: { some: { serviceId } } },
    orderBy: { name: "asc" },
  });
  await ack(ctx);
  if (masters.length === 0) {
    await showScreen(
      ctx,
      t(user.language, "booking.noMasters"),
      columns([], 1, backRow(user.language, "book")),
    );
    return;
  }
  await showScreen(
    ctx,
    t(user.language, "booking.pickMaster", { service: serviceName(service, user.language) }),
    columns(
      masters.map((master) => ({ label: master.name, data: `book:m:${master.id}` })),
      1,
      backRow(user.language, "book"),
    ),
  );
}

async function openDates(ctx: BotContext, user: Customer): Promise<void> {
  const draft = ctx.session.booking;
  if (!draft?.serviceId || !draft.masterId) {
    await openServices(ctx, user);
    return;
  }
  if (draft.rescheduleId) {
    const owned = await prisma.booking.findFirst({
      where: { id: draft.rescheduleId, userId: user.telegramId, status: "confirmed" },
    });
    if (!owned) {
      await ack(ctx, t(user.language, "booking.notFound"), true);
      ctx.session.booking = {};
      await openServices(ctx, user);
      return;
    }
    if (!canChange(owned.startsAt, new Date(), NOTICE_MS())) {
      await ack(ctx, t(user.language, "booking.tooLate", { hours: config.cancelNoticeHours }), true);
      return;
    }
  }

  const offer = await loadOffer(draft);
  if (!offer) {
    await ack(ctx, t(user.language, "booking.restart"), true);
    await openServices(ctx, user);
    return;
  }
  const backTo = draft.rescheduleId ? "mybook" : "book:back:masters";
  const days = datesWithSlots({
    today: offer.today,
    horizonDays: config.bookingDays,
    hoursByWeekday: offer.hoursByWeekday,
    durationMin: offer.service.durationMin,
    stepMin: config.slotStepMin,
    nowMin: offer.nowMin,
    leadMin: config.minLeadMin,
    busyByDay: offer.busyByDay,
  });
  await ack(ctx);
  if (days.length === 0) {
    await showScreen(
      ctx,
      t(user.language, "booking.noDates", { days: config.bookingDays }),
      columns([], 1, backRow(user.language, backTo)),
    );
    return;
  }
  await showScreen(
    ctx,
    t(user.language, "booking.pickDate"),
    columns(
      days.map((day) => ({ label: formatDayLabel(day, user.language, config.timeZone), data: `book:d:${day}` })),
      2,
      backRow(user.language, backTo),
    ),
  );
}

async function openTimes(ctx: BotContext, user: Customer, day: string): Promise<void> {
  const draft = ctx.session.booking;
  if (!draft?.serviceId || !draft.masterId || !isValidISODate(day)) {
    await openServices(ctx, user);
    return;
  }
  const offer = await loadOffer(draft);
  if (!offer) {
    await ack(ctx, t(user.language, "booking.restart"), true);
    await openServices(ctx, user);
    return;
  }
  const allowedDays = datesWithSlots({
    today: offer.today,
    horizonDays: config.bookingDays,
    hoursByWeekday: offer.hoursByWeekday,
    durationMin: offer.service.durationMin,
    stepMin: config.slotStepMin,
    nowMin: offer.nowMin,
    leadMin: config.minLeadMin,
    busyByDay: offer.busyByDay,
  });
  if (!allowedDays.includes(day)) {
    await ack(ctx, t(user.language, "booking.noSlots"), true);
    await openDates(ctx, user);
    return;
  }

  draft.date = day;
  const weekday = isoWeekday(day);
  const hours = offer.hoursByWeekday.get(weekday);
  const visible = hours
    ? generateSlots({
        workStartMin: hours.startMin,
        workEndMin: hours.endMin,
        durationMin: offer.service.durationMin,
        stepMin: config.slotStepMin,
        busy: offer.busyByDay.get(day) ?? [],
        notBeforeMin: day === offer.today ? offer.nowMin + config.minLeadMin : undefined,
      })
    : [];
  await ack(ctx);
  if (visible.length === 0) {
    await showScreen(ctx, t(user.language, "booking.noSlots"), columns([], 1, backRow(user.language, "book:back:dates")));
    return;
  }
  await showScreen(
    ctx,
    t(user.language, "booking.pickTime", { date: formatDayLabel(day, user.language, config.timeZone) }),
    columns(
      visible.map((slot) => ({ label: slot.label, data: `book:t:${slot.label}` })),
      3,
      backRow(user.language, "book:back:dates"),
    ),
  );
}

async function openSummary(ctx: BotContext, user: Customer, time: string): Promise<void> {
  const draft = ctx.session.booking;
  if (!draft?.serviceId || !draft.masterId || !draft.date || parseMinutes(time) === null) {
    await openServices(ctx, user);
    return;
  }
  const offer = await loadOffer(draft);
  if (!offer) {
    await ack(ctx, t(user.language, "booking.restart"), true);
    await openServices(ctx, user);
    return;
  }
  const hours = offer.hoursByWeekday.get(isoWeekday(draft.date));
  if (!hours) {
    await ack(ctx, t(user.language, "booking.slotTaken"), true);
    await openDates(ctx, user);
    return;
  }
  const base = {
    workStartMin: hours.startMin,
    workEndMin: hours.endMin,
    durationMin: offer.service.durationMin,
    stepMin: config.slotStepMin,
    busy: offer.busyByDay.get(draft.date) ?? [],
  };
  const visible = generateSlots({
    ...base,
    notBeforeMin: draft.date === offer.today ? offer.nowMin + config.minLeadMin : undefined,
  });
  if (!visible.some((slot) => slot.label === time)) {
    const withoutLead = generateSlots(base);
    const key = withoutLead.some((slot) => slot.label === time) ? "booking.tooSoon" : "booking.slotTaken";
    await ack(ctx, t(user.language, key), true);
    await openTimes(ctx, user, draft.date);
    return;
  }

  draft.time = time;
  const startsAt = zonedDateTime(draft.date, time, config.timeZone);
  await ack(ctx);
  await showScreen(
    ctx,
    t(user.language, "booking.summary", {
      service: serviceName(offer.service, user.language),
      master: offer.master.name,
      when: formatWhen(startsAt, user.language, config.timeZone),
      duration: offer.service.durationMin,
      price: formatPrice(offer.service.priceCents, config.currency, user.language),
    }),
    new InlineKeyboard()
      .text(t(user.language, "common.confirm"), "book:ok")
      .text(t(user.language, "common.cancel"), "book:stop")
      .row()
      .text(t(user.language, "common.back"), "book:back:times"),
  );
}

async function confirm(ctx: BotContext, user: Customer): Promise<void> {
  const draft = ctx.session.booking;
  if (!draft?.serviceId || !draft.masterId || !draft.date || !draft.time) {
    await ack(ctx, t(user.language, "booking.restart"), true);
    await openServices(ctx, user);
    return;
  }
  // Re-check the slot immediately before the write. The transaction is the real lock.
  const offer = await loadOffer(draft);
  const hours = offer?.hoursByWeekday.get(isoWeekday(draft.date));
  const stillFree = offer && hours
    ? generateSlots({
        workStartMin: hours.startMin,
        workEndMin: hours.endMin,
        durationMin: offer.service.durationMin,
        stepMin: config.slotStepMin,
        busy: offer.busyByDay.get(draft.date) ?? [],
        notBeforeMin: draft.date === offer.today ? offer.nowMin + config.minLeadMin : undefined,
      }).some((slot) => slot.label === draft.time)
    : false;
  if (!offer || !stillFree) {
    await ack(ctx, t(user.language, "booking.slotTaken"), true);
    await openTimes(ctx, user, draft.date);
    return;
  }

  const startsAt = zonedDateTime(draft.date, draft.time, config.timeZone);
  const endsAt = new Date(startsAt.getTime() + offer.service.durationMin * 60 * 1000);
  const saved = await saveBooking({
    userId: user.telegramId,
    serviceId: draft.serviceId,
    masterId: draft.masterId,
    startsAt,
    endsAt,
    rescheduleId: draft.rescheduleId,
  });
  if (!saved.ok) {
    await ack(ctx, t(user.language, saved.reason === "taken" ? "booking.slotTaken" : "booking.restart"), true);
    if (saved.reason === "taken") await openTimes(ctx, user, draft.date);
    else await openServices(ctx, user);
    return;
  }

  const when = formatWhen(startsAt, user.language, config.timeZone);
  const moved = draft.rescheduleId !== undefined;
  delete ctx.session.booking;
  logger.info({ bookingId: saved.id, userId: user.telegramId, moved }, "booking saved");
  await ack(ctx);
  await showScreen(
    ctx,
    t(user.language, moved ? "booking.moved" : "booking.confirmed", { id: saved.id, when }),
  );
  await ctx.reply(t(user.language, "menu.title"), { reply_markup: mainMenu(user.language) });
}

async function showMine(ctx: BotContext, user: Customer): Promise<void> {
  const rows = await prisma.booking.findMany({
    where: { userId: user.telegramId, status: "confirmed", startsAt: { gt: new Date() } },
    include: { service: true, master: true },
    orderBy: { startsAt: "asc" },
    take: 10,
  });
  await ack(ctx);
  if (rows.length === 0) {
    await ctx.reply(t(user.language, "booking.none"), { reply_markup: mainMenu(user.language) });
    return;
  }
  await ctx.reply(t(user.language, "booking.myTitle"));
  for (const row of rows) {
    await ctx.reply(
      t(user.language, "booking.line", {
        id: row.id,
        when: formatWhen(row.startsAt, user.language, config.timeZone),
        service: serviceName(row.service, user.language),
        master: row.master.name,
      }),
      {
        reply_markup: new InlineKeyboard()
          .text(t(user.language, "booking.reschedule"), `mybook:r:${row.id}`)
          .text(t(user.language, "booking.cancel"), `mybook:x:${row.id}`),
      },
    );
  }
}

export function registerBooking(bot: Bot<BotContext>): void {
  bot.command("book", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    await openServices(ctx, user);
  });

  bot.command("bookings", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    await showMine(ctx, user);
  });

  bot.callbackQuery("book", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    await openServices(ctx, user);
  });

  bot.callbackQuery(/^book:s:(\d+)$/, async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    await openMasters(ctx, user, Number(ctx.match[1]));
  });

  bot.callbackQuery(/^book:m:(\d+)$/, async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    const draft = ctx.session.booking;
    if (!draft?.serviceId) {
      await openServices(ctx, user);
      return;
    }
    draft.masterId = Number(ctx.match[1]);
    delete draft.date;
    delete draft.time;
    await openDates(ctx, user);
  });

  bot.callbackQuery(/^book:d:(\d{4}-\d{2}-\d{2})$/, async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    await openTimes(ctx, user, ctx.match[1] ?? "");
  });

  bot.callbackQuery(/^book:t:(\d{2}:\d{2})$/, async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    await openSummary(ctx, user, ctx.match[1] ?? "");
  });

  bot.callbackQuery("book:ok", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    await confirm(ctx, user);
  });

  bot.callbackQuery("book:stop", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    delete ctx.session.booking;
    await ack(ctx);
    await showScreen(ctx, t(user.language, "booking.aborted"), mainMenu(user.language));
  });

  bot.callbackQuery("book:back:masters", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    const serviceId = ctx.session.booking?.serviceId;
    if (!serviceId) {
      await openServices(ctx, user);
      return;
    }
    await openMasters(ctx, user, serviceId);
  });

  bot.callbackQuery("book:back:dates", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    await openDates(ctx, user);
  });

  bot.callbackQuery("book:back:times", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    const day = ctx.session.booking?.date;
    if (!day) {
      await openDates(ctx, user);
      return;
    }
    await openTimes(ctx, user, day);
  });

  bot.callbackQuery("mybook", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    await showMine(ctx, user);
  });

  bot.callbackQuery(/^mybook:x:(\d+)$/, async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    const id = Number(ctx.match[1]);
    const booking = await prisma.booking.findFirst({
      where: { id, userId: user.telegramId, status: "confirmed" },
    });
    await ack(ctx);
    if (!booking) {
      await ctx.reply(t(user.language, "booking.notFound"));
      return;
    }
    await showScreen(
      ctx,
      t(user.language, "booking.cancelConfirm", {
        id,
        when: formatWhen(booking.startsAt, user.language, config.timeZone),
      }),
      new InlineKeyboard()
        .text(t(user.language, "common.confirm"), `mybook:xok:${id}`)
        .text(t(user.language, "common.back"), "mybook"),
    );
  });

  bot.callbackQuery(/^mybook:xok:(\d+)$/, async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    const id = Number(ctx.match[1]);
    const result = await cancelOwnedBooking(user.telegramId, id, new Date(), NOTICE_MS());
    if (!result.ok) {
      const key = result.reason === "late" ? "booking.tooLate" : "booking.notFound";
      const vars = result.reason === "late" ? { hours: config.cancelNoticeHours } : undefined;
      await ack(ctx, t(user.language, key, vars), true);
      return;
    }
    logger.info({ bookingId: id, userId: user.telegramId }, "booking cancelled");
    await ack(ctx);
    await showScreen(ctx, t(user.language, "booking.cancelled", { id }), mainMenu(user.language));
  });

  bot.callbackQuery(/^mybook:r:(\d+)$/, async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    const id = Number(ctx.match[1]);
    const booking = await prisma.booking.findFirst({
      where: { id, userId: user.telegramId, status: "confirmed" },
      include: { service: true, master: true },
    });
    if (!booking || !booking.service.active || !booking.master.active) {
      await ack(ctx, t(user.language, "booking.notFound"), true);
      return;
    }
    if (!canChange(booking.startsAt, new Date(), NOTICE_MS())) {
      await ack(ctx, t(user.language, "booking.tooLate", { hours: config.cancelNoticeHours }), true);
      return;
    }
    ctx.session.awaitingFaqSearch = false;
    ctx.session.awaitingBroadcast = false;
    ctx.session.booking = {
      serviceId: booking.serviceId,
      masterId: booking.masterId,
      rescheduleId: booking.id,
    };
    await openDates(ctx, user);
  });
}
