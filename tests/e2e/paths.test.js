// The everyday paths, from one end to the other, with no error in the page along the way.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launch, sample, people, savedState, go, closeDialogs } from './helpers.js';

let app;
before(async () => {
  app = await launch();
});
after(() => app.close());

const saved = async (page) => {
  await page.waitForTimeout(400);
  return savedState(page);
};
const ticketNamed = (state, name) => Object.values(state.tickets).find((t) => t.name === name);
/** Presses the first of these buttons to be found, by its text. */
const press = (page, scope, text) => page.locator(`${scope} button`, { hasText: text }).first().click();

describe('paths', { concurrency: 4 }, () => {
  test('a shared décimo from the assistant, adding people and a group on the way', async () => {
    const page = await app.phone();
    await go(page, 'tickets');
    await page.click('#fab');
    await page.click('[data-choice=navidad]');
    await page.click('[data-kind=shared]');
    await page.click('#kAdd');
    await page.fill('#bpNames', 'Eva\nLuis\nMar');
    await page.check('#bpGroupOn');
    await page.fill('#bpGroup', 'Familia');
    await page.click('#bpYes');
    await page.click('#kNext');
    await page.fill('#eName', 'De todos');
    await page.fill('#eNum', '04711');
    await page.fill('#eQty', '2');
    await page.setInputFiles(
      '#dEdit input[type=file]',
      fileURLToPath(new URL('../../icons/icon-192.png', import.meta.url)),
    );
    await page.waitForSelector('#dEdit [data-open]');
    await page.click('#dEdit [data-open]');
    await page.waitForSelector('#lb[open]');
    await page.click('#lb');
    await page.click('#eSave');
    await page.waitForFunction(() => !document.querySelector('#dEdit').open);

    const state = await saved(page);
    const ticket = ticketNamed(state, 'De todos');
    assert.equal(ticket.number, '04711');
    assert.equal(ticket.quantity, 2);
    assert.deepEqual(
      ticket.shares.map((s) => s.parts),
      [0.5, 0.5, 0.5, 0.5],
      'two décimos keep the same proportion',
    );
    assert.equal(Object.values(state.groups)[0].members.length, 3);
    assert.equal(Object.values(state.photos).length, 1);
    assert.deepEqual(page.problems, []);
  });

  test('bets are added, saved, and copied to the following draw', async () => {
    const page = await app.phone();
    await page.click('#fab');
    await page.click('[data-choice=euromillones]');
    await page.click('[data-kind=mine]');
    await page.fill('#eName', 'La de siempre');
    const boxes = page.locator('#eBets input');
    const values = ['1', '2', '3', '4', '5', '6', '7'];
    for (const [i, value] of values.entries()) await boxes.nth(i).fill(value);
    await page.click('#eSave');
    await page.waitForFunction(() => !document.querySelector('#dEdit').open);
    const first = ticketNamed(await saved(page), 'La de siempre');
    assert.equal(first.bets.length, 1);

    await page.locator('#tlist [data-view]').first().click();
    await page.click('#vCopy');
    await page.click('#eSave');
    await page.waitForFunction(() => !document.querySelector('#dEdit').open);
    const both = Object.values((await saved(page)).tickets).sort((a, b) => a.drawDate.localeCompare(b.drawDate));
    assert.equal(both.length, 2);
    assert.deepEqual(both[1].bets, both[0].bets);
    assert.ok(both[1].drawDate > both[0].drawDate);
    assert.deepEqual(page.problems, []);
  });

  test('settling, by button and by swiping, and undoing it', async () => {
    const state = sample();
    delete state.tickets.hers;
    const page = await app.phone({ state });
    const paid = async () => (await saved(page)).tickets.mine.shares.find((s) => s.personId === 'ana').paid;
    await go(page, 'money');
    await page.click('[data-settle=ana]');
    if (await page.locator('#dAsk[open]').count()) await page.click('#askYes');
    assert.equal(await paid(), true);
    await press(page, 'body', 'Deshacer');
    assert.equal(await paid(), false);

    const box = await page.locator('#mlist .swipe').boundingBox();
    await page.mouse.move(box.x + box.width - 20, box.y + 12);
    await page.mouse.down();
    await page.mouse.move(box.x + 60, box.y + 14, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    assert.equal(await paid(), true);
    assert.deepEqual(page.problems, []);
  });

  test('deleting a person takes them out of groups, and undoing puts them back', async () => {
    const page = await app.phone({
      state: { ...sample(), groups: { g: { name: 'Familia', members: ['ana'] } }, tickets: {}, photos: {} },
    });
    await go(page, 'people');
    await page.click('[data-edit-group=g]');
    await page.fill('#gName', 'La familia');
    await page.click('#gYes');
    await page.click('[data-delete-person=ana]');
    if (await page.locator('#dAsk[open]').count()) await page.click('#askYes');
    let state = await saved(page);
    assert.deepEqual([state.people, state.groups.g.members], [{}, []]);
    await press(page, 'body', 'Deshacer');
    state = await saved(page);
    assert.deepEqual([state.groups.g.name, state.groups.g.members], ['La familia', ['ana']]);
    assert.deepEqual(await people(page), ['Ana']);
    assert.deepEqual(page.problems, []);
  });

  test('after the draw, the prize is noted from the ticket; before it, the draw goes to the calendar', async () => {
    const state = sample();
    state.tickets.mine.drawDate = '2024-12-22';
    const page = await app.phone({ state });
    await page.locator('[data-view=mine]').click();
    await page.locator('#vBody [data-pick]').first().click();
    await page.click('#vPrizeSave');
    const { prize, prizeChecked } = (await saved(page)).tickets.mine;
    assert.ok(prize > 0 && prizeChecked);
    await closeDialogs(page);

    await page.locator('[data-view=hers]').click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#vCal')]);
    assert.match(download.suggestedFilename(), /\.ics$/);
    assert.deepEqual(page.problems, []);
  });

  test('the old address hands everything to the new one and is locked', async () => {
    const old = await app.phone({ state: sample(), origin: 'https://xmas-lottery-tracker.vercel.app' });
    await old.click('#moveBannerBtn');
    const [fresh] = await Promise.all([old.context().waitForEvent('page'), old.click('#moveYes')]);
    fresh.setDefaultTimeout(8000);
    await fresh.waitForSelector('#dAsk[open]');
    await fresh.click('#askYes');
    await fresh.waitForSelector('#dHome[open]');
    assert.deepEqual(await people(fresh), ['Ana']);
    assert.equal(Object.keys((await savedState(fresh)).tickets).length, 3);
    await old.waitForFunction(() => document.querySelector('#moveDone').textContent.includes('3 boletos'));
    assert.match(await old.textContent('#moveTitle'), /ya no se usa/);
    assert.deepEqual(old.problems, []);
  });
});
