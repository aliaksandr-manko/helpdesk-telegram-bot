import { isLang, type Lang } from "./i18n/index.js";

export type BotMode = "polling" | "webhook";

export type AppConfig = {
  botToken: string;
  databaseUrl: string;
  operatorChatId: string;
  operatorLanguage: Lang;
  adminIds: ReadonlySet<string>;
  businessName: string;
  timeZone: string;
  currency: string;
  botMode: BotMode;
  webhookUrl: string;
  webhookSecret: string;
  port: number;
  logLevel: string;
  slotStepMin: number;
  bookingDays: number;
  cancelNoticeHours: number;
  minLeadMin: number;
  rateLimit: number;
  rateWindowMs: number;
};

const LOG_LEVELS = new Set(["fatal", "error", "warn", "info", "debug", "trace"]);

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new Error(`Missing env ${name}`);
  return value;
}

function integer(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  if (!/^\d+$/.test(raw)) throw new Error(`Invalid ${name}`);
  const value = Number(raw);
  if (value < min || value > max) throw new Error(`Invalid ${name}`);
  return value;
}

export function parseConfig(env: NodeJS.ProcessEnv): AppConfig {
  const botModeRaw = env.BOT_MODE?.trim() || "polling";
  if (botModeRaw !== "polling" && botModeRaw !== "webhook") throw new Error("Invalid BOT_MODE");

  const operatorLanguageRaw = env.OPERATOR_LANGUAGE?.trim() || "en";
  if (!isLang(operatorLanguageRaw)) throw new Error("Invalid OPERATOR_LANGUAGE");

  const adminIds = new Set(
    (env.ADMIN_IDS ?? "")
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0),
  );
  for (const id of adminIds) {
    if (!/^\d+$/.test(id)) throw new Error("Invalid ADMIN_IDS");
  }

  const operatorChatId = env.OPERATOR_CHAT_ID?.trim() ?? "";
  if (operatorChatId && !/^-?\d+$/.test(operatorChatId)) throw new Error("Invalid OPERATOR_CHAT_ID");

  const businessName = env.BUSINESS_NAME?.trim() || "Studio Nova";
  if (businessName.length > 60) throw new Error("Invalid BUSINESS_NAME");

  const timeZone = env.BUSINESS_TIMEZONE?.trim() || "Europe/Warsaw";
  try {
    Intl.DateTimeFormat("en-GB", { timeZone }).format(new Date());
  } catch {
    throw new Error("Invalid BUSINESS_TIMEZONE");
  }

  const currency = env.CURRENCY?.trim() || "PLN";
  try {
    new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(1);
  } catch {
    throw new Error("Invalid CURRENCY");
  }

  const logLevel = env.LOG_LEVEL?.trim() || "info";
  if (!LOG_LEVELS.has(logLevel)) throw new Error("Invalid LOG_LEVEL");

  const webhookUrl = env.WEBHOOK_URL?.trim() ?? "";
  const webhookSecret = env.WEBHOOK_SECRET?.trim() ?? "";
  if (botModeRaw === "webhook") {
    if (!webhookUrl.startsWith("https://") || !webhookUrl.endsWith("/telegram/webhook")) {
      throw new Error("WEBHOOK_URL must be an https URL ending with /telegram/webhook");
    }
    if (!/^[\w-]{16,256}$/.test(webhookSecret)) {
      throw new Error("WEBHOOK_SECRET must be 16-256 letters, digits, underscores, or hyphens");
    }
  }

  return {
    botToken: required(env, "BOT_TOKEN"),
    databaseUrl: required(env, "DATABASE_URL"),
    operatorChatId,
    operatorLanguage: operatorLanguageRaw,
    adminIds,
    businessName,
    timeZone,
    currency,
    botMode: botModeRaw,
    webhookUrl,
    webhookSecret,
    port: integer(env, "PORT", 8080, 1, 65535),
    logLevel,
    slotStepMin: integer(env, "SLOT_STEP_MIN", 30, 5, 120),
    bookingDays: integer(env, "BOOKING_DAYS", 14, 1, 60),
    cancelNoticeHours: integer(env, "CANCEL_NOTICE_HOURS", 3, 0, 72),
    minLeadMin: integer(env, "MIN_LEAD_MINUTES", 30, 0, 240),
    rateLimit: integer(env, "RATE_LIMIT", 20, 1, 100),
    rateWindowMs: integer(env, "RATE_WINDOW_MS", 60_000, 1_000, 600_000),
  };
}
