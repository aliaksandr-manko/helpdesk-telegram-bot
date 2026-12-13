import type { Api } from "grammy";
import type { Lang } from "../i18n/index.js";

const commands: Record<Lang, { command: string; description: string }[]> = {
  en: [
    { command: "start", description: "Start the bot" },
    { command: "menu", description: "Main menu" },
    { command: "book", description: "Book a visit" },
    { command: "bookings", description: "Upcoming visits" },
    { command: "faq", description: "Common questions" },
    { command: "operator", description: "Talk to a person" },
    { command: "language", description: "Change language" },
    { command: "help", description: "How to use the bot" },
    { command: "cancel", description: "Stop the current step" },
    { command: "close", description: "Close your open ticket" },
  ],
  ru: [
    { command: "start", description: "Запустить бота" },
    { command: "menu", description: "Главное меню" },
    { command: "book", description: "Записаться на визит" },
    { command: "bookings", description: "Предстоящие визиты" },
    { command: "faq", description: "Частые вопросы" },
    { command: "operator", description: "Написать человеку" },
    { command: "language", description: "Сменить язык" },
    { command: "help", description: "Как пользоваться ботом" },
    { command: "cancel", description: "Прервать текущий шаг" },
    { command: "close", description: "Закрыть обращение" },
  ],
  pl: [
    { command: "start", description: "Uruchom bota" },
    { command: "menu", description: "Menu główne" },
    { command: "book", description: "Umów wizytę" },
    { command: "bookings", description: "Najbliższe wizyty" },
    { command: "faq", description: "Częste pytania" },
    { command: "operator", description: "Napisz do człowieka" },
    { command: "language", description: "Zmień język" },
    { command: "help", description: "Jak korzystać z bota" },
    { command: "cancel", description: "Przerwij bieżący krok" },
    { command: "close", description: "Zamknij zgłoszenie" },
  ],
};

export async function installCommands(api: Api): Promise<void> {
  await api.setMyCommands(commands.en);
  await api.setMyCommands(commands.ru, { language_code: "ru" });
  await api.setMyCommands(commands.pl, { language_code: "pl" });
}
