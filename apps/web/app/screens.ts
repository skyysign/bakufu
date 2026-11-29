export const gameScreens = [
  'packs',
  'collection',
  'market',
  'trades',
  'ranks',
  'wishlist',
  'profile',
  'admin',
  'account',
] as const;
export type GameScreen = (typeof gameScreens)[number];
export function screenHref(screen: GameScreen, realmId?: string) {
  return `/${screen}${realmId ? `?realm=${encodeURIComponent(realmId)}` : ''}`;
}
