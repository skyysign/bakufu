'use client';
import type { ComponentProps } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { OpeningResult } from '@card-engine/core';
import type { ClientRealmView as RealmView } from '../lib/client-view';
import { GameIcon } from './game-art';
import { PackCatalog, PackDetail } from './pack-discovery';
import {
  OpeningPreparation,
  PackReveal,
  usePackRevealPreference,
  type SuccessfulOpening,
} from './pack-reveal';
import type { AssetProgress } from './opening-assets';
import { PullTracker } from './pull-tracker';
import { screenHref } from './screens';

export type PackCount = 1 | 5 | 10;
/** An opening whose outcome is not known yet; a retry reuses its key. */
export type PendingOpening = {
  packId: string;
  key: string;
  revision: number;
  packCount: PackCount;
};
export type OpeningPreparationState = {
  packName: string;
  packCount: PackCount;
  phase: 'request' | 'artwork';
  progress?: AssetProgress;
};
export type RevealState = { receipt: SuccessfulOpening; packId: string; packName: string };

/**
 * Packs: the catalog with Live pulls, or one pack's opening studio (details,
 * preparation, reveal and the latest receipt). State stays in Dashboard.
 */
export function PacksScreen({
  view,
  requestedPack,
  selectedPack,
  selectedPackAppearance,
  preparation,
  dismissPreparation,
  reveal,
  dismissReveal,
  customSounds,
  recycleFromReveal,
  undoRecycleFromReveal,
  pending,
  packCount,
  setPackCount,
  open,
  busy,
  packOpenLocked,
  locked,
  reveals,
  receipt,
  packSearch,
  setPackSearch,
}: {
  view: RealmView;
  requestedPack: string | undefined;
  selectedPack: RealmView['packs'][number] | undefined;
  selectedPackAppearance: ComponentProps<typeof PackReveal>['appearance'];
  preparation: OpeningPreparationState | null;
  dismissPreparation: () => void;
  reveal: RevealState | null;
  dismissReveal: () => void;
  customSounds: ComponentProps<typeof PackReveal>['customSounds'];
  recycleFromReveal: ComponentProps<typeof PackReveal>['onRecycle'];
  undoRecycleFromReveal: ComponentProps<typeof PackReveal>['onUndoRecycle'];
  pending: PendingOpening | null;
  packCount: PackCount;
  setPackCount: (count: PackCount) => void;
  open: (packId: string) => Promise<void>;
  busy: string | null;
  /** Opening is blocked while another game action or reveal is in progress. */
  packOpenLocked: boolean;
  locked: boolean;
  reveals: ReturnType<typeof usePackRevealPreference>;
  receipt: OpeningResult | null;
  packSearch: string;
  setPackSearch: (search: string) => void;
}) {
  const router = useRouter();
  return requestedPack ? (
    selectedPack ? (
      preparation ? (
        <OpeningPreparation
          appearance={selectedPackAppearance}
          packName={preparation.packName}
          packCount={preparation.packCount}
          phase={preparation.phase}
          progress={preparation.progress}
          onDismiss={dismissPreparation}
        />
      ) : reveal ? (
        <PackReveal
          appearance={selectedPackAppearance}
          key={reveal.receipt.openingId}
          receipt={reveal.receipt}
          customSounds={customSounds}
          characterValues={view.characterValues}
          packName={reveal.packName}
          onDismiss={dismissReveal}
          onRecycle={recycleFromReveal}
          onUndoRecycle={undoRecycleFromReveal}
          safeguard={view.config.recycleSafeguard}
          onBrowseCollection={() => {
            dismissReveal();
            router.push(screenHref('collection', view.id));
          }}
        />
      ) : (
        <PackDetail
          pack={selectedPack}
          view={view}
          quantity={pending?.packCount ?? packCount}
          onQuantity={setPackCount}
          onOpen={() => open(selectedPack.id)}
          opening={busy === selectedPack.id}
          locked={packOpenLocked}
          pending={pending?.packId === selectedPack.id}
          quantityLocked={locked}
          reveals={reveals.enabled}
          onReveals={reveals.change}
          ready={reveals.ready}
          navigationLocked={locked}
          notice={
            receipt && (
              <section
                id="discovery"
                className={`discovery receipt-banner studio-receipt ${receipt.ok ? '' : 'notice'}`}
                aria-live="polite"
              >
                <span className="receipt-icon" aria-hidden="true">
                  <GameIcon name={receipt.ok ? 'spark' : 'info'} />
                </span>
                <div>
                  <h2>
                    {receipt.ok
                      ? receipt.characters.length > 3
                        ? `${receipt.characters.length} cards added to your collection`
                        : `Latest pull: ${receipt.characters.map((c) => c.name).join(', ')}`
                      : receipt.message}
                  </h2>
                  {receipt.ok && (
                    <p>
                      {receipt.charged.toLocaleString()} gems spent
                      {receipt.progression && ` · +${receipt.progression.xpAwarded} XP`}
                      {!!receipt.progression?.levelsGained &&
                        ` · Level ${receipt.progression.level}!`}
                    </p>
                  )}
                </div>
              </section>
            )
          }
        />
      )
    ) : (
      <section className="pack-not-found empty panel" aria-label="Pack unavailable">
        <h1 id="packs-title" tabIndex={-1}>
          This pack is unavailable.
        </h1>
        <p className="quiet">It may have been removed or renamed by an admin.</p>
        <Link scroll={false} className="button" href={screenHref('packs', view.id)}>
          Explore the packs
        </Link>
      </section>
    )
  ) : (
    <>
      <PackCatalog view={view} disabled={locked} search={packSearch} onSearch={setPackSearch} />
      <PullTracker
        realmId={view.id}
        refreshKey={view.lastOpening?.ok ? view.lastOpening.openingId : undefined}
      />
    </>
  );
}
