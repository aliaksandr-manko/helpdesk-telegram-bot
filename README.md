# helpdesk-telegram-bot

Author: Aliaksandr Manko

Studio Nova is a small Telegram assistant for a barbershop or beauty studio. A customer picks a language, reads the FAQ, books a free slot with a specialist, and can hand the conversation to a person when the menu is not enough. The same process reminds them before the visit and gives the studio a few admin commands. Statuses stay explicit (booked, cancelled, ticket open, ticket closed) and the logs are structured so a support person can trace one user without reading the message text.

## Features

- English, Russian, and Polish. The first language comes from the Telegram locale (`ru` and `pl`, anything else is English). The customer can switch later. Every bot string lives in `src/i18n`.
- FAQ with topic buttons and a keyword search. Accents are folded, so `strzyzenie` matches `Strzyżenie`.
- Booking: service, specialist, day, time slot. Slots come from each specialist's working hours minus visits that are already confirmed. Confirming the slot re-checks availability inside a serializable transaction.
- Cancel and reschedule from "My visits", with a notice period (3 hours by default).
- Reminders about 24 hours before and again inside the last 2 hours. A restart does not send both texts at once.
- Handoff to a person: the bot opens a ticket, forwards the customer into an operators group, and copies staff replies back. Tickets are open or closed.
- Admin commands for counts, the service list, specialists, working hours, and a broadcast to people who opted in.
- Per-user rate limit, checked command arguments, and JSON logs (pino). Message bodies are stored on the ticket, not written to the log.

## Demo flow

The bot lives in Telegram, so this repo has no screenshots. These are the message flows.

Language follows the Telegram locale, and the buttons stay available:

```mermaid
flowchart TD
  start["/start"] --> detect["Read language_code"]
  detect --> which{"ru or pl?"}
  which -->|ru| ru["Russian"]
  which -->|pl| pl["Polish"]
  which -->|anything else| en["English"]
  ru --> saved["Save the choice on the user"]
  pl --> saved
  en --> saved
  saved --> menu["Main menu, with a Language button"]
```

Booking:

```mermaid
sequenceDiagram
  actor Customer
  participant Bot
  participant DB as PostgreSQL
  Customer->>Bot: Book a visit
  Bot->>DB: Active services
  Bot-->>Customer: Haircut, beard trim, coloring, manicure
  Customer->>Bot: Haircut
  Bot->>DB: Specialists who do that service
  Bot-->>Customer: Anna, Marek
  Customer->>Bot: Marek
  Bot->>DB: Working hours and confirmed visits
  Bot-->>Customer: Free days, then free times
  Customer->>Bot: Confirm 14 Dec 10:00
  Bot->>DB: Serializable insert
  Bot-->>Customer: Visit number
```

Talking to a person:

```mermaid
sequenceDiagram
  actor Customer
  participant Bot
  participant Group as Operators group
  Customer->>Bot: Talk to a person
  Bot-->>Customer: Ticket 12 is open
  Customer->>Bot: I need to move Friday
  Bot->>Group: Ticket 12 plus the message
  Group->>Bot: Reply on that message
  Bot-->>Customer: Studio: we can do 16:00
  Group->>Bot: Close ticket
  Bot-->>Customer: Ticket 12 is closed
```

Reminders run in the same process, once a minute:

```mermaid
flowchart TD
  tick["Every minute"] --> query["Confirmed visits in the next 24 hours"]
  query --> which{"What is due?"}
  which -->|"more than 2 hours, day-before not sent"| day["Send the day-before note"]
  which -->|"2 hours or less, short note not sent"| soon["Send the short note"]
  which -->|"already inside 2 hours, day-before never sent"| skip["Mark the day-before note skipped"]
  day --> sent["Claim the reminder, then send it"]
  soon --> sent
  sent --> fail["If Telegram rejects it, clear the claim and retry"]
```

## Tech stack

