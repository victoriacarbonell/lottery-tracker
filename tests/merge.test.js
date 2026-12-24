// Merging two versions of the data: the latest change wins, deletions included.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateState } from '../js/core/migrate.js';
import { snapshot, stampChanges, mergeStates, addBackup } from '../js/core/merge.js';

const NOW = 1_800_000_000_000;
const start = () =>
  migrateState({
    people: { ana: { name: 'Ana', createdAt: 1 }, luis: { name: 'Luis', createdAt: 2 } },
    tickets: { t1: { name: 'uno', shares: [] } },
    photos: { f1: { ticketId: 't1', dataUrl: 'data:image/png;base64,AAAA' } },
    groups: { g1: { name: 'Familia', members: ['ana', 'luis'] } },
  });
/** The state after a change made at some time, as commit() in the app does it. */
function change(state, time, mutate) {
  const next = { ...snapshot(state), deleted: structuredClone(state.deleted) };
  const before = snapshot(next);
  mutate(next);
  stampChanges(before, next, time);
  return next;
}
const rename = (id, name) => (s) => {
  s.people[id] = { ...s.people[id], name };
};

test('only what changed is dated, and always later than what it replaces', () => {
  const a = change(start(), NOW, rename('ana', 'Ana María'));
  assert.equal(a.people.ana.updatedAt, NOW);
  assert.equal(a.people.luis.updatedAt, undefined);
  const slowClock = change(a, NOW - 5000, rename('ana', 'Anita'));
  assert.equal(slowClock.people.ana.updatedAt, NOW + 1);
});

test('changes made on two phones are all kept, in any order', () => {
  const a = change(start(), NOW, (s) => {
    s.people.eva = { name: 'Eva', createdAt: 3 };
  });
  const b = change(start(), NOW + 10, rename('luis', 'Luis G.'));
  for (const merged of [mergeStates(a, b, NOW), mergeStates(b, a, NOW)]) {
    assert.deepEqual(
      Object.values(merged.people)
        .map((p) => p.name)
        .sort(),
      ['Ana', 'Eva', 'Luis G.'],
    );
  }
});

test('of two changes to the same thing, the latest stays', () => {
  const a = change(start(), NOW, rename('ana', 'antes'));
  const b = change(start(), NOW + 1, rename('ana', 'después'));
  assert.equal(mergeStates(a, b, NOW).people.ana.name, 'después');
  assert.equal(mergeStates(b, a, NOW).people.ana.name, 'después');
});

test('what one phone deletes does not come back from the other, unless it was changed later', () => {
  const deleted = change(start(), NOW, (s) => {
    delete s.tickets.t1;
    delete s.people.luis;
  });
  const merged = mergeStates(start(), deleted, NOW);
  assert.deepEqual(merged.tickets, {});
  assert.deepEqual(merged.photos, {}, 'nor the photos of that ticket');
  assert.deepEqual(merged.groups.g1.members, ['ana']);
  assert.equal(mergeStates(merged, start(), NOW).tickets.t1, undefined, 'the mark is kept');
  const edited = change(start(), NOW + 5, (s) => {
    s.tickets.t1 = { ...s.tickets.t1, name: 'dos' };
  });
  assert.equal(mergeStates(deleted, edited, NOW).tickets.t1.name, 'dos');
});

test('undoing a deletion wins over the deletion', () => {
  const original = start();
  const gone = change(original, NOW, (s) => {
    delete s.people.ana;
  });
  const back = change(gone, NOW, (s) => {
    s.people.ana = original.people.ana;
  });
  assert.equal(back.deleted.people.ana, undefined);
  assert.ok(mergeStates(gone, back, NOW).people.ana);
});

test('deletion marks survive saving and are dropped after a year', () => {
  const gone = migrateState(
    JSON.parse(
      JSON.stringify(
        change(start(), NOW, (s) => {
          delete s.people.ana;
        }),
      ),
    ),
  );
  assert.equal(gone.deleted.people.ana, NOW);
  assert.equal(mergeStates(gone, start(), NOW).people.ana, undefined);
  const later = NOW + 366 * 86_400_000;
  assert.deepEqual(mergeStates(gone, migrateState(null), later).deleted.people, {});
});

test('a backup brings back what was deleted, but not old versions of what is still there', () => {
  const backup = start();
  let state = change(start(), NOW, (s) => {
    delete s.tickets.t1;
  });
  state = change(state, NOW, rename('ana', 'Ana María'));
  const restored = change(state, NOW + 1, (s) => addBackup(s, backup));
  assert.equal(restored.tickets.t1.name, 'uno');
  assert.equal(restored.people.ana.name, 'Ana María');
  assert.ok(mergeStates(state, restored, NOW).tickets.t1, 'also for the other phones');
});
