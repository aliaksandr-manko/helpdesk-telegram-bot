import { Bot, session, type NextFunction } from "grammy";
import { config } from "../config.js";
import { detectLanguage, t, type Lang } from "../i18n/index.js";
import { logger } from "../logger.js";
import { createRateLimiter } from "../rate-limit.js";
import { registerAdmin } from "./admin.js";
import { registerBooking } from "./booking.js";
import { registerFaq } from "./faq.js";
import { registerMenu } from "./menu.js";
import { registerOperator } from "./operator.js";
import { registerText } from "./text.js";
import { ack } from "./ui.js";
import type { BotContext, SessionData } from "./context.js";

const limiter = createRateLimiter(config.rateLimit, config.rateWindowMs);

async function logUpdate(ctx: BotContext, next: NextFunction): Promise<void> {
  const started = Date.now();
  try {
    await next();
  } finally {
    const command = ctx.message?.text?.startsWith("/") ? ctx.message.text.split(/\s+/, 1)[0] : undefined;
    logger.info({
      updateId: ctx.update.update_id,
      userId: ctx.from?.id,
      chatId: ctx.chat?.id,
      command,
      ms: Date.now() - started,
    }, "update");
  }
}

async function limit(ctx: BotContext, next: NextFunction): Promise<void> {
  const operatorChat = config.operatorChatId && String(ctx.chat?.id) === config.operatorChatId;
  const admin = ctx.from && config.adminIds.has(String(ctx.from.id));
  if (operatorChat || admin || !ctx.from) {
    await next();
    return;
  }
  if (limiter.allow(String(ctx.from.id), Date.now())) {
    await next();
    return;
  }
  const lang = ctx.session.lang ?? detectLanguage(ctx.from.language_code);
  logger.warn({ userId: ctx.from.id }, "rate limited");
  const text = t(lang, "errors.rateLimited");
  if (ctx.callbackQuery) await ctx.answerCallbackQuery({ text }).catch(() => undefined);
  else if (ctx.message) await ctx.reply(text);
}

function crashLang(ctx: BotContext): Lang {
  try {
    return ctx.session?.lang ?? "en";
  } catch {
    return "en";
  }
}

export function createBot(token: string): Bot<BotContext> {
  const bot = new Bot<BotContext>(token);
  bot.use(session({ initial: (): SessionData => ({}) }));
  bot.use(logUpdate);
  bot.use(limit);
  registerMenu(bot);
  registerFaq(bot);
  registerBooking(bot);
  registerOperator(bot);
  registerAdmin(bot);
  registerText(bot);

  bot.on("callback_query:data", async (ctx) => {
    await ack(ctx);
  });

  bot.catch(async (error) => {
    logger.error({ err: error.error, updateId: error.ctx.update.update_id }, "handler failed");
    try {
      await ack(error.ctx as BotContext);
      await error.ctx.reply(t(crashLang(error.ctx as BotContext), "errors.generic"));
    } catch {
      // The chat may already be unreachable.
    }
  });

  return bot;
}
