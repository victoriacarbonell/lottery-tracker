<h1 align="center">
  <img src="docs/assets/banner.svg" alt="Mis loterías: my lottery tickets all year round, who paid and who owes, on my phone" width="100%">
</h1>

<p align="center">
  <a href="https://my-lottery-tracker.vercel.app"><img src="https://img.shields.io/badge/live%20demo-Vercel-000000" alt="Live demo on Vercel"></a>
  <img src="https://img.shields.io/badge/PWA-offline-1f4e9c" alt="Installable PWA that works offline">
  <img src="https://img.shields.io/badge/dependencies-0-e8b21c" alt="No dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-PolyForm%20Strict-F472B6" alt="License: PolyForm Strict 1.0.0"></a>
</p>

A mobile-first web app to keep track of the lottery tickets I buy all year round, from the Spanish Christmas Lottery (*Lotería de Navidad*) to Euromillones, La Primitiva or La Quiniela, and to sort out who owes whom when they are shared.

In Spain it is common to share a *décimo* (a tenth of a lottery ticket) or a weekly bet with family, friends or coworkers, and it is easy to lose track. Who paid? Who still owes me 5 €? Where is the photo of the ticket? This app answers those questions on my phone. Everything stays on the device unless I turn on the optional encrypted copy in the cloud.

