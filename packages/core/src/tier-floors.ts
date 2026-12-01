import { tiers, type RealmConfig, type Tier } from '../../config/src/index';

/** Sources whose popularity is a favourites count on a shared, public scale. */
export const fameFloorSources: readonly string[] = ['mal', 'anilist'];
const floorTiers = ['rare', 'epic', 'legendary'] as const;

export const tierRank = (tier: Tier) => tiers.indexOf(tier);
export const higherTier = (a: Tier, b: Tier): Tier => (tierRank(a) >= tierRank(b) ? a : b);

/** Tiers a pack can draw in this realm (positive odds). */
export function drawableTiers(config: RealmConfig): Tier[] {
  return tiers.filter((tier) => config.tierWeights[tier] > 0);
}

/**
 * The minimum tier a character's fame earns it, or null. Only provider
 * characters (MyAnimeList/AniList favourites) qualify, and a floor never
 * lifts a character into a tier no pack can draw.
 */
export function fameFloorTier(
  popularity: number | null,
  sourceKey: string,
  config: RealmConfig,
): Tier | null {
  if (popularity === null || !fameFloorSources.includes(sourceKey.split(':')[0])) return null;
  let floor: Tier | null = null;
  for (const tier of floorTiers) {
    const threshold = config.fameFloors[tier];
    if (threshold !== null && popularity >= threshold) floor = tier;
  }
  return floor ? drawableAtMost(floor, config) : null;
}

/** The tier itself, or the highest tier below it that packs can draw. */
export function drawableAtMost(tier: Tier, config: RealmConfig): Tier {
  const drawable = drawableTiers(config);
  let result = tier;
  while (result !== 'common' && !drawable.includes(result)) result = tiers[tierRank(result) - 1];
  return result;
}

/**
 * The tier a character should have: an admin override wins; otherwise its
 * computed tier (from the roster standing at import) raised to the tier its
 * rank within its medium earned it (`mediumTier`, when an admin applied
 * ranking by medium to an older realm) and to its fame floor. Raises never go
 * into a tier no pack can draw.
 */
export function adjustedTier(
  computed: Tier,
  override: Tier | null,
  popularity: number | null,
  sourceKey: string,
  config: RealmConfig,
  mediumTier: Tier | null = null,
): Tier {
  if (override) return override;
  const raised = mediumTier ? higherTier(computed, drawableAtMost(mediumTier, config)) : computed;
  const floor = fameFloorTier(popularity, sourceKey, config);
  return floor ? higherTier(raised, floor) : raised;
}
