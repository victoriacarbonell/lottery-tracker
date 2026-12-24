<h1 align="center">
  <img src="docs/assets/banner.svg" alt="Mis loterías: my lottery tickets all year round, who paid and who owes, on my phone" width="100%">
</h1>

<p align="center">
  <a href="https://my-lottery-tracker.vercel.app"><img src="https://img.shields.io/badge/live%20demo-Vercel-000000" alt="Live demo on Vercel"></a>
  <a href="https://github.com/victoriacarbonell/lottery-tracker/actions/workflows/ci.yml"><img src="https://github.com/victoriacarbonell/lottery-tracker/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <img src="https://img.shields.io/badge/PWA-offline-1f4e9c" alt="Installable PWA that works offline">
  <img src="https://img.shields.io/badge/dependencies-0-e8b21c" alt="No dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-PolyForm%20Strict-F472B6" alt="License: PolyForm Strict 1.0.0"></a>
</p>

A mobile-first web app to keep track of the lottery tickets I buy all year round, from the Spanish Christmas Lottery (*Lotería de Navidad*) to Euromillones, La Primitiva or La Quiniela, and to sort out who owes whom when they are shared.

In Spain it is common to share a *décimo* (a tenth of a lottery ticket) or a weekly bet with family, friends or coworkers, and it is easy to lose track. Who paid? Who still owes me 5 €? Where is the photo of the ticket? This app answers those questions on my phone. Everything stays on the device unless I turn on the optional encrypted copy in the cloud.

