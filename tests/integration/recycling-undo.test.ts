import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { defaultConfig } from '../../packages/config/src/index';
import {
  adminCollectionCommand,
  adminMemberCollection,
  bootstrap,
  createRealm,
  exportPlayer,
  getRealmView,
  openPack,
  parsePlayerArchive,
  provisionPlayer,
  recycleCard,
  recycleCards,
  recyclingUndoMinutes,
  transaction,
  undoRecycling,
  type Database,
} from '../../packages/db/src/index';
import { validateAdminCollectionBackup } from '../../packages/db/src/admin-collections';
import { makeBackup, restoreBackup } from '../../packages/db/src/backup';
import { startPostgres } from '../support/postgres';

let server: Awaited<ReturnType<typeof startPostgres>>, db: Database, admin: string;
const password = randomBytes(24).toString('hex');
let accounts = 0;
beforeAll(async () => {
  server = await startPostgres();
  db = (await server.database('recycling_undo_test')).db;
  admin = await bootstrap(db, 'undo-admin@example.test', password);
});
afterAll(async () => {
  await db?.end();
  await server?.stop();
});

/** A realm with one original demo character (every opening awards it), or all of them. */
async function setup(single = true) {
  const realm = await createRealm(db, admin, 'Recycling undo fixture', defaultConfig);
  if (single)
    await db.query('DELETE FROM characters WHERE realm_id=$1 AND source_key != $2', [
      realm,
      'lantern-demo:ro',
    ]);
  const player = await provisionPlayer(db, realm, `undoer-${++accounts}@example.test`, password);
  const pack = (await getRealmView(db, admin, realm)).packs.find(
    (p) => p.name === 'All Characters',
  )!.id;
  return { realm, player, pack };
}
async function open(realm: string, pack: string, actor: string) {
  const opening = await openPack(db, actor, realm, pack, randomUUID());
  if (!opening.ok) throw new Error(`Fixture opening failed: ${opening.code}`);
  return opening;
}
const balance = async (realm: string, account: string) =>
  (await getRealmView(db, account, realm)).balance;
const audit = () => transaction(db, (tx) => validateAdminCollectionBackup(tx));

