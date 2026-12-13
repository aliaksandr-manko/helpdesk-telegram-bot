import type { Server } from "node:http";
import { createBot } from "./bot/create-bot.js";
import { installCommands } from "./bot/commands.js";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { startHttp } from "./http.js";
import { logger } from "./logger.js";
import { startScheduler } from "./scheduler.js";

const bot = createBot(config.botToken);
let server: Server | undefined;
let stopScheduler = () => {};
let stopping = false;

async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, "shutting down");
  stopScheduler();
  server?.close();
  if (config.botMode === "polling") await bot.stop();
  await prisma.$disconnect();
  process.exit(0);
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.on("unhandledRejection", (err) => {
  logger.error({ err }, "unhandled rejection");
});

await installCommands(bot.api);
stopScheduler = startScheduler(bot);

if (config.botMode === "webhook") {
  await bot.init();
  await bot.api.setWebhook(config.webhookUrl, { secret_token: config.webhookSecret });
  server = startHttp(bot);
  logger.info("webhook is set");
} else {
  server = startHttp(bot);
  await bot.api.deleteWebhook();
  await bot.start({
    allowed_updates: ["message", "callback_query"],
    onStart: (info) => logger.info({ username: info.username }, "polling started"),
  });
  await prisma.$disconnect();
}