**Live demo: [my-lottery-tracker.vercel.app](https://my-lottery-tracker.vercel.app)** (open it on your phone and add it to the home screen)

> The interface is in Spanish because the lottery is a Spanish tradition. The code, comments and docs are in English.

**Contents:** [Features](#features) · [Where your data is stored](#where-your-data-is-stored) · [Architecture](#architecture) · [Security](#security) · [Quality](#quality) · [Decisions](#decisions) · [Running it](#running-it) · [Deployment](#deployment) · [License](#license-and-disclaimer)

| Tickets | Choosing the game | Choosing who plays | Numbers | Parts and groups | Summary in words |
|---|---|---|---|---|---|
| ![Ticket list with the next draw and upcoming draws](docs/screenshots/tickets.png) | ![Assistant asking which game it is](docs/screenshots/assistant.png) | ![Picking people, with the Familia group ticked](docs/screenshots/assistant-people.png) | ![Euromillones ticket with two bets](docs/screenshots/ticket-bets.png) | ![Ticket form with parts and group buttons](docs/screenshots/ticket-form.png) | ![Plain-words summary before saving](docs/screenshots/ticket-summary.png) |

| Ticket detail | La Quiniela | People and groups | Saldos | Resumen | Mi cuenta | What's new |
|---|---|---|---|---|---|---|
| ![Ticket detail with gifted parts](docs/screenshots/ticket-detail.png) | ![Quiniela ticket with a double and the pleno al 15](docs/screenshots/quiniela.png) | ![People with saved groups](docs/screenshots/people.png) | ![Saldos: who owes what, with a button to send a message](docs/screenshots/balances.png) | ![Resumen with spending by game, in the Saldos tab](docs/screenshots/summary.png) | ![Mi cuenta with the automatic copy in the cloud and the backup](docs/screenshots/account.png) | ![The bell with the news and «Marcar todas como leídas»](docs/screenshots/news.png) |

<sub>Screenshots use made-up sample data.</sub>

## Features

**All the usual games**
- *Décimos* of the Lotería Nacional (Christmas, *El Niño*, Thursdays, Saturdays and special draws), Euromillones, La Primitiva, Bonoloto, El Gordo de la Primitiva, EuroDreams and La Quiniela.
- The app suggests the draw date and works out the usual price from the bets, doubles and triples of La Quiniela included. Both can be changed by hand, and a ticket below the game's minimum gets a warning.
- Each ticket keeps its number or bets, a friendly name ("the one from the hairdresser"), where it was bought, notes and photos.

**Shared without fractions in your head**
- An assistant asks which game it is and who it is for (just for me, a gift, or shared) and fills in the rest.
- Each person has a part (½, ⅓, 1/26…), shown as a percentage and in euros, split to the cent. The app warns if the parts do not add up.
- Taking part is separate from paying: each one pays their part, it is a gift, or everyone puts in any amount. The prize always follows the parts, and debts follow the money.
- A summary in plain words before saving: "you play it with 25 more people, each one owes you 0,77 €".
- Paste a list of names to add many people at once, and save groups such as "Family".

**Who owes whom**
- Balances per person and per ticket; debts in both directions cancel out.
- Settle with a tap or a swipe, with undo, or send the sum as a ready-made WhatsApp message.
- Totals, spending by game and a chart by year.

**After the draw**
- The ticket itself asks whether it won. For Christmas, the official prizes are buttons that add up, each with a plain explanation.
- It estimates the net share: 20 % tax above 40,000 € per décimo or winning bet, with the allowance split in proportion to the parts.

**Made for a phone**
- Installable, and it works without a connection.
- Christmas countdown, dark mode, four text sizes, calendar reminders, search that ignores accents, filters, a welcome tour and a help tab.

**Data that stays safe**
- Backups by hand, as a file or as text. Restoring brings back what is missing and never replaces newer changes.
- Optional encrypted copy in the cloud, with a username and a password and no email. The same user can be on several phones, and each one merges what the others changed.
- When the app moved to a new address, the old one learned to hand its data over directly, browser to browser, with no server in between.

## Where your data is stored

**All data is stored in your browser, on your device** (IndexedDB). Unless you turn on the automatic copy, none of it is uploaded anywhere and nobody else can see it. The published site only counts visits with [Vercel Web Analytics](https://vercel.com/docs/analytics) (page, country and device type, without cookies), never tickets or people. When someone creates a user or signs in, [Cloudflare Turnstile](https://www.cloudflare.com/application-services/products/turnstile/) checks that it is a person and not a program; its script is loaded only then, never on a normal visit.

This also means that **the data is lost if you**:

- **clear the browser's data** (history, cookies or "website data") for this site,
- **delete the app from the home screen** (on iPhone, its data goes with it),
- uninstall or reset the browser, change phone, or restore the phone without a backup.

To avoid losing it:

1. **Don't clear the browser's data for this site** if you want to keep your tickets.
2. **Install it on the home screen** (iPhone: Safari → Share → *Add to Home Screen*; Android: Chrome → ⋮ → *Install app*) and always open it from there. On iPhone, Safari and the home screen app keep **separate** data.
3. **Turn on the automatic copy** (*Mi cuenta → Copia automática en la nube*) and note the password somewhere safe, or **save a backup now and then** (*Mi cuenta → Guardar copia*). The app reminds you if your last backup is more than 7 days old. To recover, sign in with *Ya tengo usuario: entrar* or use *Restaurar copia*.

Also note that data belongs to the address (domain) where the app is hosted: a new address starts empty. For the move to my-lottery-tracker.vercel.app the app carries the data over itself (see [Data that stays safe](#features) above); otherwise, sign in or restore a backup.

## Architecture

Plain HTML, CSS and JavaScript (ES modules): no framework, no build step and no dependencies. The modules are grouped by what they do, and dependencies go one way only: each box may use what its arrows lead to and whatever comes after, never the other way round.

<p align="center">
  <img src="docs/assets/architecture.svg" alt="app.js uses tickets, people, home and backup; backup uses home and cloud; home uses cloud; tickets, people and cloud use shared; shared uses core" width="560">
</p>

| Folder | What is in it |
|---|---|
| [`js/core/`](js/core) | The data and its rules: games, money, merging, saving. It knows nothing about the screens |
| [`js/shared/`](js/shared) | Pieces every screen uses: dialogs, avatars, photos, swiping, formats |
| [`js/tickets/`](js/tickets) | The list, the form, the assistant and the detail of a ticket |
| [`js/people/`](js/people) | People, groups and balances |
| [`js/cloud/`](js/cloud) | The user, the encryption and the copy in the cloud |
| [`js/backup/`](js/backup) | Copies by hand, and the move from the old address |
| [`js/home/`](js/home) | The header, the welcome tour, the news and the settings |

**How a change travels:** a screen calls `commit()` in [`js/core/store.js`](js/core/store.js), the only place that changes the data. It dates what changed, draws the screens again, saves to IndexedDB and, with the cloud copy on, encrypts and uploads it a few seconds later.

<details>
<summary><b>Every file, one by one</b></summary>

```
index.html                      Markup and dialogs
vercel.json                     Security headers (Content Security Policy and others)
css/styles.css                  Styles (light and dark theme, mobile-first)

js/app.js                       Entry point: rendering, event wiring and start
js/config.js                    Supabase URL, publishable key and Turnstile site key (empty = no cloud copy)
js/boot.js                      Text size and look applied before the first paint
js/analytics.js                 Vercel Web Analytics, only on the published site

js/core/                        The data and its rules, with no screen: it depends on nothing outside this folder
js/core/model.js                Data shapes and constants
js/core/migrate.js              Turning stored data, a backup or an older version into those shapes
js/core/merge.js                Merging two versions of the data (pure functions)
js/core/games.js                The games: draw days, prices, bets and dates (pure functions)
js/core/calculations.js         Parts, payments, balances, totals and prize estimate (pure functions)
js/core/store.js                The data in memory: the only place that changes and saves it
js/core/storage.js              IndexedDB persistence

js/shared/                      Pieces every screen uses
js/shared/utils.js              Small helpers: DOM, text, numbers and fractions
js/shared/dialogs.js            Toasts and confirm/prompt dialogs
js/shared/views.js              HTML of people, groups and shared pieces (all user input is escaped)
js/shared/photos.js             Image compression (ticket photos and avatars)
js/shared/swipe.js              Swipe a card to the left to mark it paid
js/shared/haptics.js            Short vibrations where the phone allows them

js/tickets/                     The list, the form, the assistant and the detail of a ticket
js/tickets/ticket-views.js      HTML of the list of tickets, their detail and the prize
js/tickets/ticket-actions.js    Saving and deleting tickets
js/tickets/ticket-form.js       New / edit ticket dialog: game, draw, price and prize
js/tickets/ticket-fields.js     Its simple fields: reading them, their words and what they start with
js/tickets/shares-editor.js     The part of that form about who plays and who pays
js/tickets/shares-text.js       What that part says in words (pure functions)
js/tickets/bets-editor.js       The part about the bets
js/tickets/photo-picker.js      The part about the photos
js/tickets/ticket-detail.js     A ticket's own dialog: prize, copy, calendar and photos
js/tickets/assistant.js         New-ticket assistant (just for me, a gift, shared…)
js/tickets/describe.js          A ticket told in plain words, shown before saving
js/tickets/calendar.js          A draw as a calendar event

js/people/                      People, groups and balances
js/people/people-actions.js     What can be done with people, groups and balances
js/people/people-tools.js       Dialogs to add several people and to edit groups
js/people/money-views.js        HTML of balances, the summary and the chart by year

js/cloud/                       The user and the encrypted copy
js/cloud/account.js             The user: signing up, in and out, and keeping the copy up to date
js/cloud/account-dialog.js      Username and password dialog
js/cloud/account-views.js       HTML of the cloud copy and the last backup
js/cloud/captcha.js             "Not a robot" check (Cloudflare Turnstile) when creating a user or signing in
js/cloud/cloud.js               Automatic encrypted copy in the cloud: sign-in and sync
js/cloud/uploader.js            When to upload that copy, and when to try again
js/cloud/secrets.js             The keys that come out of the password, and the encryption
js/cloud/credentials.js         What a username and a password have to be like

js/backup/                      Copies by hand, and the move from the old address
js/backup/backup.js             Export and import of backups
js/backup/backup-actions.js     The backup buttons in Mi cuenta and the reminder
js/backup/move.js               Moving the data from the old address to the new one
js/backup/move-dialogs.js       The dialogs of that move

js/home/                        The header, the welcome tour, the news and the settings
js/home/countdown.js            Header: Christmas countdown, next draw
js/home/tour.js                 Welcome tour on first open
js/home/card-drag.js            Moving its cards with the finger
js/home/news.js                 What's new, behind the bell in the header
js/home/install.js              Installing on the home screen
js/home/settings.js             The settings in Ayuda: vibration and the two below
js/home/theme.js                Light, dark or automatic look
js/home/text-size.js            Text size setting

sw.js                           Service worker (offline support)
manifest.webmanifest            PWA manifest
supabase/                       SQL for the cloud copy (table, row level security)
tests/                          Unit tests, including malicious-data checks (security.test.js)
tests/e2e/                      The app in a real browser, with a pretend Supabase
eslint.config.js                Lint rules: real mistakes, and limits on length and complexity
.prettierrc.json                How the code is laid out
tsconfig.json, globals.d.ts     Type checking: the code is JavaScript, with its types in comments
.github/workflows/              Lint, format, types and tests on every pull request and push to main
```

</details>

## Security

The app holds names, photos and who owes money to whom, so the starting point is that **a server should not be able to read any of it**, and that anything coming from outside may be hostile.

| Risk | What the app does | Checked by |
|---|---|---|
| **The server, or whoever gets into it, reads the data** | The copy is encrypted on the phone with AES-GCM (256 bits, a new random IV each time) before it is uploaded | [`cloud.test.js`](tests/cloud.test.js): nothing readable in the copy; another password or another user cannot open it |
| **The password reaches the server** | PBKDF2 (SHA-256, 600,000 rounds) and HKDF turn it into two unrelated secrets: one encrypts and stays on the phone, the other is what Supabase gets as the password | [`sync.test.js`](tests/e2e/sync.test.js): signing up and in from a real browser, looking at what is sent. [`cloud.test.js`](tests/cloud.test.js): what is sent does not open the copy |
| **The key is taken from the browser** | It is kept as a non-extractable `CryptoKey`: it can be used but not read | [`cloud.test.js`](tests/cloud.test.js) |
| **Passwords that are easy to guess** | At least 10 characters, and no common ones, runs of digits, repeated characters or the username | [`security.test.js`](tests/security.test.js) |
| **Injected code (XSS)** in a backup, the cloud copy or a name | Everything stored is cleaned when it is loaded, every value is escaped when it is shown, and only real JPEG, PNG, WebP and GIF photos are accepted | [`security.test.js`](tests/security.test.js): malicious text in every field and id, on every screen |
| **Something slips past the escaping** | A strict Content Security Policy: scripts only from the app and Cloudflare's check, none inline, and connections only to the app and Supabase. Also no framing, `nosniff` and no referrer | Set in [`vercel.json`](vercel.json) |
| **One user reaches another's copy** | Row level security: each signed-in user reaches only their own row | Set in [`lottery-backups.sql`](supabase/lottery-backups.sql) |
| **Programs creating fake users** | Cloudflare Turnstile, loaded only when someone signs up or in | [`cloud.test.js`](tests/cloud.test.js): a refused check is reported |
| **Another website sends or asks for data** during the move | Messages are taken only from the other address and from the window that opened it, and it asks before adding anything | [`paths.test.js`](tests/e2e/paths.test.js): the whole move, between the two addresses |
| **Data lost between phones or tabs** | Changes are merged, not overwritten, and an upload is refused if someone else was faster | [`merge.test.js`](tests/merge.test.js) and [`sync.test.js`](tests/e2e/sync.test.js) |

**What it does not protect from**

- **Whoever can unlock the phone.** On the device the data is not encrypted, and neither are the backups saved by hand.
- **A forgotten password.** Without an email there is no way to reset it: the copy is lost, by design.
- **Users from before the two secrets.** They are moved when they sign in. Until then, and when a password is mistyped, the older way of signing in is also tried, and that one does send the password as typed (over HTTPS).
- **What the tests do not reach.** They use a pretend Supabase, so the rules of the real database and the headers of the published site are not checked automatically. There has been no external security audit.

Found a problem? Please [open an issue](https://github.com/victoriacarbonell/lottery-tracker/issues), without private data in it.

## Quality

Every push to `main` and every pull request goes through [GitHub Actions](.github/workflows/ci.yml):

| Check | Command | What it looks at |
|---|---|---|
| **Lint** | `npm run lint` | ESLint: real mistakes, and limits that keep the code readable: 50 lines per function, complexity of 10, 300 lines per file |
| **Format** | `npm run format:check` | Prettier (`npm run format` fixes it) |
| **Types** | `npm run typecheck` | TypeScript in strict mode over plain JavaScript, with the types in JSDoc comments. Parameters without a type are allowed |
| **Unit tests** | `npm test` | Money, games, merging, encryption, malicious data and the structure itself: no import cycles, `core/` never depends on a screen, and every file is available offline |
| **Browser tests** | `npm run test:e2e` | The real app in Chromium with Playwright: sharing a ticket, settling, two phones with the same user, two tabs at once, storage failures and changing address |

There are more than 100 tests. Each bug found is meant to leave one behind, such as the one for changing the game to La Quiniela with a prize already typed.

## Decisions

| Decision | Why |
|---|---|
| **No framework and no build step** | What is in the repository is what runs. There is nothing to update for the app to keep working in a few years |
| **On the device by default** | It is a personal tool: no account, no hosting costs and no personal data on a server. The copy in the cloud is opt-in |
| **Username and password, no email** | One personal detail less to keep. Supabase Auth needs an address, so the username becomes one on a reserved domain that never gets mail |
| **Merging instead of overwriting** | Each thing keeps the time of its last change, and deletions leave a mark ([`js/core/merge.js`](js/core/merge.js)). The latest change to each thing wins. It relies on the phones' clocks being roughly right |
| **Money split in cents** | Parts such as ⅓ never lose or make up a cent. All of it is in [`js/core/calculations.js`](js/core/calculations.js), with no access to the page |
| **IndexedDB** instead of `localStorage` | Photos soon go over its limit of about 5 MB. The app falls back to `localStorage` if there is no IndexedDB, and asks the browser not to evict the data |
| **Photos compressed on the device** | They are resized and saved as JPEG, so dozens of tickets fit in the phone and in a backup |
| **Network-first service worker** | Updates arrive when there is a connection, and the app opens when there is not |
| **Old data is upgraded on load** | [`js/core/migrate.js`](js/core/migrate.js) understands every format the app has had, and cleans what comes from outside |

## Running it

With Node.js 22 or later there is nothing to install:

```bash
npm start            # serves the app; any static server does, such as python3 -m http.server
npm test             # unit tests
npm run lint         # also: npm run format, npm run typecheck
```

The browser tests need Playwright:

```bash
npm install --no-save playwright && npx playwright install chromium
npm run test:e2e
```

With an empty [`js/config.js`](js/config.js) the app runs only on the device, without the copy in the cloud.

## Deployment

A static site on **Vercel**, published on every push to `main`, with **Supabase** for the users and the encrypted copies and **Cloudflare Turnstile** for the "not a robot" check. The table and its access rules are in [`supabase/lottery-backups.sql`](supabase/lottery-backups.sql), the public configuration (address, publishable key and Turnstile site key, none of them secret) in [`js/config.js`](js/config.js), and the security headers in [`vercel.json`](vercel.json).

When the list of files changes, `CACHE_NAME` in [`sw.js`](sw.js) is bumped so that installed copies refresh what they keep for offline use.

## License and disclaimer

Copyright © 2026 Victoria Carbonell Sánchez.

This project is **source-available** under the
[PolyForm Strict License 1.0.0](LICENSE). In short (the [license text](LICENSE) is what
counts):

- **You may** read the code and use the app, unmodified, for a noncommercial purpose, such as
  keeping track of your own tickets.
- **You may not** sell it or use it commercially, share or distribute copies of it, or
  modify it or publish works based on it.

GitHub's terms let anyone view this public repository and fork it on GitHub; the
license grants nothing beyond that. It is not an open-source license. To ask for any
other use, [open an issue](https://github.com/victoriacarbonell/lottery-tracker/issues).

Prize and tax figures are estimates for personal use. Always check your ticket at an official point of sale.

---

Built with AI assistance, reviewed and adapted by me.
