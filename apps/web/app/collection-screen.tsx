'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { CatalogBrowseCharacter, CatalogBrowsePage } from '@card-engine/db';
import type { RecyclingResult } from '@card-engine/core';
import { recycleNeedsConfirmation, tiers, type Tier } from '@card-engine/config';
import type { ClientRealmView as RealmView } from '../lib/client-view';
import { PageHeader } from './app-shell';
import { InspectableCard } from './card-browser';
import { GameIcon } from './game-art';
import { OwnershipStatus, ownershipText } from './ownership';
import { screenHref } from './screens';
import { SeriesProgressList } from './series-progress';

export const collectionSorts = ['newest', 'rarity', 'value', 'name'] as const;
export type CollectionSort = (typeof collectionSorts)[number];
export const isCollectionSort = (value: string): value is CollectionSort =>
  (collectionSorts as readonly string[]).includes(value);
export const collectionSortKey = 'bakufu-collection-sort';
/** Cards per bulk request (the server's recycleBatchLimit). */
export const bulkBatchSize = 50;
export type BulkRecycling = {
  chunks: { cardIds: string[]; key: string }[];
  /** Index of the next batch to send. */
  next: number;
  revision: number;
  total: number;
  recycled: number;
  credited: number;
};
type Card = RealmView['cards'][number];

/**
 * Collection → Series: every character of one series from the realm's catalog
 * (with who holds it), so the cards you are missing can be shown too. Reloads
 * when your collection or the rules change.
 */
function useSeriesCharacters(realmId: string, series: string | null, refreshKey: string) {
  const [loaded, setLoaded] = useState<{
    key: string;
    characters: CatalogBrowseCharacter[];
    failed: boolean;
  } | null>(null);
  const key = `${realmId}\n${series}\n${refreshKey}`;
  useEffect(() => {
    if (!series) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const characters: CatalogBrowseCharacter[] = [];
        // Pages of 60 (the catalog's page limit); a series rarely needs more than one.
        for (let offset = 0; offset < 2000; offset += 60) {
          const parameters = new URLSearchParams({
            realmId,
            series,
            offset: String(offset),
            limit: '60',
          });
          const response = await fetch(`/api/catalog?${parameters}`, {
            signal: controller.signal,
            cache: 'no-store',
          });
          if (!response.ok) throw new Error();
          const page = (await response.json()) as CatalogBrowsePage;
          characters.push(...page.characters);
          if (!page.characters.length || characters.length >= page.total) break;
        }
        if (!controller.signal.aborted) setLoaded({ key, characters, failed: false });
      } catch {
        if (!controller.signal.aborted) setLoaded({ key, characters: [], failed: true });
      }
    })();
    return () => controller.abort();
  }, [key, realmId, series]);
  return loaded?.key === key ? loaded : null;
}

/**
 * Collection: cards (rarity filter, search, sort, recycling one or several)
 * and series progress. All state and actions stay in Dashboard.
 */
