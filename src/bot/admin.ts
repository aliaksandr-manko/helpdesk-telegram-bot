import { GrammyError, type Bot } from "grammy";
import { Prisma } from "@prisma/client";
import {
  parseAddService,
  parseHours,
  parseIdPair,
  parseMasterName,
  parseRemoveHours,
  parseSingleId,
} from "../admin/parse.js";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { t, weekdayLabel, type Lang } from "../i18n/index.js";
import { logger } from "../logger.js";
import { BROADCAST_MAX, cleanText } from "../text-check.js";
import { addDays, formatMinutes, localDateISO, zonedDateTime } from "../time.js";
import { sleep } from "../util.js";
import type { BotContext } from "./context.js";
import { clearFlow } from "./context.js";
import { formatPrice, serviceName } from "./present.js";
import { ensureUser, type Customer } from "./users.js";

async function guard(ctx: BotContext): Promise<Customer | null> {
  if (!ctx.from) return null;
  if (!config.adminIds.has(String(ctx.from.id))) {
    if (ctx.chat?.type === "private") {
      const user = await ensureUser(ctx);
      await ctx.reply(t(user?.language ?? "en", "errors.useMenu"));
    }
    return null;
  }
  if (ctx.chat?.type !== "private") {
    await ctx.reply(t(config.operatorLanguage, "errors.privateOnly"));
    return null;
  }
  return ensureUser(ctx);
}

async function replyLong(ctx: BotContext, text: string): Promise<void> {
  const lines = text.split("\n");
  let chunk = "";
  for (const line of lines) {
    const next = chunk ? `${chunk}\n${line}` : line;
    if (next.length > 3500 && chunk) {
      await ctx.reply(chunk);
      chunk = line;
    } else {
      chunk = next;
    }
  }
  if (chunk) await ctx.reply(chunk);
}

function stateLabel(lang: Lang, active: boolean): string {
  return t(lang, active ? "admin.active" : "admin.inactive");
}

export async function sendBroadcast(ctx: BotContext, raw: string): Promise<void> {
  const user = await ensureUser(ctx);
  if (!user || !config.adminIds.has(user.telegramId)) return;
  ctx.session.awaitingBroadcast = false;
  if (raw.trim().startsWith("/")) {
    await ctx.reply(t(user.language, "admin.badArgs"));
    return;
  }
  const cleaned = cleanText(raw, BROADCAST_MAX);
  if (!cleaned.ok) {
    await ctx.reply(t(user.language, "admin.badArgs"));
    return;
  }

  const targets = await prisma.user.findMany({
    where: { broadcastOptIn: true },
    select: { telegramId: true },
  });
  if (targets.length === 0) {
    await ctx.reply(t(user.language, "admin.broadcastEmpty"));
    return;
  }

  let ok = 0;
  let fail = 0;
  for (const target of targets) {
    const delivered = await deliverBroadcast(ctx, target.telegramId, cleaned.text);
    if (delivered) ok += 1;
    else fail += 1;
    await sleep(50);
  }
  logger.info({ ok, fail }, "broadcast finished");
  await ctx.reply(t(user.language, "admin.broadcastDone", { ok, fail }));
}

async function deliverBroadcast(ctx: BotContext, chatId: string, text: string): Promise<boolean> {
  try {
    await ctx.api.sendMessage(chatId, text);
    return true;
  } catch (err) {
    if (err instanceof GrammyError && err.error_code === 429) {
      const retryAfter = err.parameters?.retry_after ?? 1;
      await sleep(retryAfter * 1000);
      try {
        await ctx.api.sendMessage(chatId, text);
        return true;
      } catch (retryErr) {
        logger.warn({ err: retryErr, userId: chatId }, "broadcast retry failed");
        return false;
      }
    }
    logger.warn({ err, userId: chatId }, "broadcast failed");
    return false;
  }
}

