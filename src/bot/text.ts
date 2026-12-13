import type { Bot } from "grammy";
import { config } from "../config.js";
import { t } from "../i18n/index.js";
import { findOpenTicket } from "../tickets.js";
import { sendBroadcast } from "./admin.js";
import { answerFaqSearch } from "./faq.js";
import { mainMenu } from "./keyboards.js";
import { forwardCustomerMessage, onOperatorMessage } from "./operator.js";
import { ensureUser } from "./users.js";
import type { BotContext } from "./context.js";

function isOperatorChat(ctx: BotContext): boolean {
  return Boolean(config.operatorChatId) && String(ctx.chat?.id) === config.operatorChatId;
}

export function registerText(bot: Bot<BotContext>): void {
  bot.on("message:text", async (ctx) => {
    if (isOperatorChat(ctx)) {
      await onOperatorMessage(ctx);
      return;
    }
    if (ctx.chat.type !== "private") return;

    const user = await ensureUser(ctx);
    if (!user) return;

    if (
      ctx.message.text.startsWith("/")
      && !ctx.session.awaitingBroadcast
      && !ctx.session.awaitingFaqSearch
    ) {
      await ctx.reply(t(user.language, "errors.useMenu"), { reply_markup: mainMenu(user.language) });
      return;
    }

    if (ctx.session.awaitingBroadcast && config.adminIds.has(user.telegramId)) {
      await sendBroadcast(ctx, ctx.message.text);
      return;
    }
    if (ctx.session.awaitingFaqSearch) {
      ctx.session.awaitingFaqSearch = false;
      await answerFaqSearch(ctx, user, ctx.message.text);
      return;
    }

    const ticket = await findOpenTicket(user.telegramId);
    if (ticket) {
      await forwardCustomerMessage(ctx, user, ticket, ctx.message.text);
      return;
    }

    await ctx.reply(t(user.language, "errors.useMenu"), { reply_markup: mainMenu(user.language) });
  });

  bot.on("message", async (ctx) => {
    if ("text" in ctx.message && typeof ctx.message.text === "string") return;
    if (isOperatorChat(ctx)) {
      if (ctx.message?.reply_to_message) {
        await ctx.reply(t(config.operatorLanguage, "operator.textOnly"));
      }
      return;
    }
    if (ctx.chat.type !== "private") return;
    const user = await ensureUser(ctx);
    if (!user) return;
    await ctx.reply(t(user.language, "operator.textOnly"));
  });
}
