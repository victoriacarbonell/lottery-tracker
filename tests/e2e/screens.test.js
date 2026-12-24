// What people see and press: photos, messages, the form, the summary and saving on the phone.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, sample, go, addPerson, isOnTop, closeDialogs } from './helpers.js';

let app;
before(async () => {
  app = await launch();
});
after(() => app.close());

describe('screens', { concurrency: 3 }, () => {
  test('a photo opens on top of the ticket and closes back to it', async () => {
    const page = await app.phone({ state: sample() });
    await page.click('[data-view=mine]');
    await page.click('#vBody [data-photo]');
    assert.ok(await isOnTop(page, '#lb img'));
    await page.click('#lb button');
    assert.equal(await page.locator('#lb').isVisible(), false);
    assert.ok(await page.locator('#dView').isVisible());
    assert.deepEqual(page.problems, []);
  });

  test('messages can be seen over the form, and after it closes', async () => {
    const page = await app.phone({ state: sample() });
    await page.click('#fab');
    await page.click('[data-choice=navidad]');
    await page.click('[data-kind=shared]');
    await page.click('#kBody [value=ana]');
    await page.click('#kNext');
    await page.locator('#eShares .frac:enabled').first().fill('1/3');
    await page.click('#eSave');
    await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('no cuadran'));
    assert.ok(await isOnTop(page, '#toast'));
    await page.click('#eEqual');
    await page.click('#eSave');
    await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('Guardado'));
    assert.ok(await isOnTop(page, '#toast'));
  });

  test('a half-typed number does not block saving after changing the game', async () => {
    const page = await app.phone();
    await page.click('#fab');
    await page.click('[data-choice=navidad]');
    await page.click('[data-kind=mine]');
    await page.fill('#eNum', '123');
    await page.selectOption('#eGame', 'euromillones');
    await page.click('#eSave');
    await page.waitForSelector('.ticket');
    assert.equal(await page.locator('#dEdit').isVisible(), false);
  });

  test('the game can be changed to La Quiniela with a prize already typed', async () => {
    const page = await app.phone();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.click('#fab');
    await page.click('[data-choice=euromillones]');
    await page.click('[data-kind=mine]');
    await page.fill('#ePrize', '20');
    await page.selectOption('#eGame', 'quiniela');
    assert.equal(await page.locator('#eBets .qgrid').count(), 1);
    assert.deepEqual(errors, []);
  });

  test('the welcome cards move with the finger, and only sideways', async () => {
    const page = await app.phone();
    await go(page, 'help');
    await page.click('#tourAgain');
    const drag = (dx, dy) =>
      page.evaluate(
        ([x, y]) => {
          const card = document.querySelector('#tourBody');
          const send = (type, clientX, clientY) => {
            const touch = new Touch({ identifier: 1, target: card, clientX, clientY });
            card.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [touch], bubbles: true }));
          };
          send('touchstart', 200, 300);
          send('touchmove', 200 + x, 300 + y);
          send('touchend');
          return document.querySelector('#tourDots').getAttribute('aria-label').split(' de ')[0];
        },
        [dx, dy],
      );
    assert.equal(await drag(150, 0), 'Paso 1', 'there is nothing before the first one');
    assert.equal(await drag(-150, 5), 'Paso 2');
    assert.equal(await drag(-40, -150), 'Paso 2', 'that was scrolling');
    assert.equal(await drag(150, 5), 'Paso 1');
  });

  test('the summary counts everything, also with a filter on in the list', async () => {
    const page = await app.phone({ state: sample() });
    await page.selectOption('#fgame', 'euromillones');
    await go(page, 'money');
    const summary = await page.innerText('#summary');
    assert.match(summary, /apuntados\s+3/);
    assert.match(summary, /gastado\s+25,00/);
  });

  test('if the saved data cannot be read, the app says so and changes nothing', async () => {
    const page = await app.phone({
      state: sample(),
      init: () => {
        const get = IDBObjectStore.prototype.get;
        IDBObjectStore.prototype.get = function (key) {
          if (key === 'state' && !sessionStorage.works) throw new DOMException('Broken', 'UnknownError');
          return get.call(this, key);
        };
      },
    });
    assert.ok(await page.locator('#dFail').isVisible());
    await page.evaluate(() => {
      sessionStorage.works = 1;
    });
    await page.click('#failRetry');
    await page.waitForSelector('.ticket', { state: 'attached' });
    await closeDialogs(page);
    assert.equal(await page.locator('.ticket').count(), 3);
  });

  test('a save that fails for lack of space is reported', async () => {
    const page = await app.phone({
      init: () => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (value, key) {
          const request = put.call(this, value, key);
          if (key === 'state') request.addEventListener('success', () => this.transaction.abort());
          return request;
        };
      },
    });
    await addPerson(page, 'Luis');
    await page.waitForFunction(() =>
      document.querySelector('#toast').textContent.includes('¡No se ha podido guardar!'),
    );
  });

  test('a décimo can be shared evenly among more than a hundred people', async () => {
    const names = Array.from({ length: 150 }, (_, i) => [`p${i}`, { name: `Persona ${i}`, createdAt: i }]);
    const page = await app.phone({ state: { ...sample(), people: Object.fromEntries(names), tickets: {} } });
    await page.click('#fab');
    await page.click('[data-choice=navidad]');
    await page.click('[data-kind=shared]');
    await page.click('#kBody [data-group="*"]');
    await page.click('#kNext');
    assert.match(await page.innerText('#ePartsHint'), /151 personas.*✔/);
    await page.click('#eSave');
    await page.waitForSelector('.ticket');
  });

  test('a copy taken with «Copiar copia» can be pasted back', async () => {
    const page = await app.phone();
    await go(page, 'more');
    await page.click('#bkPaste');
    await page.fill('#pasteIn', '{"app":"otra"}');
    await page.click('#pasteYes');
    assert.match(await page.innerText('#pasteErr'), /no es una copia/);
    await page.fill('#pasteIn', JSON.stringify({ app: 'loteria-navidad', version: 2, ...sample() }));
    await page.click('#pasteYes');
    await page.click('#askYes');
    await go(page, 'tickets');
    assert.equal(await page.locator('.ticket').count(), 3);
  });

  test('«Nada» in the form and the number of winning bets are remembered', async () => {
    const state = sample();
    state.tickets.mine.drawDate = '2025-12-22';
    Object.assign(state.tickets.euro, {
      drawDate: '2025-12-23',
      prize: 100,
      prizeBets: 2,
      bets: [
        { main: [], extra: [] },
        { main: [], extra: [] },
      ],
    });
    const page = await app.phone({ state });
    await page.click('[data-view=mine]');
    await page.click('#vEdit');
    await page.click('#ePrizeChips [data-prize=""]');
    await page.click('#eSave');
    assert.match(await page.innerText('[data-view=mine]'), /sin premio/);
    await page.click('[data-view=euro]');
    await page.click('#vPrizeChange');
    assert.equal(await page.inputValue('#vPrizeBets'), '2');
  });
});
