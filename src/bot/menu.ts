import { isLang, t, type Lang } from "../i18n/index.js";
import { prisma } from "../db.js";
import { config } from "../config.js";
import type { BotContext } from "./context.js";
import { clearFlow } from "./context.js";
import { languageKeyboard, mainMenu, optInKeyboard } from "./keyboards.js";
import { ack, showScreen } from "./ui.js";
import { ensureUser } from "./users.js";

async function showMenu(ctx: BotContext, lang: Lang): Promise<void> {
  await showScreen(ctx, t(lang, "menu.title"), mainMenu(lang));
}

export function registerMenu(bot: import("grammy").Bot<BotContext>): void {
  bot.command("start", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user || !ctx.from) return;
    const name = ctx.from.first_name;
    await ctx.reply(t(user.language, "start.greeting", { name }));
    await ctx.reply(t(user.language, "start.intro", { business: config.businessName }));
    if (user.broadcastOptIn === null) {
      await ctx.reply(t(user.language, "start.optIn"), { reply_markup: optInKeyboard(user.language) });
      return;
    }
    await ctx.reply(t(user.language, "menu.title"), { reply_markup: mainMenu(user.language) });
  });

  bot.command("help", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    await ctx.reply(t(user.language, "help.text"));
    await ctx.reply(t(user.language, "menu.title"), { reply_markup: mainMenu(user.language) });
  });

  bot.command("menu", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    await ctx.reply(t(user.language, "menu.title"), { reply_markup: mainMenu(user.language) });
  });

  bot.command("language", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    await ctx.reply(t(user.language, "start.pickLanguage"), { reply_markup: languageKeyboard(user.language) });
  });

  bot.command("cancel", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    const wasBroadcast = ctx.session.awaitingBroadcast === true;
    const hadFlow = wasBroadcast || ctx.session.awaitingFaqSearch === true || ctx.session.booking !== undefined;
    clearFlow(ctx.session);
    if (!hadFlow) {
      await ctx.reply(t(user.language, "errors.useMenu"), { reply_markup: mainMenu(user.language) });
      return;
    }
    const text = wasBroadcast ? t(user.language, "admin.broadcastCancelled") : t(user.language, "common.cancelled");
    await ctx.reply(text);
    await ctx.reply(t(user.language, "menu.title"), { reply_markup: mainMenu(user.language) });
  });

  bot.callbackQuery("nav:menu", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    clearFlow(ctx.session);
    await ack(ctx);
    await showMenu(ctx, user.language);
  });

  bot.callbackQuery("nav:lang", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    await ack(ctx);
    await showScreen(ctx, t(user.language, "start.pickLanguage"), languageKeyboard(user.language));
  });

  bot.callbackQuery(/^lang:(en|ru|pl)$/, async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    const next = ctx.match[1];
    if (!next || !isLang(next)) return;
    await prisma.user.update({ where: { telegramId: user.telegramId }, data: { language: next } });
    ctx.session.lang = next;
    clearFlow(ctx.session);
    await ack(ctx);
    await showScreen(ctx, t(next, "start.languageSet"));
    await ctx.reply(t(next, "menu.title"), { reply_markup: mainMenu(next) });
  });

  bot.callbackQuery(/^opt:(yes|no)$/, async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    const optedIn = ctx.match[1] === "yes";
    await prisma.user.update({
      where: { telegramId: user.telegramId },
      data: { broadcastOptIn: optedIn },
    });
    await ack(ctx);
    await ctx.reply(t(user.language, optedIn ? "start.optInYes" : "start.optInNo"));
    await ctx.reply(t(user.language, "menu.title"), { reply_markup: mainMenu(user.language) });
  });

}
