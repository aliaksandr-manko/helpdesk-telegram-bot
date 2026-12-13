import type { Bot } from "grammy";
import { prisma } from "../db.js";
import { isFaqCategory, searchFaq, FAQ_CATEGORIES, type FaqRecord } from "../faq/search.js";
import { t, type Lang } from "../i18n/index.js";
import type { BotContext } from "./context.js";
import { columns, mainMenu } from "./keyboards.js";
import { faqAnswer, faqQuestion } from "./present.js";
import { ack, showScreen } from "./ui.js";
import { ensureUser, type Customer } from "./users.js";

function toRecord(item: {
  id: number;
  category: string;
  questionEn: string;
  questionRu: string;
  questionPl: string;
  answerEn: string;
  answerRu: string;
  answerPl: string;
  keywords: string;
}, lang: Lang): FaqRecord {
  return {
    id: item.id,
    category: item.category,
    question: faqQuestion(item, lang),
    answer: faqAnswer(item, lang),
    keywords: item.keywords,
  };
}

async function loadFaq(lang: Lang): Promise<FaqRecord[]> {
  const items = await prisma.faqItem.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
  return items.map((item) => toRecord(item, lang));
}

async function showCategories(ctx: BotContext, lang: Lang): Promise<void> {
  const items = await loadFaq(lang);
  const categories = FAQ_CATEGORIES.filter((category) => items.some((item) => item.category === category));
  const keyboard = columns(
    categories.map((category) => ({ label: t(lang, `categories.${category}`), data: `faq:c:${category}` })),
    1,
    [
      { label: t(lang, "faq.search"), data: "faq:search" },
      { label: t(lang, "common.back"), data: "nav:menu" },
    ],
  );
  await showScreen(ctx, `${t(lang, "faq.title")}\n${t(lang, "faq.pickCategory")}`, keyboard);
}

export async function answerFaqSearch(ctx: BotContext, user: Customer, raw: string): Promise<void> {
  const query = raw.trim();
  if ([...query].length < 2 || [...query].length > 80) {
    ctx.session.awaitingFaqSearch = true;
    await ctx.reply(t(user.language, "faq.searchPrompt"));
    return;
  }

  const matches = searchFaq(await loadFaq(user.language), query);
  if (matches.length === 0) {
    await ctx.reply(t(user.language, "faq.noResults"), {
      reply_markup: columns(
        [],
        1,
        [
          { label: t(user.language, "faq.search"), data: "faq:search" },
          { label: t(user.language, "faq.askPerson"), data: "op" },
          { label: t(user.language, "faq.back"), data: "faq" },
        ],
      ),
    });
    return;
  }

  await ctx.reply(t(user.language, "faq.results"), {
    reply_markup: columns(
      matches.map((item) => ({ label: item.question, data: `faq:q:${item.id}` })),
      1,
      [{ label: t(user.language, "faq.back"), data: "faq" }],
    ),
  });
}

export function registerFaq(bot: Bot<BotContext>): void {
  bot.command("faq", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    ctx.session.awaitingFaqSearch = false;
    await showCategories(ctx, user.language);
  });

  bot.callbackQuery("faq", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    ctx.session.awaitingFaqSearch = false;
    await ack(ctx);
    await showCategories(ctx, user.language);
  });

  bot.callbackQuery(/^faq:c:([a-z]+)$/, async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    const category = ctx.match[1] ?? "";
    if (!isFaqCategory(category)) {
      await ack(ctx);
      return;
    }
    const questions = (await loadFaq(user.language)).filter((item) => item.category === category);
    await ack(ctx);
    await showScreen(
      ctx,
      t(user.language, `categories.${category}`),
      columns(
        questions.map((item) => ({ label: item.question, data: `faq:q:${item.id}` })),
        1,
        [{ label: t(user.language, "faq.back"), data: "faq" }],
      ),
    );
  });

  bot.callbackQuery(/^faq:q:(\d+)$/, async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    const id = Number(ctx.match[1]);
    const item = (await loadFaq(user.language)).find((row) => row.id === id);
    await ack(ctx);
    if (!item) {
      await showCategories(ctx, user.language);
      return;
    }
    await showScreen(
      ctx,
      `${item.question}\n\n${item.answer}`,
      columns(
        [],
        1,
        [
          { label: t(user.language, "faq.back"), data: `faq:c:${item.category}` },
          { label: t(user.language, "faq.askPerson"), data: "op" },
          { label: t(user.language, "menu.title"), data: "nav:menu" },
        ],
      ),
    );
  });

  bot.callbackQuery("faq:search", async (ctx) => {
    const user = await ensureUser(ctx);
    if (!user) return;
    ctx.session.awaitingBroadcast = false;
    delete ctx.session.booking;
    ctx.session.awaitingFaqSearch = true;
    await ack(ctx);
    await showScreen(ctx, t(user.language, "faq.searchPrompt"), mainMenu(user.language));
  });
}
