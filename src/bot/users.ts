import { detectLanguage, isLang, type Lang } from "../i18n/index.js";
import { prisma } from "../db.js";
import type { BotContext } from "./context.js";

export type Customer = {
  telegramId: string;
  language: Lang;
  firstName: string | null;
  username: string | null;
  broadcastOptIn: boolean | null;
};

export async function ensureUser(ctx: BotContext): Promise<Customer | null> {
  if (!ctx.from || ctx.chat?.type !== "private") return null;
  const telegramId = String(ctx.from.id);
  const detected = detectLanguage(ctx.from.language_code);
  const user = await prisma.user.upsert({
    where: { telegramId },
    create: {
      telegramId,
      username: ctx.from.username ?? null,
      firstName: ctx.from.first_name,
      language: detected,
    },
    update: {
      username: ctx.from.username ?? null,
      firstName: ctx.from.first_name,
    },
  });
  const language = isLang(user.language) ? user.language : detected;
  ctx.session.lang = language;
  return {
    telegramId: user.telegramId,
    language,
    firstName: user.firstName,
    username: user.username,
    broadcastOptIn: user.broadcastOptIn,
  };
}