**Live demo: [my-lottery-tracker.vercel.app](https://my-lottery-tracker.vercel.app)** (open it on your phone and add it to the home screen)

> The interface is in Spanish because the lottery is a Spanish tradition. The code, comments and docs are in English.

| Tickets | Choosing the game | Choosing who plays | Numbers | Parts and groups | Summary in words |
|---|---|---|---|---|---|
| ![Ticket list with the next draw and upcoming draws](docs/screenshots/tickets.png) | ![Assistant asking which game it is](docs/screenshots/assistant.png) | ![Picking people, with the Familia group ticked](docs/screenshots/assistant-people.png) | ![Euromillones ticket with two bets](docs/screenshots/ticket-bets.png) | ![Ticket form with parts and group buttons](docs/screenshots/ticket-form.png) | ![Plain-words summary before saving](docs/screenshots/ticket-summary.png) |

| Ticket detail | La Quiniela | People and groups | Saldos | Resumen | Mi cuenta | What's new |
|---|---|---|---|---|---|---|
| ![Ticket detail with gifted parts](docs/screenshots/ticket-detail.png) | ![Quiniela ticket with a double and the pleno al 15](docs/screenshots/quiniela.png) | ![People with saved groups](docs/screenshots/people.png) | ![Saldos: who owes what, with a button to send a message](docs/screenshots/balances.png) | ![Resumen with spending by game, in the Saldos tab](docs/screenshots/summary.png) | ![Mi cuenta with the automatic copy in the cloud and the backup](docs/screenshots/account.png) | ![The bell with the news and «Marcar todas como leídas»](docs/screenshots/news.png) |

<sub>Screenshots use made-up sample data.</sub>

## Features

- **All the usual games**: *décimos* of the Lotería Nacional (Christmas, *El Niño*, Thursdays, Saturdays and special or extraordinary draws), Euromillones, La Primitiva, Bonoloto, El Gordo de la Primitiva, EuroDreams and La Quiniela. Each ticket has its draw date, which the app suggests from the game's draw days, and the usual price, worked out from the number of bets (doubles and triples included in La Quiniela, also in the *pleno al 15*). Both can be changed by hand, and tickets below a game's minimum (1 € in Bonoloto, two bets in La Quiniela) get a warning.
- **Tickets**: the number or the bets (numbers, stars, *número clave*, *reintegro*, or 1 X 2 and the *pleno al 15*), a friendly name ("the one from the hairdresser"), where it was bought, price, notes and photos. The numbers are optional: an automatic bet or a photo is enough.
- **Upcoming and past draws**: the list shows the draws still to come first, then the ones already drawn, and can be filtered by game.
- **New-ticket assistant**: the + button first asks which game it is and what the ticket is for (just for me, a gift, or shared with everyone paying their part) and fills in parts and payments, so the usual cases need no fractions. Anything else goes to the full form.
- **Shared tickets**: pick who takes part and what fraction of a décimo each one has (½, ⅓, ¼, one whole…). Ticking someone splits it evenly, and the app warns if the parts don't add up to the décimos bought. Each part is shown as a percentage and in euros, split to the cent.
- **Several décimos with the same number** in one entry, for example one bought for each member of the family. Prizes and the tax-free allowance are worked out per décimo.
- **Plain-words summary** before saving: "you play it with 25 more people, each one owes you 0,77 €, the prize is split evenly", to check it is what you meant.
- **Taking part is separate from paying**: by default each person pays for their own part, *Es un regalo* makes it a gift in one tap, and *Otro reparto* lets each one put in any amount (say, my father pays for my mother's part as well). The prize is always shared by parts, debts follow what each person puts in, and gifts are worked out from the difference 🎁.
- **Many people at once and groups**: paste a list of names (one per line, say from a WhatsApp group) to add them all, and save groups such as "Family" to tick everyone in one tap.
- **Copy a ticket**: start a new ticket from an existing one. For Christmas it is another décimo of the same draw (handy for one for each child); for weekly games it keeps the numbers and the people and moves to the following draw.
- **People with a face**: add a photo to each person, or they get a coloured circle with 👤. Each new person gets a random colour that nobody else has yet, so they are easy to tell apart.
- **Saldos (balances)**: who owes me and whom I owe, per person and per ticket. Debts in both directions cancel out. One tap marks a debt as settled, another opens the phone's share menu with a ready-to-send WhatsApp message.
- **Calendar, search and undo**: any upcoming draw can be added to the phone's calendar with a reminder the evening before; the search finds tickets by number, name, person, place or day, ignoring accents; and anything deleted can be brought back with *Deshacer* for a few seconds.
- **Filters that add up**: filter the list by game and by year (and search). The totals at the top count only what is shown, with a note saying what is filtered, and draws already over are faded out.
- **Reminder to keep a copy in the cloud**: until someone has a user, the app asks them to create one every time they open it (or come back after an hour away); whoever signed out on that phone is asked to sign in again. *Ahora no* closes it.
- **Swipe to settle**: swipe a person in Saldos to the left to settle up, or a ticket still to pay to mark it paid, with *Deshacer* in case of a mistake.
- **Year chart**: in Saldos, under the summary, what you spent and won (approx., after tax) each year.
- **A little vibration** on saving, deleting and prizes, on phones that allow it (Android; not iPhone). It can be turned off in Ayuda.
- **Dark mode**: follows the phone's setting, or fixed to light or dark in Ayuda.
- **Totals**: what I have spent, split between my own parts and the parts I paid for and gave away, plus what I paid up front and what is pending, and what I spent in each game.
- **Prize estimate**: after the draw, the ticket itself asks whether it won, without going into edit mode. For Christmas, the official prizes are buttons that add up (a centena plus the reintegro, say), each with a plain explanation of what it means; for other draws, enter the prize (per décimo, or for the whole ticket in other games) and the app estimates my net share. Prizes above 40,000 € per décimo or winning bet are taxed at 20 %, and the allowance is split in proportion to each person's parts.
- **Christmas countdown** from December to 6 January: a countdown to the Christmas draw and then to *El Niño*. The rest of the year the header shows my next draw instead. The app's colours and icon stay the same all year.
- **Installable and offline**: it can be added to the home screen and opened without a connection.
- **Bigger text**: four text sizes for people who see poorly (the whole app scales, as everything is sized in `rem`), and pinch-to-zoom stays on.
- **Welcome tour, what's new and help**: seven short cards the first time the app opens; what's new behind a bell in the header, with a dot while there is something unread (it never pops up on its own; *Marcar todas como leídas* clears it, and someone new finds everything unread); plus a Help tab with a short guide and answers to common questions (gifts, parts, prizes, where the data lives).
- **Moving to a new address**: data saved in the browser belongs to one address, so the old address (xmas-lottery-tracker.vercel.app) hands everything to the new one (my-lottery-tracker.vercel.app) browser to browser, with `postMessage` and no server. The new address accepts data only from the old one and from the window that opened it, asks first and adds it without deleting anything. People with a user just sign in there. After the move the old address is locked and explains how to change the home screen icon, and the new one reminds to do it until it is opened from its own icon. Nothing is deleted on the old address, so the move can be repeated if something went missing.
- **Backups**: export everything (photos included) as one JSON file through the phone's share sheet, or copy it as text, and restore or paste it later. Restoring brings back what is missing and never replaces newer changes.
- **Automatic copy in the cloud** (optional, off by default): with a username and a password (no email), every change is encrypted on the phone and uploaded a few seconds later, Signing in on any phone brings everything back, even after clearing the browser's data. The same user can be on several phones: each one merges what the others changed (the latest change to each thing wins, deletions included) when it is opened and before every upload. The welcome tour and a reminder offer to turn it on, and a "not a robot" check (Cloudflare Turnstile, usually invisible) keeps programs from creating fake users.

## ⚠️ Where your data is stored

**All data is stored in your browser, on your device** (IndexedDB). Unless you turn on the automatic copy, none of it is uploaded anywhere and nobody else can see it. The published site only counts visits with [Vercel Web Analytics](https://vercel.com/docs/analytics) (page, country and device type, without cookies), never tickets or people. When someone creates a user or signs in, [Cloudflare Turnstile](https://www.cloudflare.com/application-services/products/turnstile/) checks that it is a person and not a program; its script is loaded only then, never on a normal visit.

This also means that **the data is lost if you**:

- **clear the browser's data** (history, cookies or "website data") for this site,
- **delete the app from the home screen** (on iPhone, its data goes with it),
- uninstall or reset the browser, change phone, or restore the phone without a backup.

To avoid losing it:

1. **Don't clear the browser's data for this site** if you want to keep your tickets.
2. **Install it on the home screen** (iPhone: Safari → Share → *Add to Home Screen*; Android: Chrome → ⋮ → *Install app*) and always open it from there. On iPhone, Safari and the home screen app keep **separate** data.
3. **Turn on the automatic copy** (*Mi cuenta → Copia automática en la nube*) and note the password somewhere safe, or **save a backup now and then** (*Mi cuenta → Guardar copia*). The app reminds you if your last backup is more than 7 days old. To recover, sign in with *Ya tengo usuario: entrar* or use *Restaurar copia*.

Also note that data belongs to the address (domain) where the app is hosted: a new address starts empty. For the move to my-lottery-tracker.vercel.app the app carries the data over itself (see *Moving to a new address* above); otherwise, sign in or restore a backup.

## Tech stack and decisions

Plain HTML, CSS and JavaScript (ES modules). No framework, no build step and no dependencies.

| Decision | Why |
|---|---|
| **No backend of its own** | It is a personal tool. By default the data stays on the device: no account, no hosting costs and no personal data on a server. The copy in the cloud is opt-in. |
| **Optional encrypted copy on Supabase, with username and password** | Clearing the browser's data loses everything. Supabase Auth handles sign-in (the username is mapped to an address on a reserved domain, so no email is needed or sent), and row level security lets each person reach only their own row ([`supabase/lottery-backups.sql`](supabase/lottery-backups.sql)). The data is encrypted on the phone with an AES-GCM key derived from the password (PBKDF2), so the server only stores unreadable text. Without email a forgotten password cannot be reset: the copy is lost, by design. |
| **Two secrets from one password** | The password itself is not sent when creating a user. PBKDF2 (600,000 rounds) and HKDF turn it into two unrelated secrets: one encrypts and never leaves the phone, the other is what Supabase gets as the password. Users created before this are moved when they sign in; until then, and when a password is mistyped, the older sign-in (which does send it) is also tried. |
| **Merging instead of overwriting** | Each person, ticket, photo and group keeps the time of its last change, and deletions leave a mark ([`js/core/merge.js`](js/core/merge.js)). An upload only goes through if the copy is still the version this phone last saw; otherwise it downloads it, merges and tries again. Tabs open at the same time do the same through IndexedDB. It relies on the phones' clocks being roughly right. |
| **Security headers** ([`vercel.json`](vercel.json)) | A strict Content Security Policy (scripts only from the app itself, no inline scripts, network only to Supabase and Google Fonts, plus Cloudflare for the "not a robot" check), no framing (clickjacking), `nosniff`, no referrer and no access to location, microphone or payments. Even if some text ever slipped past the escaping, the browser would refuse to run it. |
| **IndexedDB** instead of `localStorage` | Ticket photos quickly exceed `localStorage`'s ~5 MB limit. The app falls back to `localStorage` if IndexedDB is unavailable. |
| **Photos compressed on the device** | Images are resized and re-encoded as JPEG (canvas), so dozens of tickets fit comfortably in storage and in backups. |
| **PWA** (manifest + service worker) | Home screen icon, full-screen UI and offline use. The service worker is network-first, so updates arrive when online. |
| **`navigator.storage.persist()`** | Asks the browser not to evict the data when the device is low on space. |
| **Schema migration** | `migrateState` upgrades data saved by older versions (for example, euro amounts become fractions of a décimo while every debt stays the same) and validates imported backups (for example, only real JPEG, PNG, WebP or GIF images are accepted for photos, and unknown colours are replaced). |
| **Pure money logic, unit-tested** | All calculations live in `js/core/calculations.js` (and the plain-words summary in `js/tickets/describe.js`), with no DOM access, and are tested with Node's built-in test runner. Amounts are split in cents to avoid rounding errors |

## Project structure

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

## Running it

Serve the folder with any static server (`npm start`, or `python3 -m http.server`) and open it on `localhost`; `npm test` runs the unit tests, `npm run lint` the linter (it also limits how long and complex a function can be) `npm run format` lays out the code and `npm run typecheck` has TypeScript check the types in its comments (there is still no build step). It needs Node.js 22 or later for those and nothing to install. The browser tests (`npm run test:e2e`) need Playwright: `npm install --no-save playwright && npx playwright install chromium`. With an empty [`js/config.js`](js/config.js) the app runs only on the device, without the copy in the cloud.

## Deployment

The live version is a static site on **Vercel**, with **Supabase** for sign-in and the encrypted copies and **Cloudflare Turnstile** as the CAPTCHA. The table and its row level security policies are in [`supabase/lottery-backups.sql`](supabase/lottery-backups.sql), the public configuration (project URL, publishable key and Turnstile site key) in [`js/config.js`](js/config.js), and the security headers in [`vercel.json`](vercel.json). When the list of app files changes, `CACHE_NAME` in [`sw.js`](sw.js) is bumped so installed copies refresh their offline cache.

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
