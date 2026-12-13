import { GrammyError, type Bot } from "grammy";
import { config } from "../config.js";
import { isLang, t } from "../i18n/index.js";
import { logger } from "../logger.js";
import { prisma } from "../db.js";
import { closeTicket, findOpenTicket, openTicket } from "../tickets.js";
import { cleanText, CUSTOMER_MESSAGE_MAX } from "../text-check.js";
import type { BotContext } from "./context.js";
import { closeTicketKeyboard, endChatKeyboard, mainMenu } from "./keyboards.js";
import { ack } from "./ui.js";
import { ensureUser, type Customer } from "./users.js";

type Outgoing = {
  reply_markup?: ReturnType<typeof closeTicketKeyboard>;
  reply_parameters?: { message_id: number };
};

function customerHandle(user: Customer): { name: string; username: string } {
  return {
    name: user.firstName?.trim() || "Customer",
    username: user.username ? `@${user.username}` : "—",
  };
}

async function sendToOperators(ctx: BotContext, text: string, extra: Outgoing) {
  try {
    return await ctx.api.sendMessage(config.operatorChatId, text, extra);
  } catch (err) {
    if (!extra.reply_parameters) throw err;
    logger.warn({ err }, "operator reply target missing, sending without thread");
    const { reply_parameters: _ignored, ...rest } = extra;
    return ctx.api.sendMessage(config.operatorChatId, text, rest);
  }
}

export async function forwardCustomerMessage(
  ctx: BotContext,
  user: Customer,
  ticket: { id: number; anchorMessageId: number | null },
  raw: string,
): Promise<void> {
  const cleaned = cleanText(raw, CUSTOMER_MESSAGE_MAX);
  if (!cleaned.ok) {
    const key = cleaned.reason === "long" ? "operator.tooLong" : "operator.prompt";
    await ctx.reply(t(user.language, key, { max: CUSTOMER_MESSAGE_MAX }));
    return;
  }
  if (!config.operatorChatId) {
    logger.error({ ticketId: ticket.id }, "OPERATOR_CHAT_ID is empty");
    await ctx.reply(t(user.language, "operator.unavailable"));
    return;
  }

  const prior = await prisma.relayMessage.count({ where: { ticketId: ticket.id } });
  const who = customerHandle(user);
  const header = prior === 0
    ? t(config.operatorLanguage, "operator.groupNew", {
        id: ticket.id,
        name: who.name,
        username: who.username,
        userId: user.telegramId,
      })
    : t(config.operatorLanguage, "operator.groupFollow", { id: ticket.id });

  try {
    const sent = await sendToOperators(ctx, `${header}\n---\n${cleaned.text}`, {
      reply_markup: prior === 0 ? closeTicketKeyboard(config.operatorLanguage, ticket.id) : undefined,
      reply_parameters: ticket.anchorMessageId ? { message_id: ticket.anchorMessageId } : undefined,
    });
    await prisma.relayMessage.create({
      data: { groupMessageId: sent.message_id, ticketId: ticket.id },
    });
    if (!ticket.anchorMessageId) {
      await prisma.ticket.update({
        where: { id: ticket.id },
        data: { anchorMessageId: sent.message_id },
      });
    }
    await prisma.ticketMessage.create({
      data: { ticketId: ticket.id, from: "customer", text: cleaned.text },
    });
    logger.info({ ticketId: ticket.id, chars: [...cleaned.text].length }, "customer message forwarded");
    await ctx.reply(t(user.language, "operator.queued", { id: ticket.id }), {
      reply_markup: endChatKeyboard(user.language),
    });
  } catch (err) {
    logger.error({ err, ticketId: ticket.id }, "failed to reach the operator group");
    await ctx.reply(t(user.language, "operator.unavailable"));
  }
}

async function notifyCustomerClosed(ctx: BotContext, ticket: { id: number; user: { telegramId: string; language: string } }) {
  const lang = isLang(ticket.user.language) ? ticket.user.language : "en";
  try {
    await ctx.api.sendMessage(ticket.user.telegramId, t(lang, "operator.closed", { id: ticket.id }));
  } catch (err) {
    logger.warn({ err, ticketId: ticket.id }, "could not tell the customer the ticket closed");
  }
}

async function closeFromOperator(ctx: BotContext, ticketId: number): Promise<void> {
  const ticket = await closeTicket(ticketId);
  await ack(ctx);
  if (!ticket) return;
  logger.info({ ticketId, by: "operator" }, "ticket closed");
  await notifyCustomerClosed(ctx, ticket);
  await ctx.reply(t(config.operatorLanguage, "operator.groupClosed", { id: ticketId }));
}

