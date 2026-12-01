import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  defaultConfig,
  defaultFameFloors,
  disabledFameFloors,
  tiers,
  type RealmConfig,
  type Tier,
} from '../../packages/config/src/index';
import {
  addRealmCharacters,
  applyMediumRanking,
  applyTierFloors,
  bootstrap,
  createRealm,
  getRealmView,
  openPack,
  previewMediumRanking,
  previewRealmCatalog,
  previewTierFloors,
  provisionPlayer,
  realmTierAdjustments,
  setTierOverride,
  transaction,
  type Database,
} from '../../packages/db/src/index';
import { validateTierAdjustments } from '../../packages/db/src/tier-adjustments';
import { validateEconomyRebalances } from '../../packages/db/src/economy-preset';
import { makeBackup, restoreBackup } from '../../packages/db/src/backup';
import { providerCharacterId } from '../../packages/importers/src/providers';
import { makeOlderRealm, mediumRoster } from '../support/older-realm';
import { startPostgres } from '../support/postgres';

const floorsOff: RealmConfig = { ...defaultConfig, fameFloors: disabledFameFloors };
let server: Awaited<ReturnType<typeof startPostgres>>, db: Database, admin: string;
const password = randomBytes(24).toString('hex');
let realms = 0;
beforeAll(async () => {
  server = await startPostgres();
  db = (await server.database('medium_ranking_test')).db;
  admin = await bootstrap(db, 'medium-admin@example.test', password);
});
afterAll(async () => {
  await db?.end();
  await server?.stop();
});

const rank = (tier: Tier) => tiers.indexOf(tier);
const audit = () =>
  transaction(db, async (tx) => {
    await validateEconomyRebalances(tx);
    await validateTierAdjustments(tx);
  });
/** A realm as created before ranking by medium (source-standing-v3, floors off). */
async function olderRealm(name: string) {
  const roster = mediumRoster(950000000 + ++realms * 10_000, `original-medium-${realms}`);
  const catalog = { data: roster, rightsConfirmed: true };
  const preview = await previewRealmCatalog(db, admin, floorsOff, catalog);
  const realm = await createRealm(db, admin, name, floorsOff, catalog, preview.fingerprint);
  const computed = await makeOlderRealm(db, realm);
  return { realm, roster, computed };
}
async function characters(realm: string) {
  return (
    await db.query(
      `SELECT id,name,series,tier,categories,popularity::int AS popularity,
      provenance->>'tierBeforeAdjustment' AS base,provenance->>'tierOverride' AS override,
      provenance->>'mediumTier' AS medium,provenance->'mediumStanding' AS standing
      FROM characters WHERE realm_id=$1 ORDER BY popularity DESC,id`,
      [realm],
    )
  ).rows as {
    id: string;
    name: string;
    series: string;
    tier: Tier;
    categories: string[];
    popularity: number;
    base: Tier | null;
    override: Tier | null;
    medium: Tier | null;
    standing: number | null;
  }[];
}
async function apply(realm: string, enabled: boolean) {
  const preview = await previewMediumRanking(db, admin, realm, { enabled });
  const requestKey = randomUUID();
  const result = await applyMediumRanking(db, admin, realm, {
    enabled,
    previewHash: preview.previewHash,
    requestKey,
  });
  return { preview, result, requestKey };
}