- Node.js 22, TypeScript
- [grammY](https://grammy.dev/) for Telegram
- PostgreSQL 16 and Prisma
- pino for JSON logs
- vitest, ESLint
- Docker Compose for local Postgres
- A Dockerfile for Railway and Fly.io

## Architecture

```mermaid
flowchart LR
  tg["Telegram"] <--> bot["grammY handlers"]
  bot --> logic["Booking, FAQ, tickets"]
  logic --> db[("PostgreSQL")]
  sched["Reminder loop"] --> db
  sched --> tg
  bot --> ops["Operators group"]
```

Handlers in `src/bot` are the Telegram layer: keyboards, commands, and replies. Booking rules that decide whether a slot is free live in `src/booking` and do not import Prisma, which is why the tests do not need a database. The write path in `src/booking/store.ts` checks the slot again inside a serializable transaction so two customers cannot take the same time.

Sessions (the half-finished booking, a pending search, a broadcast draft) are kept in memory. Confirmed visits, tickets, and the language choice are in Postgres. Run one copy of the process. Two copies would not share the session, and they could both try to send reminders. The reminder update is conditional, but a single process is the setup this project is built for.

```
src/
  index.ts            start, health port, shutdown
  bot/                commands, keyboards, handlers
  booking/            slots, reminders, the database write
  faq/search.ts       keyword search
  i18n/               en, ru, pl
  scheduler.ts        24h and 2h reminders
prisma/               schema, migration, used by seed
```

## How to run locally

1. Create the bot with [@BotFather](https://t.me/BotFather):
   - `/newbot`
   - Name: `Studio Nova`
   - Username: something ending in `bot`, for example `studio_nova_demo_bot`
   - Copy the token into `.env` as `BOT_TOKEN`
2. Tell BotFather the commands. Send `/setcommands`, pick the bot, and paste:

```
start - Start the bot
menu - Main menu
book - Book a visit
bookings - Upcoming visits
faq - Common questions
operator - Talk to a person
language - Change language
help - How to use the bot
cancel - Stop the current step
close - Close your open ticket
```

You can repeat `/setcommands` with BotFather's language button for Russian and Polish. The bot also calls `setMyCommands` on startup, so this step is optional.

3. Create a Telegram group for the studio team. Add the bot and leave BotFather privacy mode **enabled** (`/setprivacy` → Enable). With privacy on, the bot still receives replies to its own messages, which is all it needs, and it does not read the rest of the group chat. Operators must **reply** to the ticket message. Anyone in that group can close a ticket, so keep it to staff.

4. Find the group id. Send `/close` in the group, then open `https://api.telegram.org/bot<token>/getUpdates` in a browser and read `message.chat.id`. It looks like `-100…`. Put it in `OPERATOR_CHAT_ID`. Do not share that page: the token is in the URL.

5. Find your own user id the same way (write `/start` to the bot in private) and put it in `ADMIN_IDS`. You can list several ids separated by commas.

6. Start Postgres and the bot:

```bash
cp .env.example .env
# edit BOT_TOKEN, OPERATOR_CHAT_ID, and ADMIN_IDS

docker compose up -d
npm install
npx prisma migrate deploy
npm run db:seed
npm run dev
```

`npm run dev` restarts the process when files change. `npm run build` and `npm start` run the compiled JavaScript.

Open the bot in Telegram, send `/start`, and walk through FAQ, a booking, and "Talk to a person". Admin commands such as `/admin` and `/stats` work in the private chat for ids listed in `ADMIN_IDS`. They are not in the public command menu.

Seed data is a small Warsaw studio: four services, three specialists, and working hours. Running the seed again does nothing if services already exist.

Health check: `curl http://localhost:8080/health` returns `ok` when Postgres answers.

### Admin commands

Sent in a private chat by a user in `ADMIN_IDS`:

| Command | What it does |
| --- | --- |
| `/admin` | Shows this list |
| `/stats` | Users, opt-ins, open tickets, upcoming visits, visits today |
| `/services` | Services, duration, price, on/off |
| `/masters` | Specialists, linked services, working hours |
| `/addservice English \| Russian \| Polish \| minutes \| price` | Adds a service. Price is `80` or `80.50` |
| `/toggleservice <id>` | Hides or shows a service |
| `/addmaster <name>` | Adds a specialist |
| `/togglemaster <id>` | Hides or shows a specialist |
| `/link <masterId> <serviceId>` | Lets that specialist do that service |
| `/unlink <masterId> <serviceId>` | Removes the link |
| `/hours <masterId> <weekday> <HH:MM> <HH:MM>` | Sets the working window. Weekday `1` is Monday … `7` is Sunday |
| `/removehours <masterId> <weekday>` | Clears that day |
| `/broadcast` | The next message goes to users who tapped Yes on the news question |
| `/cancel` | Drops a half-finished booking, search, or broadcast draft |

Slots are not stored one by one. The bot builds them from the working window, the service length, and a step (`SLOT_STEP_MIN`, default 30). A visit that ends at 10:00 does not block one that starts at 10:00.

## How to run tests

```bash
npm test
npm run lint
npm run typecheck
```

The tests cover slot generation, overlap, the booking horizon, the cancel notice, reminder timing, i18n key parity (including `{placeholders}`), FAQ search, admin argument parsing, the rate limiter, and env parsing. They do not need Postgres. GitHub Actions runs lint, typecheck, and tests on Node 22.

## Environment variables

Copy `.env.example`. Never commit a real `.env`.

| Variable | Required | Purpose |
| --- | --- | --- |
| `BOT_TOKEN` | yes | BotFather token |
| `DATABASE_URL` | yes | Postgres connection string |
| `OPERATOR_CHAT_ID` | no | Operators group. Empty disables handoff |
| `OPERATOR_LANGUAGE` | no | `en`, `ru`, or `pl` for group messages. Default `en` |
| `ADMIN_IDS` | no | Comma-separated Telegram user ids |
| `BUSINESS_NAME` | no | Default `Studio Nova` |
| `BUSINESS_TIMEZONE` | no | IANA zone. Default `Europe/Warsaw` |
| `CURRENCY` | no | ISO currency. Default `PLN` |
| `BOT_MODE` | no | `polling` or `webhook` |
| `WEBHOOK_URL` | webhook | Public `https://…/telegram/webhook` |
| `WEBHOOK_SECRET` | webhook | 16–256 letters, digits, `_`, or `-`. Telegram sends it back as a header |
| `PORT` | no | Health port, and the webhook port. Default `8080` |
| `LOG_LEVEL` | no | pino level. Default `info` |
| `SLOT_STEP_MIN` | no | Grid step, 5–120. Default `30` |
| `BOOKING_DAYS` | no | How far ahead customers can book. Default `14` |
| `CANCEL_NOTICE_HOURS` | no | Minimum notice to cancel or reschedule. Default `3` |
| `MIN_LEAD_MINUTES` | no | A slot must start at least this far ahead. Default `30` |
| `RATE_LIMIT` | no | Messages per window in private chats. Default `20` |
| `RATE_WINDOW_MS` | no | Rate window. Default `60000` |

Admins and the operators group are not rate limited.

## Deployment

The process must stay running. It either long-polls Telegram or receives webhooks, and it sends reminders itself. Use **one** instance. The container runs `prisma migrate deploy` and then the bot. After the first deploy, seed once with `node dist/seed.js` (Railway one-off command, or `fly ssh console -C "node dist/seed.js"`).

`GET /health` checks Postgres. Point the platform health check at that path.

### Railway

1. Create a project and add the PostgreSQL plugin. Railway sets `DATABASE_URL`.
2. Deploy this repo with the Dockerfile (`railway.toml` is included).
3. Set `BOT_TOKEN`, `OPERATOR_CHAT_ID`, `ADMIN_IDS`, and the business settings.
4. For polling, set `BOT_MODE=polling` and keep a single replica that is not allowed to sleep.
5. For webhooks, set `BOT_MODE=webhook`, `WEBHOOK_SECRET`, and `WEBHOOK_URL` to `https://<your-railway-domain>/telegram/webhook`.
6. Open the deploy logs and confirm a line `polling started` or `webhook is set`, then `curl` `/health`.

### Fly.io

1. [Install flyctl](https://fly.io/docs/flyctl/install/) and `fly auth login`.
2. Change the `app` name in `fly.toml` if `studio-nova-bot` is taken.
3. Create a database and set the secrets:

```bash
fly postgres create --name studio-nova-db
fly postgres attach studio-nova-db
fly secrets set BOT_TOKEN=... OPERATOR_CHAT_ID=... ADMIN_IDS=...
```

`fly.toml` keeps one machine running (`auto_stop_machines = "off"`, `min_machines_running = 1`) so polling and reminders are not paused. The HTTP service is the health check, and it is also the webhook endpoint if you switch `BOT_MODE`.

4. Deploy:

```bash
fly deploy
fly logs
```

5. For webhooks, set `BOT_MODE=webhook`, `WEBHOOK_URL=https://<app>.fly.dev/telegram/webhook`, and `WEBHOOK_SECRET`, then redeploy. Polling is the simpler default on a machine that stays up.

## What I'd improve next

- A way to change the news opt-in after the first answer, and a day-off calendar so a specialist can block a date without editing the weekly hours.
- Redis (or Postgres) for sessions and the rate limit, plus a reminder claim that survives a crash between "marked sent" and Telegram's reply. Today a kill in that gap can skip one reminder.
- Payments or a deposit, and a real calendar sync for the specialists.
- A small web inbox for operators who do not want to live in the Telegram group. Photos are refused on purpose for now.
- Stronger overlap protection in the database itself (an exclusion constraint), not only the serializable transaction.