describe('undoing a recycling', () => {
  it('brings the card back, takes the gems back once and survives a backup restore', async () => {
    const r = await setup();
    const card = (await open(r.realm, r.pack, r.player)).cardIds[0];
    const before = await balance(r.realm, r.player);
    const recycleKey = randomUUID();
    const recycled = await recycleCard(db, r.player, r.realm, card, recycleKey);
    expect(await balance(r.realm, r.player)).toBe(before + recycled.credited);

    const undoKey = randomUUID();
    const undone = await undoRecycling(db, r.player, r.realm, {
      cardId: card,
      requestKey: undoKey,
    });
    expect(undone).toMatchObject({
      ok: true,
      kind: 'restore_card',
      cardId: card,
      amount: -recycled.credited,
      balance: before,
      recycling: { cardId: card, requestKey: recycleKey },
    });
    const view = await getRealmView(db, r.player, r.realm);
    expect(view.cards.map((c) => c.cardId)).toEqual([card]);
    expect(view.balance).toBe(before);
    // A retry answers with the same receipt and changes nothing.
    expect(
      await undoRecycling(db, r.player, r.realm, { cardId: card, requestKey: undoKey }),
    ).toEqual(undone);
    expect(await balance(r.realm, r.player)).toBe(before);
    // There is nothing left to undo, and the old recycling request cannot recycle again.
    await expect(
      undoRecycling(db, r.player, r.realm, { cardId: card, requestKey: randomUUID() }),
    ).rejects.toMatchObject({ code: 'CARD_UNAVAILABLE' });
    expect(await recycleCard(db, r.player, r.realm, card, recycleKey)).toEqual(recycled);
    expect((await getRealmView(db, r.player, r.realm)).cards).toHaveLength(1);
    expect(await balance(r.realm, r.player)).toBe(before);
    // The undo shows in the realm's collection history like a restore.
    const history = await adminMemberCollection(
      db,
      admin,
      r.realm,
      (await getRealmView(db, r.player, r.realm)).tradeCode,
    );
    expect(history.actions).toMatchObject([
      { kind: 'restore_card', note: 'Undone by the player after recycling by accident.' },
    ]);
    await audit();
    expect(parsePlayerArchive(await exportPlayer(db, r.player, r.realm)).cards).toHaveLength(1);
    // The card can be recycled again normally.
    expect((await recycleCard(db, r.player, r.realm, card, randomUUID())).cardId).toBe(card);

    const passphrase = randomBytes(24).toString('hex');
    const backup = await makeBackup(db, passphrase);
    const restored = (await server.database('recycling_undo_restore')).db;
    try {
      await restoreBackup(restored, backup, passphrase);
      const rows = await restored.query(
        "SELECT count(*)::int AS n FROM admin_collection_actions WHERE actor_id=$1 AND kind='restore_card'",
        [r.player],
      );
      expect(rows.rows[0].n).toBe(1);
    } finally {
      await restored.end();
    }
  });

  it('refuses once someone pulled the character, after the time limit or without the gems', async () => {
    // Someone else pulled the character in the meantime.
    const taken = await setup();
    const takenCard = (await open(taken.realm, taken.pack, taken.player)).cardIds[0];
    await recycleCard(db, taken.player, taken.realm, takenCard, randomUUID());
    await open(taken.realm, taken.pack, admin);
    await expect(
      undoRecycling(db, taken.player, taken.realm, { cardId: takenCard, requestKey: randomUUID() }),
    ).rejects.toMatchObject({ code: 'CHARACTER_CLAIMED' });

    // Too late: the time limit has passed.
    const late = await setup();
    const lateCard = (await open(late.realm, late.pack, late.player)).cardIds[0];
    await recycleCard(db, late.player, late.realm, lateCard, randomUUID());
    await db.query(
      `UPDATE recyclings SET created_at=created_at-make_interval(mins => $3) WHERE realm_id=$1 AND card_id=$2`,
      [late.realm, lateCard, recyclingUndoMinutes + 1],
    );
    await db.query(
      `UPDATE cards SET recycled_at=recycled_at-make_interval(mins => $3) WHERE realm_id=$1 AND id=$2`,
      [late.realm, lateCard, recyclingUndoMinutes + 1],
    );
    await expect(
      undoRecycling(db, late.player, late.realm, { cardId: lateCard, requestKey: randomUUID() }),
    ).rejects.toMatchObject({ code: 'UNDO_EXPIRED' });

    // The gems recycling paid are no longer there.
    const spent = await setup();
    const spentCard = (await open(spent.realm, spent.pack, spent.player)).cardIds[0];
    const recycled = await recycleCard(db, spent.player, spent.realm, spentCard, randomUUID());
    const now = await balance(spent.realm, spent.player);
    await adminCollectionCommand(db, admin, spent.realm, {
      kind: 'adjust_gems',
      requestKey: randomUUID(),
      memberCode: (await getRealmView(db, spent.player, spent.realm)).tradeCode,
      amount: -(now - (recycled.credited - 1)),
      note: 'Spent elsewhere',
    });
    await expect(
      undoRecycling(db, spent.player, spent.realm, { cardId: spentCard, requestKey: randomUUID() }),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_GEMS' });
    expect(await balance(spent.realm, spent.player)).toBe(recycled.credited - 1);

    // Only your own recycling, and only as a member.
    const other = await provisionPlayer(
      db,
      spent.realm,
      `undoer-${++accounts}@example.test`,
      password,
    );
    await expect(
      undoRecycling(db, other, spent.realm, { cardId: spentCard, requestKey: randomUUID() }),
    ).rejects.toMatchObject({ code: 'CARD_UNAVAILABLE' });
    const outsider = await provisionPlayer(
      db,
      late.realm,
      `undoer-${++accounts}@example.test`,
      password,
    );
    await expect(
      undoRecycling(db, outsider, spent.realm, { cardId: spentCard, requestKey: randomUUID() }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await audit();
  });

  it('never recycles again when a bulk request is retried after its cards came back', async () => {
    const r = await setup(false);
    // A 10-pack gives enough cards a bulk recycling accepts (not epic or legendary).
    const opened = await openPack(
      db,
      r.player,
      r.realm,
      r.pack,
      randomUUID(),
      (await getRealmView(db, r.player, r.realm)).configRevision,
      10,
    );
    if (!opened.ok) throw new Error('Fixture opening failed.');
    const plain = (await getRealmView(db, r.player, r.realm)).cards
      .filter((card) => ['common', 'uncommon', 'rare'].includes(card.tier))
      .slice(0, 2)
      .map((card) => card.cardId);
    expect(plain).toHaveLength(2);
    const revision = (await getRealmView(db, r.player, r.realm)).configRevision;
    const before = await balance(r.realm, r.player);
    const batchKey = randomUUID();
    await recycleCards(db, r.player, r.realm, {
      cardIds: plain,
      requestKey: batchKey,
      expectedRevision: revision,
    });
    for (const cardId of plain)
      await undoRecycling(db, r.player, r.realm, { cardId, requestKey: randomUUID() });
    expect(await balance(r.realm, r.player)).toBe(before);
    await expect(
      recycleCards(db, r.player, r.realm, {
        cardIds: plain,
        requestKey: batchKey,
        expectedRevision: revision,
      }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    const cards = (await getRealmView(db, r.player, r.realm)).cards.map((c) => c.cardId);
    expect(plain.every((cardId) => cards.includes(cardId))).toBe(true);
    expect(await balance(r.realm, r.player)).toBe(before);
    await audit();
  });
});
