<h1 align="center">
  <img src="docs/assets/banner.svg" alt="Xmas Lottery Tracker: my Christmas lottery tickets, who paid and who owes, on my phone" width="100%">
</h1>

<p align="center">
  <a href="https://xmas-lottery-tracker.vercel.app"><img src="https://img.shields.io/badge/live%20demo-Vercel-000000" alt="Live demo on Vercel"></a>
  <img src="https://img.shields.io/badge/PWA-offline-c4122f" alt="Installable PWA that works offline">
  <img src="https://img.shields.io/badge/dependencies-0-e8b21c" alt="No dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-PolyForm%20Strict-F472B6" alt="License: PolyForm Strict 1.0.0"></a>
</p>

A mobile-first web app to keep track of the tickets I buy for the Spanish Christmas Lottery (*Lotería de Navidad*), and to sort out who owes whom when they are shared.

In Spain it is common to share a *décimo* (a tenth of a lottery ticket) with family, friends or coworkers, and by mid-December it is easy to lose track. Who paid? Who still owes me 5 €? Where is the photo of the ticket? This app answers those questions on my phone, with no account and no server.

**Live demo: [xmas-lottery-tracker.vercel.app](https://xmas-lottery-tracker.vercel.app)** (open it on your phone and add it to the home screen)

> The interface is in Spanish because the lottery is a Spanish tradition. The code, comments and docs are in English.

| Tickets | New ticket assistant | Choosing who plays | Parts and groups | Summary in words |
|---|---|---|---|---|
| ![Ticket list](docs/screenshots/tickets.png) | ![Assistant asking what the ticket is for](docs/screenshots/assistant.png) | ![Picking people, with the Familia group ticked](docs/screenshots/assistant-people.png) | ![Ticket form with parts and group buttons](docs/screenshots/ticket-form.png) | ![Plain-words summary before saving](docs/screenshots/ticket-summary.png) |

| Ticket detail | People and groups | Balances | Totals |
|---|---|---|---|
| ![Ticket detail with gifted parts](docs/screenshots/ticket-detail.png) | ![People with saved groups](docs/screenshots/people.png) | ![Balances](docs/screenshots/balances.png) | ![Summary with spending breakdown](docs/screenshots/summary.png) |

<sub>Screenshots use made-up sample data.</sub>

## Features

- **Tickets**: number, friendly name ("the one from the hairdresser"), draw (Christmas or *El Niño*), where it was bought, price, notes and photos.
- **New-ticket assistant**: the + button first asks what the ticket is for (just for me, a gift, or shared with everyone paying their part) and fills in parts and payments, so the usual cases need no fractions. Anything else goes to the full form.
- **Shared tickets**: pick who takes part and what fraction of a décimo each one has (½, ⅓, ¼, one whole…). Ticking someone splits it evenly, and the app warns if the parts don't add up to the décimos bought. Each part is shown as a percentage and in euros, split to the cent.
- **Several décimos with the same number** in one entry, for example one bought for each member of the family. Prizes and the tax-free allowance are worked out per décimo.
- **Plain-words summary** before saving: "you play it with 25 more people, each one owes you 0,77 €, the prize is split evenly", to check it is what you meant.
- **Taking part is separate from paying**: by default each person pays for their own part, *Es un regalo* makes it a gift in one tap, and *Otro reparto* lets each one put in any amount (say, my father pays for my mother's part as well). The prize is always shared by parts, debts follow what each person puts in, and gifts are worked out from the difference 🎁.
- **Many people at once and groups**: paste a list of names (one per line, say from a WhatsApp group) to add them all, and save groups such as "Family" to tick everyone in one tap.
- **Copy a ticket**: start a new ticket from an existing one, handy for one décimo for each child.
- **People with a face**: add a photo to each person, or they get a coloured circle with 👤. Each new person gets a random colour that nobody else has yet, so they are easy to tell apart.
- **Balances**: who owes me and whom I owe, per person and per ticket. Debts in both directions cancel out. One tap marks a debt as settled, another copies a ready-to-send WhatsApp message.
- **Totals**: what I have spent, split between my own parts and the parts I paid for and gave away, plus what I paid up front and what is pending.
- **Prize estimate**: after the draw, enter the prize per ticket and the app estimates my net share. Prizes above 40,000 € per ticket are taxed at 20 %, and the allowance is split in proportion to each person's parts.
- **Countdown** to the draw.
- **Installable and offline**: it can be added to the home screen and opened without a connection.
- **Bigger text**: four text sizes for people who see poorly (the whole app scales, as everything is sized in `rem`), and pinch-to-zoom stays on.
- **Welcome tour and help**: five short cards the first time the app opens, plus a Help tab with a short guide and answers to common questions (gifts, parts, prizes, where the data lives).
- **Backups**: export everything (photos included) as one JSON file through the phone's share sheet, and restore it later.

## ⚠️ Where your data is stored

**All data is stored only in your browser, on your device** (IndexedDB). There is no server and no account: nothing is uploaded anywhere, and nobody else can see it.

This also means that **the data is lost if you**:

- **clear the browser's data** (history, cookies or "website data") for this site,
- **delete the app from the home screen** (on iPhone, its data goes with it),
- uninstall or reset the browser, change phone, or restore the phone without a backup.

To avoid losing it:

1. **Don't clear the browser's data for this site** if you want to keep your tickets.
2. **Install it on the home screen** and always open it from there. On iPhone, Safari and the home screen app keep **separate** data.
3. **Save a backup now and then** (*Resumen → Guardar copia*). The app reminds you if your last backup is more than 7 days old. To recover, use *Restaurar copia*.

Also note that data belongs to the address (domain) where the app is hosted. If the URL changes, the app starts empty: restore a backup.

## Tech stack and decisions

Plain HTML, CSS and JavaScript (ES modules). No framework, no build step and no dependencies.

| Decision | Why |
|---|---|
| **No backend** | It is a personal tool. Keeping data on the device means no accounts, no hosting costs and no personal data on a server. |
| **IndexedDB** instead of `localStorage` | Ticket photos quickly exceed `localStorage`'s ~5 MB limit. The app falls back to `localStorage` if IndexedDB is unavailable. |
| **Photos compressed on the device** | Images are resized and re-encoded as JPEG (canvas), so dozens of tickets fit comfortably in storage and in backups. |
| **PWA** (manifest + service worker) | Home screen icon, full-screen UI and offline use. The service worker is network-first, so updates arrive when online. |
| **`navigator.storage.persist()`** | Asks the browser not to evict the data when the device is low on space. |
| **Schema migration** | `migrateState` upgrades data saved by older versions (for example, euro amounts become fractions of a décimo while every debt stays the same) and validates imported backups (for example, only `data:image/` URLs are accepted for photos). |
| **Pure money logic, unit-tested** | All calculations live in `js/calculations.js` (and the plain-words summary in `js/describe.js`), with no DOM access, and are tested with Node's built-in test runner. Amounts are split in cents to avoid rounding errors |

## Project structure

```
index.html            Markup and dialogs
css/styles.css        Styles (light and dark theme, mobile-first)
js/app.js             Entry point: state, rendering and event wiring
js/model.js           Data shapes, constants and migration of stored data
js/calculations.js    Parts, payments, balances, totals and prize estimate (pure functions)
js/views.js           HTML builders for each screen (all user input is escaped)
js/ticket-form.js     New / edit ticket dialog
js/assistant.js       New-ticket assistant (just for me, a gift, shared…)
js/describe.js        A ticket told in plain words, shown before saving
js/people-tools.js    Dialogs to add several people and to edit groups
js/storage.js         IndexedDB persistence
js/backup.js          Export and import of backups
js/photos.js          Image compression (ticket photos and avatars)
js/dialogs.js         Toasts and confirm/prompt dialogs
js/countdown.js       Countdown to the draw
js/tour.js            Welcome tour shown on first open
js/text-size.js       Text size setting
sw.js                 Service worker (offline support)
manifest.webmanifest  PWA manifest
tests/                Unit tests
```

## Running it locally

ES modules and service workers need a web server (opening `index.html` directly will not work):

```bash
npm start
```

Then open the URL it prints. Run the tests with:

```bash
npm test
```

Requires Node.js 18 or later. There is nothing to install.

## Deploying

Running your own unmodified copy for a noncommercial purpose is what the license
allows. Modifying it, sharing copies or any commercial use is not; see
[License and disclaimer](#license-and-disclaimer).

Any static host works. On **Vercel**: *Add New → Project* → import the repository → *Deploy*, with no configuration. Then open the URL on your phone and install it:

- **iPhone (Safari):** Share → *Add to Home Screen*.
- **Android (Chrome):** ⋮ menu → *Install app*.

When the list of app files changes, bump `CACHE_NAME` in `sw.js` so installed copies refresh their offline cache. Stored data is not affected.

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
other use, [open an issue](https://github.com/victoriacarbonell/xmas-lottery-tracker/issues).

Prize and tax figures are estimates for personal use. Always check your ticket at an official point of sale.

---

Built with AI assistance (Claude), reviewed and adapted by me.
