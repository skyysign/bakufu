import { characterStandings, tierAmongStandings } from '../../packages/importers/src/json';
import { providerCharacterId } from '../../packages/importers/src/providers';
import type { Database } from '../../packages/db/src/index';

/**
 * An original fictional provider-shaped roster with mediums: many anime series
 * with lots of favourites, a few manhwa series with about a tenth of them and
 * light novel series with a fiftieth, as on MyAnimeList. Main cast first.
 */
export function mediumRoster(base: number, revision: string) {
  const characters: {
    id: string;
    sourceKey: string;
    name: string;
    series: string;
    categories: string[];
    popularity: number;
    role: 'main' | 'supporting';
  }[] = [];
  let n = 0;
  const add = (medium: string, series: number, cast: number, top: number) => {
    for (let s = 0; s < series; s++)
      for (let i = 0; i < cast; i++) {
        const id = base + n++;
        characters.push({
          id: providerCharacterId('mal', id),
          sourceKey: `mal:${id}`,
          name: `Original ${medium} Wayfarer ${s}-${i}`,
          series: `Original ${medium} Tale ${s}`,
          categories: ['Action', medium],
          popularity: Math.max(1, Math.round(top / Math.pow(1 + s, 0.9) / Math.pow(1 + i, 1.3))),
          role: i < 2 ? 'main' : 'supporting',
        });
      }
  };
  add('Anime', 60, 12, 150_000);
  add('Manhwa', 10, 12, 15_000);
  add('Light Novel', 4, 10, 3_000);
  return {
    schemaVersion: 1,
    source: 'mal',
    revision,
    license: 'Original fictional provider-shaped fixture, MIT',
    characters,
  };
}

/**
 * Puts a realm created by this release back to how a realm created before
 * ranking by medium looks: tiers and standings from the source-standing-v3
 * rules (overall popularity and series, no medium). Use a realm created with
 * fame floors off, so its computed tiers are its tiers.
 */
export async function makeOlderRealm(db: Database, realmId: string) {
  const rows = (
    await db.query(
      `SELECT id,series,popularity::float8 AS popularity,provenance->>'role' AS role
      FROM characters WHERE realm_id=$1`,
      [realmId],
    )
  ).rows as { id: string; series: string; popularity: number | null; role: string | null }[];
  const standings = characterStandings(
    rows.map((row) => ({
      id: row.id,
      series: row.series,
      popularity: row.popularity,
      role: row.role ?? undefined,
    })),
  );
  const sorted = [...standings.values()].map((standing) => standing.score).sort((a, b) => b - a);
  const older = rows.map((row) => {
    const standing = standings.get(row.id);
    return {
      id: row.id,
      tier: standing ? tierAmongStandings(standing, sorted) : 'common',
      standing: standing ? Number(standing.score.toFixed(6)) : null,
    };
  });
  await db.query(
    `UPDATE characters c SET tier=x.tier,
    provenance=c.provenance||jsonb_strip_nulls(jsonb_build_object('calculationVersion','source-standing-v3','standing',x.standing))
    FROM jsonb_to_recordset($2::jsonb) AS x(id uuid,tier text,standing numeric)
    WHERE c.realm_id=$1 AND c.id=x.id`,
    [realmId, JSON.stringify(older)],
  );
  return new Map(older.map((row) => [row.id, row.tier]));
}
