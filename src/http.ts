import http from "node:http";
import type { Bot } from "grammy";
import { webhookCallback } from "grammy";
import type { BotContext } from "./bot/context.js";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { logger } from "./logger.js";

export function startHttp(bot: Bot<BotContext>): http.Server {
  const handleWebhook = config.botMode === "webhook"
    ? webhookCallback(bot, "http", { secretToken: config.webhookSecret })
    : null;

  const server = http.createServer(async (req, res) => {
    const path = req.url?.split("?")[0] ?? "";
    if (req.method === "GET" && path === "/health") {
      try {
        await prisma.$queryRaw`SELECT 1`;
        res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
        res.end("ok");
      } catch (err) {
        logger.error({ err }, "healthcheck failed");
        if (!res.headersSent) res.writeHead(503, { "content-type": "text/plain; charset=utf-8" });
        res.end("db");
      }
      return;
    }

    if (handleWebhook && req.method === "POST" && path === "/telegram/webhook") {
      try {
        await handleWebhook(req, res);
      } catch (err) {
        logger.error({ err }, "webhook failed");
        if (!res.headersSent) {
          res.writeHead(500);
          res.end();
        }
      }
      return;
    }

    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("not found");
  });

  server.listen(config.port, () => {
    logger.info({ port: config.port }, "http listening");
  });
  return server;
}
