import { GrammyError, InlineKeyboard } from "grammy";
import type { BotContext } from "./context.js";

export async function ack(ctx: BotContext, text?: string, alert = false): Promise<void> {
  if (!ctx.callbackQuery) return;
  try {
    await ctx.answerCallbackQuery(text ? { text, show_alert: alert } : undefined);
  } catch (err) {
    if (err instanceof GrammyError) return;
    throw err;
  }
}

export async function showScreen(ctx: BotContext, text: string, keyboard?: InlineKeyboard): Promise<void> {
  const extra = { reply_markup: keyboard ?? new InlineKeyboard() };
  if (!ctx.callbackQuery) {
    await ctx.reply(text, extra);
    return;
  }
  try {
    await ctx.editMessageText(text, extra);
  } catch (err) {
    if (err instanceof GrammyError && err.message.includes("message is not modified")) return;
    await ctx.reply(text, extra);
  }
}

export function clipLabel(text: string, max = 60): string {
  const chars = [...text];
  if (chars.length <= max) return text;
  return `${chars.slice(0, max - 1).join("")}…`;
}