export function CollectionScreen({
  view,
  cards,
  filters,
  selection,
  recycling,
}: {
  view: RealmView;
  cards: {
    collection: Card[];
    filteredCollection: Card[];
    catalogSize: number;
    collectionValue: number;
    tierCounts: Record<Tier, number>;
  };
  filters: {
    collectionView: 'cards' | 'series';
    setCollectionView: (view: 'cards' | 'series') => void;
    collectionSearch: string;
    setCollectionSearch: (search: string) => void;
    collectionTier: string;
    setCollectionTier: (tier: string) => void;
    collectionSort: CollectionSort;
    changeCollectionSort: (sort: string) => void;
    /** The series opened from Collection → Series (exact name), or null. */
    collectionSeries: string | null;
    setCollectionSeries: (series: string | null) => void;
  };
  selection: {
    selecting: boolean;
    setSelecting: (selecting: boolean) => void;
    selected: string[];
    setSelected: (ids: string[]) => void;
    selectedIds: Set<string>;
    selectedCards: Card[];
    selectedGems: number;
    shownSelectable: Card[];
    shownGuarded: number;
    bulkEligible: (card: Card) => boolean;
    bulkConfirm: boolean;
    setBulkConfirm: (confirm: boolean) => void;
    bulkProgress: { done: number; total: number } | null;
    pendingBulk: BulkRecycling | null;
  };
  recycling: {
    busy: string | null;
    locked: boolean;
    /** Selecting and confirming cards is blocked while another action runs. */
    actionsLocked: boolean;
    /** Recycling one card is blocked while another action runs. */
    recycleLocked: boolean;
    pendingRecycle: { cardId: string } | null;
    recyclingReceipt: RecyclingResult | null;
    confirmRecycle: string | null;
    setConfirmRecycle: (cardId: string | null) => void;
    recycle: (cardId: string, confirmed?: boolean) => Promise<void>;
    recycleSelected: () => Promise<void>;
  };
}) {
  const { collection, filteredCollection, catalogSize, collectionValue, tierCounts } = cards;
  const {
    collectionView,
    setCollectionView,
    collectionSearch,
    setCollectionSearch,
    collectionTier,
    setCollectionTier,
    collectionSort,
    changeCollectionSort,
    collectionSeries,
    setCollectionSeries,
  } = filters;
  const {
    selecting,
    setSelecting,
    selected,
    setSelected,
    selectedIds,
    selectedCards,
    selectedGems,
    shownSelectable,
    shownGuarded,
    bulkEligible,
    bulkConfirm,
    setBulkConfirm,
    bulkProgress,
    pendingBulk,
  } = selection;
  const {
    busy,
    locked,
    actionsLocked,
    recycleLocked,
    pendingRecycle,
    recyclingReceipt,
    confirmRecycle,
    setConfirmRecycle,
    recycle,
    recycleSelected,
  } = recycling;
  // With a series open, its characters you don't own are shown too (greyed),
  // filtered like your cards by rarity and search.
  const seriesCharacters = useSeriesCharacters(
    view.id,
    collectionSeries,
    `${collection.length}:${view.configRevision}`,
  );
  const searchText = collectionSearch.trim().toLowerCase();
  const missing = (seriesCharacters?.characters ?? []).filter(
    (character) =>
      character.status !== 'yours' &&
      (collectionTier === 'all' || character.tier === collectionTier) &&
      `${character.name} ${character.series} ${character.categories.join(' ')}`
        .toLowerCase()
        .includes(searchText),
  );
  const openSeries = collectionSeries
    ? view.seriesProgress.find((entry) => entry.series === collectionSeries)
    : undefined;
  return (
    <section id="collection" className="section collection-screen">
      <PageHeader
        title="Collection"
        lede={
          collection.length ? (
            <>
              {collection.length.toLocaleString()} {collection.length === 1 ? 'card' : 'cards'}
              {catalogSize > 0 &&
                ` · ${Math.max(1, Math.round((collection.length / catalogSize) * 100))}% of ${catalogSize.toLocaleString()} characters`}
              {' · '}
              <span className="gem-text">
                <GameIcon name="gem" />
                {collectionValue.toLocaleString()}
              </span>{' '}
              total value
            </>
          ) : (
            'Every character you pull lands here.'
          )
        }
        actions={
          <a className="button secondary" href={`/api/export?realmId=${view.id}`}>
            <GameIcon name="download" />
            Export collection
          </a>
        }
      />
      {collection.length > 0 && (
        <div
          className="segmented collection-view-toggle"
          role="group"
          aria-label="Show collection as"
        >
          <button
            type="button"
            aria-pressed={collectionView === 'cards'}
            onClick={() => setCollectionView('cards')}
          >
            Cards
          </button>
          <button
            type="button"
            aria-pressed={collectionView === 'series'}
            onClick={() => setCollectionView('series')}
          >
            Series ({view.seriesProgress.length.toLocaleString()})
          </button>
        </div>
      )}
      {collectionView === 'series' && collection.length > 0 ? (
        <SeriesProgressList
          progress={view.seriesProgress}
          seriesCount={view.seriesCount}
          onOpen={(series) => {
            setCollectionSeries(series);
            setCollectionSearch('');
            setCollectionTier('all');
            setCollectionView('cards');
          }}
        />
      ) : (
        <>
          {collection.length > 0 && (
            <>
              {collectionSeries && (
                <div className="series-focus" role="region" aria-label="Open series">
                  <p>
                    <strong>{collectionSeries}</strong>
                    {openSeries &&
                      ` · ${openSeries.owned.toLocaleString()} of ${openSeries.total.toLocaleString()} collected`}
                  </p>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setCollectionSeries(null)}
                  >
                    All cards
                  </button>
                </div>
              )}
              <div className="rarity-filter" role="group" aria-label="Filter by rarity">
                <button
                  type="button"
                  className="rarity-chip all"
                  aria-pressed={collectionTier === 'all'}
                  onClick={() => setCollectionTier('all')}
                >
                  All <span>{collection.length}</span>
                </button>
                {tiers.map((tier) => (
                  <button
                    type="button"
                    key={tier}
                    className={`rarity-chip ${tier}`}
                    aria-pressed={collectionTier === tier}
                    disabled={!tierCounts[tier] && collectionTier !== tier}
                    onClick={() => setCollectionTier(collectionTier === tier ? 'all' : tier)}
                  >
                    {tier} <span>{tierCounts[tier]}</span>
                  </button>
                ))}
              </div>
              <div className="collection-toolbar">
                <div className="search-field">
                  <label className="sr-only" htmlFor="collection-search">
                    Search your collection
                  </label>
                  <GameIcon name="search" />
                  <input
                    id="collection-search"
                    type="search"
                    value={collectionSearch}
                    onChange={(event) => setCollectionSearch(event.target.value)}
                    placeholder="Search characters or series"
                  />
                </div>
                <div>
                  <label className="sr-only" htmlFor="collection-sort">
                    Sort your collection
                  </label>
                  <select
                    id="collection-sort"
                    value={collectionSort}
                    title="Your choice is remembered in this browser"
                    onChange={(event) => changeCollectionSort(event.target.value)}
                  >
                    <option value="newest">Sort: Newest first</option>
                    <option value="rarity">Sort: Rarest first</option>
                    <option value="value">Sort: Highest value</option>
                    <option value="name">Sort: Name A–Z</option>
                  </select>
                </div>
                <button
                  type="button"
                  className="secondary collection-select-toggle"
                  aria-pressed={selecting}
                  disabled={!!pendingBulk || busy === 'bulk-recycle'}
                  onClick={() => {
                    setSelecting(!selecting);
                    setSelected([]);
                    setBulkConfirm(false);
                    setConfirmRecycle(null);
                  }}
                >
                  <GameIcon name={selecting ? 'check' : 'recycle'} />
                  {selecting ? 'Done' : 'Recycle several'}
                </button>
              </div>
              {selecting && (
                <div
                  className="bulk-recycle-bar panel"
                  role="region"
                  aria-label="Recycle several cards"
                >
                  <p className="bulk-recycle-status" role="status">
                    {bulkProgress ? (
                      `Recycling… ${bulkProgress.done.toLocaleString()} of ${bulkProgress.total.toLocaleString()} cards`
                    ) : bulkConfirm ? (
                      <>
                        Recycle {selectedCards.length.toLocaleString()}{' '}
                        {selectedCards.length === 1 ? 'card' : 'cards'} for{' '}
                        <span className="gem-text">
                          <GameIcon name="gem" />+{selectedGems.toLocaleString()}
                        </span>
                        ? The characters go back into the packs for anyone to pull.
                      </>
                    ) : pendingBulk ? (
                      `${pendingBulk.recycled.toLocaleString()} of ${pendingBulk.total.toLocaleString()} cards recycled so far.`
                    ) : selectedCards.length ? (
                      <>
                        {selectedCards.length.toLocaleString()} selected ·{' '}
                        <span className="gem-text">
                          <GameIcon name="gem" />+{selectedGems.toLocaleString()}
                        </span>
                      </>
                    ) : (
                      'Pick cards below, or filter by rarity or series and select every card shown.'
                    )}
                  </p>
                  <div className="bulk-recycle-actions">
                    {pendingBulk ? (
                      <button
                        type="button"
                        disabled={!!busy}
                        onClick={() => void recycleSelected()}
                      >
                        {busy === 'bulk-recycle' ? 'Recycling…' : 'Retry recycling'}
                      </button>
                    ) : bulkConfirm ? (
                      <>
                        <button
                          type="button"
                          disabled={!!busy || !selectedCards.length}
                          onClick={() => void recycleSelected()}
                        >
                          <GameIcon name="recycle" />
                          Recycle {selectedCards.length.toLocaleString()}
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          disabled={!!busy}
                          onClick={() => setBulkConfirm(false)}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="secondary"
                          disabled={
                            !!busy || shownSelectable.every((card) => selectedIds.has(card.cardId))
                          }
                          onClick={() =>
                            setSelected([
                              ...new Set([
                                ...selected,
                                ...shownSelectable.map((card) => card.cardId),
                              ]),
                            ])
                          }
                        >
                          Select all shown ({shownSelectable.length.toLocaleString()})
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          disabled={!!busy || !selectedCards.length}
                          onClick={() => setSelected([])}
                        >
                          Clear
                        </button>
                        <button
                          type="button"
                          disabled={locked || !selectedCards.length}
                          onClick={() => setBulkConfirm(true)}
                        >
                          <GameIcon name="recycle" />
                          Recycle selected
                        </button>
                      </>
                    )}
                  </div>
                  {shownGuarded > 0 && (
                    <p className="field-help">
                      <GameIcon name="shield" /> Epic and legendary cards are protected in this
                      realm: recycle them one at a time.
                    </p>
                  )}
                </div>
              )}
            </>
          )}
          {collection.length ? (
            <>
              <div className="collection-grid">
                {filteredCollection.map((card) => {
                  const valuation = view.characterValues[card.id];
                  const reward = valuation.recycleValue;
                  const recovering = pendingRecycle?.cardId === card.cardId;
                  const guarded = recycleNeedsConfirmation(view.config, card.tier);
                  const chosen = selecting && selectedIds.has(card.cardId);
                  return (
                    <article
                      className={`character collection-card ${card.tier}${chosen ? ' selected' : ''}`}
                      key={card.cardId}
                    >
                      <InspectableCard
                        card={{ ...card, valuation }}
                        value={valuation.marketValue}
                      />
                      {selecting ? (
                        <button
                          type="button"
                          className="secondary wide recycle-button select-toggle"
                          aria-pressed={chosen}
                          aria-label={
                            card.listedForSale
                              ? `${card.name} listed on market`
                              : card.lockedForTrade
                                ? `${card.name} reserved in a trade`
                                : guarded
                                  ? `${card.name} is protected; recycle it on its own`
                                  : `Select ${card.name} (${reward} gems)`
                          }
                          disabled={actionsLocked || !bulkEligible(card)}
                          onClick={() =>
                            setSelected(
                              chosen
                                ? selected.filter((id) => id !== card.cardId)
                                : [...selected, card.cardId],
                            )
                          }
                        >
                          {card.listedForSale ? (
                            <>
                              <GameIcon name="tag" /> Listed on market
                            </>
                          ) : card.lockedForTrade ? (
                            <>
                              <GameIcon name="lock" /> In a trade
                            </>
                          ) : guarded ? (
                            <>
                              <GameIcon name="shield" /> Protected
                            </>
                          ) : (
                            <>
                              <GameIcon name={chosen ? 'check' : 'plus'} />
                              {chosen ? 'Selected' : 'Select'}
                              <span className="recycle-reward">+{reward.toLocaleString()}</span>
                            </>
                          )}
                        </button>
                      ) : confirmRecycle === card.cardId ? (
                        <div
                          className="recycle-confirm"
                          role="group"
                          aria-label={`Confirm recycling ${card.name}`}
                        >
                          <button
                            type="button"
                            className="wide recycle-button"
                            title={`Recycle this ${card.tier} card`}
                            autoFocus
                            disabled={actionsLocked || !!pendingRecycle}
                            onClick={() => void recycle(card.cardId, true)}
                          >
                            Confirm
                            <span className="recycle-reward">+{reward.toLocaleString()}</span>
                          </button>
                          <button
                            type="button"
                            className="secondary icon-button"
                            aria-label="Cancel"
                            title="Keep this card"
                            disabled={!!busy}
                            onClick={() => setConfirmRecycle(null)}
                          >
                            <GameIcon name="close" />
                          </button>
                        </div>
                      ) : (
                        <button
                          className="secondary wide recycle-button"
                          aria-label={
                            recovering
                              ? 'Retry recycling'
                              : card.listedForSale
                                ? `${card.name} listed on market`
                                : card.lockedForTrade
                                  ? `${card.name} reserved in a trade`
                                  : `Recycle ${card.name} for ${reward} gems`
                          }
                          disabled={
                            recycleLocked ||
                            (!!pendingRecycle && !recovering) ||
                            card.lockedForTrade ||
                            card.listedForSale ||
                            recyclingReceipt?.cardId === card.cardId
                          }
                          onClick={() =>
                            guarded && !recovering
                              ? setConfirmRecycle(card.cardId)
                              : void recycle(card.cardId)
                          }
                        >
                          {busy === `recycle:${card.cardId}` ? (
                            'Recycling…'
                          ) : recovering ? (
                            'Retry recycling'
                          ) : card.listedForSale ? (
                            <>
                              <GameIcon name="tag" /> Listed on market
                            </>
                          ) : card.lockedForTrade ? (
                            <>
                              <GameIcon name="lock" /> In a trade
                            </>
                          ) : (
                            <>
                              <GameIcon name={guarded ? 'shield' : 'recycle'} />
                              Recycle
                              <span className="recycle-reward">+{reward.toLocaleString()}</span>
                            </>
                          )}
                        </button>
                      )}
                    </article>
                  );
                })}
                {missing.map((character) => (
                  <article
                    key={`missing:${character.id}`}
                    className={`character collection-card missing ${character.tier}`}
                  >
                    <InspectableCard
                      card={{
                        ...character,
                        note: ownershipText(character.status, character.owner),
                      }}
                      value={character.valuation?.marketValue}
                    />
                    <OwnershipStatus
                      realmId={view.id}
                      status={character.status}
                      owner={character.owner}
                    />
                  </article>
                ))}
              </div>
              {collectionSeries && !seriesCharacters && (
                <p className="quiet series-loading" role="status">
                  Loading the rest of this series…
                </p>
              )}
              {seriesCharacters?.failed && (
                <p className="error" role="alert">
                  The rest of this series could not be loaded. Open it again to retry.
                </p>
              )}
              {filteredCollection.length === 0 && missing.length === 0 && (
                <div className="empty">
                  <h3>No matching cards.</h3>
                  <p className="quiet">Try a different name, series or rarity.</p>
                </div>
              )}
            </>
          ) : (
            <div className="empty panel">
              <span className="empty-icon" aria-hidden="true">
                <GameIcon name="collection" />
              </span>
              <h3>Your next discovery is waiting.</h3>
              <p className="quiet">Open a pack to meet your first character.</p>
              <Link className="button" href={screenHref('packs', view.id)} scroll={false}>
                Browse packs
              </Link>
            </div>
          )}
        </>
      )}
    </section>
  );
}