export function registerAdmin(bot: Bot<BotContext>): void {
  bot.command("admin", async (ctx) => {
    const admin = await guard(ctx);
    if (!admin) return;
    await replyLong(ctx, t(admin.language, "admin.help"));
  });

  bot.command("stats", async (ctx) => {
    const admin = await guard(ctx);
    if (!admin) return;
    const now = new Date();
    const today = localDateISO(now, config.timeZone);
    const start = zonedDateTime(today, "00:00", config.timeZone);
    const end = zonedDateTime(addDays(today, 1), "00:00", config.timeZone);
    const [users, optedIn, tickets, upcoming, visitsToday] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { broadcastOptIn: true } }),
      prisma.ticket.count({ where: { status: "open" } }),
      prisma.booking.count({ where: { status: "confirmed", startsAt: { gte: now } } }),
      prisma.booking.count({
        where: { status: "confirmed", startsAt: { gte: start, lt: end } },
      }),
    ]);
    await ctx.reply(t(admin.language, "admin.stats", {
      users,
      optedIn,
      tickets,
      upcoming,
      today: visitsToday,
    }));
  });

  bot.command("services", async (ctx) => {
    const admin = await guard(ctx);
    if (!admin) return;
    const services = await prisma.service.findMany({ orderBy: { id: "asc" } });
    const lines = services.map((service) => t(admin.language, "admin.serviceLine", {
      id: service.id,
      name: serviceName(service, admin.language),
      duration: service.durationMin,
      price: formatPrice(service.priceCents, config.currency, admin.language),
      state: stateLabel(admin.language, service.active),
    }));
    await replyLong(ctx, [t(admin.language, "admin.servicesHeader"), ...lines].join("\n"));
  });

  bot.command("masters", async (ctx) => {
    const admin = await guard(ctx);
    if (!admin) return;
    const masters = await prisma.master.findMany({
      orderBy: { id: "asc" },
      include: { services: { include: { service: true } }, hours: { orderBy: { weekday: "asc" } } },
    });
    const blocks = masters.map((master) => {
      const services = master.services.map((link) => serviceName(link.service, admin.language)).join(", ") || "—";
      const hours = master.hours.length === 0
        ? t(admin.language, "admin.noHours")
        : master.hours
            .map((row) => `${weekdayLabel(admin.language, row.weekday)} ${formatMinutes(row.startMin)}-${formatMinutes(row.endMin)}`)
            .join(", ");
      return t(admin.language, "admin.masterLine", {
        id: master.id,
        name: master.name,
        services,
        hours,
      });
    });
    await replyLong(ctx, [t(admin.language, "admin.mastersHeader"), ...blocks].join("\n"));
  });

  bot.command("addservice", async (ctx) => {
    const admin = await guard(ctx);
    if (!admin) return;
    const parsed = parseAddService(ctx.match);
    if (!parsed) {
      await ctx.reply(t(admin.language, "admin.badArgs"));
      return;
    }
    const created = await prisma.service.create({ data: parsed });
    logger.info({ serviceId: created.id }, "service added");
    await ctx.reply(t(admin.language, "admin.addedService", { id: created.id }));
  });

  bot.command("toggleservice", async (ctx) => {
    const admin = await guard(ctx);
    if (!admin) return;
    const id = parseSingleId(ctx.match);
    if (!id) {
      await ctx.reply(t(admin.language, "admin.badArgs"));
      return;
    }
    const service = await prisma.service.findUnique({ where: { id } });
    if (!service) {
      await ctx.reply(t(admin.language, "admin.notFound"));
      return;
    }
    const updated = await prisma.service.update({ where: { id }, data: { active: !service.active } });
    await ctx.reply(t(admin.language, "admin.toggledService", {
      id,
      state: stateLabel(admin.language, updated.active),
    }));
  });

  bot.command("addmaster", async (ctx) => {
    const admin = await guard(ctx);
    if (!admin) return;
    const name = parseMasterName(ctx.match);
    if (!name) {
      await ctx.reply(t(admin.language, "admin.badArgs"));
      return;
    }
    const created = await prisma.master.create({ data: { name } });
    logger.info({ masterId: created.id }, "master added");
    await ctx.reply(t(admin.language, "admin.addedMaster", { id: created.id }));
  });

  bot.command("togglemaster", async (ctx) => {
    const admin = await guard(ctx);
    if (!admin) return;
    const id = parseSingleId(ctx.match);
    if (!id) {
      await ctx.reply(t(admin.language, "admin.badArgs"));
      return;
    }
    const master = await prisma.master.findUnique({ where: { id } });
    if (!master) {
      await ctx.reply(t(admin.language, "admin.notFound"));
      return;
    }
    const updated = await prisma.master.update({ where: { id }, data: { active: !master.active } });
    await ctx.reply(t(admin.language, "admin.toggledMaster", {
      id,
      state: stateLabel(admin.language, updated.active),
    }));
  });

  bot.command("link", async (ctx) => {
    const admin = await guard(ctx);
    if (!admin) return;
    const pair = parseIdPair(ctx.match);
    if (!pair) {
      await ctx.reply(t(admin.language, "admin.badArgs"));
      return;
    }
    const [master, service] = await Promise.all([
      prisma.master.findUnique({ where: { id: pair.masterId } }),
      prisma.service.findUnique({ where: { id: pair.serviceId } }),
    ]);
    if (!master || !service) {
      await ctx.reply(t(admin.language, "admin.notFound"));
      return;
    }
    try {
      await prisma.masterService.create({ data: pair });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        await ctx.reply(t(admin.language, "admin.linkExists"));
        return;
      }
      throw err;
    }
    await ctx.reply(t(admin.language, "admin.linked", { masterId: pair.masterId, serviceId: pair.serviceId }));
  });

  bot.command("unlink", async (ctx) => {
    const admin = await guard(ctx);
    if (!admin) return;
    const pair = parseIdPair(ctx.match);
    if (!pair) {
      await ctx.reply(t(admin.language, "admin.badArgs"));
      return;
    }
    const removed = await prisma.masterService.deleteMany({
      where: { masterId: pair.masterId, serviceId: pair.serviceId },
    });
    await ctx.reply(t(admin.language, removed.count === 1 ? "admin.unlinked" : "admin.notFound"));
  });

  bot.command("hours", async (ctx) => {
    const admin = await guard(ctx);
    if (!admin) return;
    const parsed = parseHours(ctx.match);
    if (!parsed) {
      await ctx.reply(t(admin.language, "admin.badArgs"));
      return;
    }
    const master = await prisma.master.findUnique({ where: { id: parsed.masterId } });
    if (!master) {
      await ctx.reply(t(admin.language, "admin.notFound"));
      return;
    }
    await prisma.workingHours.upsert({
      where: { masterId_weekday: { masterId: parsed.masterId, weekday: parsed.weekday } },
      create: parsed,
      update: { startMin: parsed.startMin, endMin: parsed.endMin },
    });
    await ctx.reply(t(admin.language, "admin.hoursSet", {
      masterId: parsed.masterId,
      weekday: weekdayLabel(admin.language, parsed.weekday),
    }));
  });

  bot.command("removehours", async (ctx) => {
    const admin = await guard(ctx);
    if (!admin) return;
    const parsed = parseRemoveHours(ctx.match);
    if (!parsed) {
      await ctx.reply(t(admin.language, "admin.badArgs"));
      return;
    }
    const removed = await prisma.workingHours.deleteMany({
      where: { masterId: parsed.masterId, weekday: parsed.weekday },
    });
    await ctx.reply(t(admin.language, removed.count === 1 ? "admin.hoursRemoved" : "admin.notFound"));
  });

  bot.command("broadcast", async (ctx) => {
    const admin = await guard(ctx);
    if (!admin) return;
    clearFlow(ctx.session);
    ctx.session.awaitingBroadcast = true;
    await ctx.reply(t(admin.language, "admin.broadcastPrompt"));
  });
}