describe('ranking by medium on an older realm', () => {
  it('reviews, raises smaller mediums only, replays, and turns off again', async () => {
    const { realm, computed } = await olderRealm('Older realm');
    const player = await provisionPlayer(db, realm, `medium-${realms}@example.test`, password);
    const pack = (await getRealmView(db, admin, realm)).packs.find(
      (p) => p.name === 'All Characters',
    )!.id;
    expect((await openPack(db, player, realm, pack, randomUUID(), undefined, 10)).ok).toBe(true);
    const original = await characters(realm);
    expect(original.every((c) => c.tier === computed.get(c.id))).toBe(true);

    const view = await realmTierAdjustments(db, admin, realm);
    expect(view.medium).toEqual({
      state: 'off',
      raised: 0,
      rankedCharacters: original.length,
      untagged: 0,
      popularityOnly: false,
    });

    const { preview, result, requestKey } = await apply(realm, true);
    expect(preview).toMatchObject({ enabled: true, lowered: 0, untagged: 0 });
    expect(preview.raised).toBe(preview.changedCharacters);
    expect(preview.rankingUpdates).toBe(original.length);
    // Only the mediums with fewer fans move: manhwa and light novels, into epic among others.
    const moved = preview.changes;
    expect(moved.length).toBeGreaterThan(0);
    expect(moved.every((c) => rank(c.after) > rank(c.before))).toBe(true);
    expect(moved.every((c) => !c.series.startsWith('Original Anime'))).toBe(true);
    expect(moved.some((c) => c.series.startsWith('Original Manhwa') && c.after === 'epic')).toBe(
      true,
    );
    expect(moved.some((c) => c.series.startsWith('Original Light Novel'))).toBe(true);
    expect(result).toMatchObject({
      ok: true,
      kind: 'medium',
      enabled: true,
      revision: 1,
      changedCharacters: preview.changedCharacters,
    });

    const raised = await characters(realm);
    for (const [index, character] of raised.entries()) {
      expect(rank(character.tier)).toBeGreaterThanOrEqual(rank(original[index].tier));
      expect(character.medium).not.toBeNull();
      expect(typeof character.standing).toBe('number');
      expect(character.base).toBe(
        character.tier === original[index].tier ? null : original[index].tier,
      );
    }
    expect((await realmTierAdjustments(db, admin, realm)).medium).toMatchObject({
      state: 'on',
      raised: preview.changedCharacters,
    });
    // Pull receipts keep the tier a card was pulled at.
    const receipt = (
      await db.query("SELECT result->'characters' AS characters FROM openings WHERE realm_id=$1", [
        realm,
      ])
    ).rows[0].characters as { id: string; tier: Tier }[];
    for (const card of receipt)
      expect(card.tier).toBe(original.find((c) => c.id === card.id)!.tier);

    // A lost response is retried with the same key; applying again changes nothing.
    await expect(
      applyMediumRanking(db, admin, realm, {
        enabled: true,
        previewHash: preview.previewHash,
        requestKey,
      }),
    ).resolves.toEqual(result);
    await expect(
      applyMediumRanking(db, admin, realm, {
        enabled: true,
        previewHash: 'c'.repeat(64),
        requestKey,
      }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    const again = await previewMediumRanking(db, admin, realm, { enabled: true });
    expect(again).toMatchObject({ changedCharacters: 0, rankingUpdates: 0 });
    await expect(
      applyMediumRanking(db, admin, realm, {
        enabled: true,
        previewHash: again.previewHash,
        requestKey: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: 'NO_CHANGES' });

    // Fame floors and manual tiers build on it and never undo a raise.
    const floors = await previewTierFloors(db, admin, realm, { floors: defaultFameFloors });
    expect(floors.lowered).toBe(0);
    await applyTierFloors(db, admin, realm, {
      floors: defaultFameFloors,
      previewHash: floors.previewHash,
      requestKey: randomUUID(),
    });
    // A manhwa character ranking by medium raised to epic.
    const lifted = (await characters(realm)).find(
      (c) =>
        c.series.startsWith('Original Manhwa') &&
        c.medium === 'epic' &&
        c.tier === 'epic' &&
        c.base !== null &&
        rank(c.base) < rank('epic'),
    )!;
    expect(lifted).toBeDefined();
    await setTierOverride(db, admin, realm, {
      characterId: lifted.id,
      tier: 'common',
      requestKey: randomUUID(),
    });
    expect(
      await setTierOverride(db, admin, realm, {
        characterId: lifted.id,
        tier: null,
        requestKey: randomUUID(),
      }),
    ).toMatchObject({ tier: 'epic', override: null });

    // A stale review is refused.
    const stale = await previewMediumRanking(db, admin, realm, { enabled: false });
    await setTierOverride(db, admin, realm, {
      characterId: lifted.id,
      tier: 'rare',
      requestKey: randomUUID(),
    });
    await expect(
      applyMediumRanking(db, admin, realm, {
        enabled: false,
        previewHash: stale.previewHash,
        requestKey: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: 'PREVIEW_STALE' });
    await setTierOverride(db, admin, realm, {
      characterId: lifted.id,
      tier: null,
      requestKey: randomUUID(),
    });

    // Turning it off returns everyone to the computed tier or their fame floor.
    const floored = new Set(
      (await characters(realm))
        .filter((c) => c.popularity >= (defaultFameFloors.rare ?? Infinity))
        .map((c) => c.id),
    );
    const off = await apply(realm, false);
    expect(off.preview.raised).toBe(0);
    expect(off.preview.lowered).toBe(off.preview.changedCharacters);
    expect(off.result).toMatchObject({ kind: 'medium', enabled: false });
    for (const character of await characters(realm)) {
      expect(character.medium).toBeNull();
      expect(character.standing).toBeNull();
      if (!floored.has(character.id)) expect(character.tier).toBe(computed.get(character.id));
    }
    const history = (await realmTierAdjustments(db, admin, realm)).history;
    expect(history[0]).toMatchObject({ kind: 'medium', enabled: false });
    expect(history.find((entry) => entry.kind === 'medium' && entry.enabled)).toBeDefined();
    await expect(apply(realm, false)).rejects.toMatchObject({ code: 'NO_CHANGES' });
    await audit();
  });

  it('ranks characters added later by their medium while it is on', async () => {
    const { realm, roster } = await olderRealm('Additions');
    await apply(realm, true);
    const id = 950000000 + realms * 10_000 + 9_000;
    const newcomer = {
      id: providerCharacterId('mal', id),
      sourceKey: `mal:${id}`,
      name: 'Original Manhwa Newcomer',
      series: 'Original Manhwa Debut',
      categories: ['Action', 'Manhwa'],
      popularity: 1_500,
      role: 'main' as const,
    };
    const added = await addRealmCharacters(db, admin, realm, {
      characters: [newcomer],
      rightsConfirmed: true,
    });
    const saved = (await characters(realm)).find((c) => c.id === newcomer.id)!;
    expect(saved.medium).not.toBeNull();
    expect(typeof saved.standing).toBe('number');
    expect(added.added[0].tier).toBe(saved.tier);
    // Its rank among the manhwa lifts it above its overall rank alone.
    expect(saved.base).not.toBeNull();
    expect(rank(saved.tier)).toBeGreaterThan(rank(saved.base!));
    expect(roster.characters.length + 1).toBe((await characters(realm)).length);
    await audit();
  });

  it('is built into realms created now and only for realm administrators', async () => {
    const roster = mediumRoster(958000000, 'original-medium-new');
    const catalog = { data: roster, rightsConfirmed: true };
    const preview = await previewRealmCatalog(db, admin, floorsOff, catalog);
    expect(preview.calculationVersion).toBe('source-standing-v4');
    const realm = await createRealm(
      db,
      admin,
      'New realm',
      floorsOff,
      catalog,
      preview.fingerprint,
    );
    expect((await realmTierAdjustments(db, admin, realm)).medium.state).toBe('built-in');
    await expect(previewMediumRanking(db, admin, realm, { enabled: true })).rejects.toMatchObject({
      code: 'MEDIUM_BUILT_IN',
    });
    const older = await olderRealm('Players');
    const player = await provisionPlayer(
      db,
      older.realm,
      `medium-p-${realms}@example.test`,
      password,
    );
    await expect(
      previewMediumRanking(db, player, older.realm, { enabled: true }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      applyMediumRanking(db, player, older.realm, {
        enabled: true,
        previewHash: 'a'.repeat(64),
        requestKey: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('restores to a fresh database and catches a medium rank left behind', async () => {
    const { realm } = await olderRealm('Backup');
    await apply(realm, true);
    await audit();
    const passphrase = randomBytes(24).toString('hex');
    const backup = await makeBackup(db, passphrase);
    const restored = (await server.database('medium_ranking_restore')).db;
    try {
      await restoreBackup(restored, backup, passphrase);
      for (const query of [
        'SELECT jsonb_agg(to_jsonb(t) ORDER BY t.realm_id,t.id) AS data FROM tier_adjustments t',
        'SELECT jsonb_agg(jsonb_build_array(realm_id,id,tier,provenance) ORDER BY realm_id,id) AS data FROM characters',
      ])
        expect((await restored.query(query)).rows).toEqual((await db.query(query)).rows);
    } finally {
      await restored.end();
    }
    await apply(realm, false);
    await audit();
    // A medium rank saved while ranking by medium is off no longer reconciles.
    const rollback = new Error('rollback');
    await expect(
      transaction(db, async (tx) => {
        await tx.query(
          `UPDATE characters SET provenance=provenance||'{"mediumTier":"epic","mediumStanding":1}'::jsonb
          WHERE realm_id=$1 AND id=(SELECT id FROM characters WHERE realm_id=$1 LIMIT 1)`,
          [realm],
        );
        await expect(validateTierAdjustments(tx)).rejects.toThrow(/medium ranking state/);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
    await audit();
  });
});
