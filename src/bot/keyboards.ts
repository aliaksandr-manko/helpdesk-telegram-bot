import { InlineKeyboard } from "grammy";
import { t, type Lang } from "../i18n/index.js";
import { clipLabel } from "./ui.js";

export function languageKeyboard(lang: Lang): InlineKeyboard {
  return new InlineKeyboard()
    .text("English", "lang:en")
    .text("Русский", "lang:ru")
    .text("Polski", "lang:pl")
    .row()
    .text(t(lang, "common.back"), "nav:menu");
}

export function optInKeyboard(lang: Lang): InlineKeyboard {
  return new InlineKeyboard().text(t(lang, "common.yes"), "opt:yes").text(t(lang, "common.no"), "opt:no");
}

export function mainMenu(lang: Lang): InlineKeyboard {
  return new InlineKeyboard()
    .text(t(lang, "menu.faq"), "faq")
    .text(t(lang, "menu.book"), "book")
    .row()
    .text(t(lang, "menu.myBookings"), "mybook")
    .text(t(lang, "menu.operator"), "op")
    .row()
    .text(t(lang, "menu.language"), "nav:lang");
}

export function columns(
  items: { label: string; data: string }[],
  perRow: number,
  footer: { label: string; data: string }[] = [],
): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  items.forEach((item, index) => {
    if (index > 0 && index % perRow === 0) keyboard.row();
    keyboard.text(clipLabel(item.label), item.data);
  });
  if (items.length > 0 && footer.length > 0) keyboard.row();
  footer.forEach((item, index) => {
    if (index > 0) keyboard.row();
    keyboard.text(clipLabel(item.label), item.data);
  });
  return keyboard;
}

export function endChatKeyboard(lang: Lang): InlineKeyboard {
  return new InlineKeyboard().text(t(lang, "operator.endChat"), "op:end");
}

export function closeTicketKeyboard(lang: Lang, ticketId: number): InlineKeyboard {
  return new InlineKeyboard().text(t(lang, "operator.groupClose"), `op:close:${ticketId}`);
}