async function closeOwnTicket(ctx: BotContext, user: Customer): Promise<void> {
  const open = await findOpenTicket(user.telegramId);
  if (!open) {
    await ack(ctx, t(user.language, "operator.noOpen"), true);
    if (!ctx.callbackQuery) await ctx.reply(t(user.language, "operator.noOpen"));
    return;
  }
  const ticket = await closeTicket(open.id);
  await ack(ctx);
  if (!ticket) {
    await ctx.reply(t(user.language, "operator.noOpen"));
    return;
  }
  logger.info({ ticketId: ticket.id, by: "customer" }, "ticket closed");
  if (config.operatorChatId) {
    try {
      await ctx.api.sendMessage(
        config.operatorChatId,
        t(config.operatorLanguage, "operator.customerClosed", { id: ticket.id }),
      );
    } catch (err) {
      logger.warn({ err, ticketId: ticket.id }, "could not tell operators the customer closed");
    }
  }
  await ctx.reply(t(user.language, "operator.closed", { id: ticket.id }), {
    reply_markup: mainMenu(user.language),
  });
}

export async function onOperatorMessage(ctx: BotContext): Promise<void> {
  const text = ctx.message?.text;
  if (!text || text.startsWith("/")) return;
  const replyId = ctx.message?.reply_to_message?.message_id;
  if (!replyId) return;

  const relay = await prisma.relayMessage.findUnique({
    where: { groupMessageId: replyId },
    include: { ticket: { include: { user: true } } },
  });
  if (!relay || relay.ticket.status !== "open") {
    await ctx.reply(t(config.operatorLanguage, "operator.notATicket"));
    return;
  }

  const cleaned = cleanText(text, 3500);
  if (!cleaned.ok) {
    await ctx.reply(t(config.operatorLanguage, "operator.tooLong", { max: 3500 }));
    return;
  }

  const lang = isLang(relay.ticket.user.language) ? relay.ticket.user.language : "en";
  try {
    await ctx.api.sendMessage(relay.ticket.user.telegramId, `${t(lang, "operator.replyLabel")}\n${cleaned.text}`);
  } catch (err) {
    if (err instanceof GrammyError && err.error_code === 403) {
      await ctx.reply(t(config.operatorLanguage, "operator.unreachable"));
      return;
    }
    logger.error({ err, ticketId: relay.ticketId }, "operator reply failed");
    await ctx.reply(t(config.operatorLanguage, "operator.unreachable"));
    return;
  }

  await prisma.ticketMessage.create({
    data: { ticketId: relay.ticketId, from: "operator", text: cleaned.text },
  });
  logger.info({ ticketId: relay.ticketId, chars: [...cleaned.text].length }, "operator reply delivered");
}

export function registerOperator(bot: Bot<BotContext>): void {
  bot.command("operator", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    await beginOperator(ctx, user);
  });

  bot.callbackQuery("op", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    await beginOperator(ctx, user);
  });

  bot.callbackQuery("op:end", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    await closeOwnTicket(ctx, user);
  });

  bot.command("close", async (ctx) => {
    if (config.operatorChatId && String(ctx.chat.id) === config.operatorChatId) {
      const payload = ctx.match.trim();
      if (/^\d+$/.test(payload)) {
        await closeFromOperator(ctx, Number(payload));
        return;
      }
      const replyId = ctx.message?.reply_to_message?.message_id;
      if (replyId) {
        const relay = await prisma.relayMessage.findUnique({ where: { groupMessageId: replyId } });
        if (relay) {
          await closeFromOperator(ctx, relay.ticketId);
          return;
        }
      }
      await ctx.reply(t(config.operatorLanguage, "operator.notATicket"));
      return;
    }
    const user = await ensureUser(ctx);
    if (!user) return;
    await closeOwnTicket(ctx, user);
  });

  bot.callbackQuery(/^op:close:(\d+)$/, async (ctx) => {
    if (!config.operatorChatId || String(ctx.chat?.id) !== config.operatorChatId) {
      await ack(ctx);
      return;
    }
    await closeFromOperator(ctx, Number(ctx.match[1]));
  });
}

async function beginOperator(ctx: BotContext, user: Customer): Promise<void> {
  ctx.session.awaitingFaqSearch = false;
  ctx.session.awaitingBroadcast = false;
  const ticket = await openTicket(user.telegramId);
  logger.info({ ticketId: ticket.id, userId: user.telegramId }, "ticket open");
  await ack(ctx);
  const text = `${t(user.language, "operator.opened", { id: ticket.id })}\n${t(user.language, "operator.prompt")}`;
  await ctx.reply(text, { reply_markup: endChatKeyboard(user.language) });
}
