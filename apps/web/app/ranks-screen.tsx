'use client';
import type { ClientRealmView as RealmView } from '../lib/client-view';
import { PageHeader } from './app-shell';
import { GemClaim } from './gem-claim';
import { RankTracks } from './rank-track-view';
import { screenHref } from './screens';

/** Ranks: level progress, the free gem claim and the rank tracks. State stays in Dashboard. */
export function RanksScreen({
  view,
  adminVisible,
  gemClaimDisabled,
  onGemClaimPending,
  rankTracksDisabled,
  onRankLockChange,
}: {
  view: RealmView;
  adminVisible: boolean;
  gemClaimDisabled: boolean;
  onGemClaimPending: (pending: boolean) => void;
  rankTracksDisabled: boolean;
  onRankLockChange: (locked: boolean) => void;
}) {
  return (
    <>
      <PageHeader
        title="Collector ranks"
        lede="Level up by discovering new characters, claim free gems and unlock lasting perks."
      />
      <div className="ranks-overview">
        <section className="progression-panel panel" aria-label="Your progression">
          <div className="progression-heading">
            <span className="level-badge" aria-hidden="true">
              {view.progression.level}
            </span>
            <div>
              <h2>Level {view.progression.level}</h2>
              <p>{view.progression.totalXp.toLocaleString()} XP total</p>
            </div>
          </div>
          <progress
            aria-label="Level progress"
            value={view.progression.nextLevelAt === null ? 1 : view.progression.xpIntoLevel}
            max={
              view.progression.nextLevelAt === null
                ? 1
                : view.progression.nextLevelAt - view.progression.levelStartsAt
            }
            aria-valuetext={
              view.progression.nextLevelAt === null
                ? `Level ${view.progression.level}, highest configured level, ${view.progression.totalXp} XP`
                : `${view.progression.totalXp} XP, ${view.progression.xpToNextLevel} XP to level ${view.progression.level + 1}`
            }
          />
          <p className="progression-target">
            {view.progression.nextLevelAt === null
              ? `Highest configured level reached.${view.config.progression.xpPerNewCharacter > 0 ? ' New discoveries still earn XP.' : ''}`
              : `${view.progression.xpToNextLevel} XP to level ${view.progression.level + 1} (${view.progression.nextLevelAt} total).`}
          </p>
          <p className="progression-rules">
            {view.config.progression.xpPerNewCharacter === 0
              ? 'XP awards are turned off in this realm.'
              : `+${view.config.progression.xpPerNewCharacter} XP the first time you collect each character in this realm.`}{' '}
            Recycling and repeat claims give no XP.
          </p>
        </section>
        <GemClaim
          realmId={view.id}
          reward={view.gemReward}
          revision={view.configRevision}
          disabled={gemClaimDisabled}
          onPendingChange={onGemClaimPending}
          adminHref={
            adminVisible && view.role === 'admin' ? screenHref('admin', view.id) : undefined
          }
        />
      </div>
      <RankTracks
        view={view.rankTracks}
        realmId={view.id}
        revision={view.configRevision}
        openingCooldown={view.config.cooldownSeconds > 0}
        disabled={rankTracksDisabled}
        onLockChange={onRankLockChange}
      />
    </>
  );
}
