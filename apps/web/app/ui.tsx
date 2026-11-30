'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { Account } from '@card-engine/db';
import type { OpeningResult, RecyclingResult } from '@card-engine/core';
import { packPresentation } from '@card-engine/core';
import { recycleNeedsConfirmation, tiers } from '@card-engine/config';
import type { ClientRealmView as RealmView } from '../lib/client-view';
import { siteName } from '../lib/brand';
import { AccountScreen } from './account-screen';
import { AdminLocksContext } from './admin-locks';
import { ApiError, post } from './api-client';
import { GameHeader } from './app-shell';
import {
  bulkBatchSize,
  CollectionScreen,
  collectionSortKey,
  isCollectionSort,
  type BulkRecycling,
  type CollectionSort,
} from './collection-screen';
import { GameIcon } from './game-art';
import { Market } from './market';
import { prepareOpeningArtwork, type AssetProgress } from './opening-assets';
import { DiscoveryHero } from './pack-discovery';
import { usePackRevealPreference, type SuccessfulOpening } from './pack-reveal';
import { PacksScreen } from './packs-screen';
import { ProfileScreen, type ProfileView } from './profile';
import { RanksScreen } from './ranks-screen';
import { unlockRevealAudio } from './reveal-audio';
import { screenHref, type GameScreen } from './screens';
import { Trades } from './trades';
import { WishlistLibrary } from './wishlist-library';

/**
 * The game for one signed-in account: all shared state and actions (opening,
 * recycling, wishes, locks between them) live here; each screen renders from
 * it (packs-screen, collection-screen, ranks-screen, account-screen, …).
 */
export function Dashboard({
  account,
  realms,
  view,
  screen = 'packs',
  initialPack,
  profilePlayer,
  profileView = 'profile',
  tradePartner,
  adminPanel,
}: {
  account: Account;
  realms: { id: string; name: string }[];
  view: RealmView | null;
  screen?: GameScreen;
  initialPack?: string;
  profilePlayer?: string;
  profileView?: ProfileView;
  tradePartner?: string;
  /**
   * The rendered admin hub. Only the /admin page passes it, so the admin code
   * (about 40% of the app) is never part of the other pages.
   */
  adminPanel?: ReactNode;
}) {
  const router = useRouter();
  // Realm-provided arrival sounds; the timestamp versions the cached audio.
  const customSounds = useMemo(() => {
    if (!view) return { tiers: {}, characters: {} };
    const realm = encodeURIComponent(view.id);
    return {
      tiers: Object.fromEntries(
        Object.entries(view.tierSounds ?? {}).map(([tier, sound]) => [
          tier,
          `/api/tier-sound?realmId=${realm}&tier=${tier}&v=${encodeURIComponent(sound!.updatedAt)}`,
        ]),
      ),
      characters: Object.fromEntries(
        Object.entries(view.characterSounds ?? {}).map(([id, sound]) => [
          id,
          `/api/character-sound?realmId=${realm}&characterId=${id}&v=${encodeURIComponent(sound.updatedAt)}`,
        ]),
      ),
    };
  }, [view]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<OpeningResult | null>(null);
  const reveals = usePackRevealPreference();
  const openingOperation = useRef<{
    packId: string;
    hidden: boolean;
    responseKnown: boolean;
  } | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      openingOperation.current = null;
    };
  }, []);
  const [preparation, setPreparation] = useState<{
    packName: string;
    packCount: 1 | 5 | 10;
    phase: 'request' | 'artwork';
    progress?: AssetProgress;
  } | null>(null);
  function dismissPreparation() {
    const operation = openingOperation.current;
    if (!operation) return;
    operation.hidden = true;
    setPreparation(null);
    // Once the response is known, closing presentation can immediately return
    // to play. Image preparation may finish quietly, without reopening a modal.
    if (operation.responseKnown) {
      openingOperation.current = null;
      setBusy(null);
    }
    requestAnimationFrame(() => {
      const target = document.getElementById(`pack-open-${operation.packId}`);
      if (target && !target.matches(':disabled')) target.focus({ preventScroll: true });
      else document.getElementById('packs-title')?.focus({ preventScroll: true });
    });
  }
  const [reveal, setReveal] = useState<{
    receipt: SuccessfulOpening;
    packId: string;
    packName: string;
  } | null>(null);
  function dismissReveal() {
    const packId = reveal?.packId;
    setReveal(null);
    requestAnimationFrame(() => {
      const target = document.getElementById(`pack-open-${packId}`);
      if (target && !target.matches(':disabled')) target.focus({ preventScroll: true });
      else document.getElementById('packs-title')?.focus({ preventScroll: true });
    });
  }
  const [packCount, setPackCount] = useState<1 | 5 | 10>(1);
  const [pending, setPending] = useState<{
    packId: string;
    key: string;
    revision: number;
    packCount: 1 | 5 | 10;
  } | null>(null);
  const [pendingRecycle, setPendingRecycle] = useState<{
    cardId: string;
    key: string;
    revision: number;
    confirmed: boolean;
  } | null>(null);
  const [recyclingReceipt, setRecyclingReceipt] = useState<RecyclingResult | null>(null);
  // An epic or legendary card waiting for its second click (recycling safeguard).
  const [confirmRecycle, setConfirmRecycle] = useState<string | null>(null);
  // Recycling several collection cards at once.
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkConfirm, setBulkConfirm] = useState(false);
  const [pendingBulk, setPendingBulk] = useState<BulkRecycling | null>(null);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);
  const [bulkReceipt, setBulkReceipt] = useState<{ count: number; credited: number } | null>(null);
  const [pendingWish, setPendingWish] = useState<{
    characterIds: string[];
    present: boolean;
    key: string;
    revision: number;
  } | null>(null);
  const [wishMessage, setWishMessage] = useState('');
  const [marketBusy, setMarketBusy] = useState(false);
  const [rankBusy, setRankBusy] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const [gemClaimPending, setGemClaimPending] = useState(false);
  const [collectionSearch, setCollectionSearch] = useState('');
  const [collectionTier, setCollectionTier] = useState('all');
  const [collectionSort, setCollectionSort] = useState<CollectionSort>('newest');
  // The chosen sort is remembered in this browser and becomes the default.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(collectionSortKey);
      if (saved && isCollectionSort(saved)) setCollectionSort(saved);
    } catch {
      // Storage can be unavailable in private browsing; keep the default.
    }
  }, []);
  function changeCollectionSort(value: string) {
    if (!isCollectionSort(value)) return;
    setCollectionSort(value);
    try {
      localStorage.setItem(collectionSortKey, value);
    } catch {
      // The sort still applies for this visit.
    }
  }
  const [collectionView, setCollectionView] = useState<'cards' | 'series'>('cards');
  // Collection → Series: the series whose cards (and missing characters) are shown.
  const [collectionSeries, setCollectionSeries] = useState<string | null>(null);
  const [packSearch, setPackSearch] = useState('');
  const [adminMode, setAdminMode] = useState(true);
  const canAdmin = account.instanceAdmin || view?.role === 'admin';
  useEffect(() => {
    try {
      setAdminMode(localStorage.getItem('lantern-admin-view') !== 'false');
    } catch {
      // Storage can be unavailable in private browsing; use this session's view.
    }
  }, []);
  function changeAdminMode(enabled: boolean) {
    setAdminMode(enabled);
    try {
      localStorage.setItem('lantern-admin-view', String(enabled));
    } catch {
      // The switch still works when the browser cannot persist its preference.
    }
    if (!enabled && screen === 'admin') router.push(screenHref('packs', view?.id));
  }
  const adminVisible = canAdmin && adminMode;

  const [settingsBusy, setSettingsBusy] = useState(false);
  const [tradeBusy, setTradeBusy] = useState(false);
  async function open(packId: string) {
    if (
      !view ||
      !reveals.ready ||
      openingOperation.current ||
      !!reveal ||
      busy ||
      pendingRecycle ||
      pendingBulk ||
      pendingWish ||
      gemClaimPending ||
      marketBusy ||
      rankBusy ||
      settingsBusy ||
      tradeBusy
    )
      return;
    unlockRevealAudio();
    setError('');
    setBusy(packId);
    // Retain this key after network/server errors; a retry cannot spend twice.
    const attempt = pending ?? {
      packId,
      key: crypto.randomUUID(),
      revision: view.configRevision,
      packCount,
    };
    setPending(attempt);
    const operation = { packId: attempt.packId, hidden: !reveals.enabled, responseKnown: false };
    openingOperation.current = operation;
    const packName = view.packs.find((pack) => pack.id === attempt.packId)?.name ?? 'Pack';
    if (reveals.enabled)
      setPreparation({ packName, packCount: attempt.packCount, phase: 'request' });
    try {
      const result = (await post('open', {
        realmId: view.id,
        packId: attempt.packId,
        requestKey: attempt.key,
        expectedRevision: attempt.revision,
        packCount: attempt.packCount,
      })) as OpeningResult;
      if (!mounted.current || openingOperation.current !== operation) return;
      operation.responseKnown = true;
      setReceipt(result);
      setRecyclingReceipt(null);
      setPending(null);
      router.refresh();
      if (result.ok && result.characters.length && !operation.hidden) {
        setPreparation({ packName, packCount: attempt.packCount, phase: 'artwork' });
        await prepareOpeningArtwork(result.characters, (progress) => {
          if (mounted.current && openingOperation.current === operation && !operation.hidden)
            setPreparation({ packName, packCount: attempt.packCount, phase: 'artwork', progress });
        });
        if (mounted.current && openingOperation.current === operation && !operation.hidden) {
          setPreparation(null);
          setReveal({ receipt: result, packId: attempt.packId, packName });
        }
      }
    } catch (error) {
      if (!mounted.current || openingOperation.current !== operation) return;
      setError((error as Error).message);
      if (error instanceof ApiError && error.status < 500) {
        setPending(null);
        router.refresh();
      }
    } finally {
      if (openingOperation.current === operation) {
        openingOperation.current = null;
        if (mounted.current) {
          setPreparation(null);
          setBusy(null);
        }
      }
    }
  }
  async function recycle(cardId: string, confirmed = false) {
    if (!view || busy || pending || pendingBulk || pendingWish || settingsBusy || tradeBusy) return;
    const attempt = pendingRecycle ?? {
      cardId,
      key: crypto.randomUUID(),
      revision: view.configRevision,
      confirmed,
    };
    if (attempt.cardId !== cardId) return;
    setConfirmRecycle(null);
    setBusy(`recycle:${cardId}`);
    setError('');
    setPendingRecycle(attempt);
    try {
      const result = (await post('recycle', {
        realmId: view.id,
        cardId,
        requestKey: attempt.key,
        expectedRevision: attempt.revision,
        ...(attempt.confirmed ? { confirmed: true } : {}),
      })) as RecyclingResult;
      setRecyclingReceipt(result);
      setBulkReceipt(null);
      setPendingRecycle(null);
      router.refresh();
    } catch (error) {
      setError((error as Error).message);
      // A network/server error can have an unknown outcome: keep the same key for retry.
      if (error instanceof ApiError && error.status < 500) {
        setPendingRecycle(null);
        router.refresh();
      }
    } finally {
      setBusy(null);
    }
  }
  // Recycling from the opening results. A request whose outcome is unknown
  // (network/server error) keeps its key, so retrying never pays twice.
  const revealRecycleKeys = useRef(new Map<string, string>());
  async function recycleFromReveal(
    cardIds: string[],
    confirmed = false,
  ): Promise<Record<string, number>> {
    if (!view) throw new Error('This realm is not available.');
    const id = cardIds.join(',');
    const requestKey = revealRecycleKeys.current.get(id) ?? crypto.randomUUID();
    revealRecycleKeys.current.set(id, requestKey);
    try {
      const results: RecyclingResult[] =
        cardIds.length === 1
          ? [
              (await post('recycle', {
                realmId: view.id,
                cardId: cardIds[0],
                requestKey,
                expectedRevision: view.configRevision,
                ...(confirmed ? { confirmed: true } : {}),
              })) as RecyclingResult,
            ]
          : (
              (await post('recycle/batch', {
                realmId: view.id,
                cardIds,
                requestKey,
                expectedRevision: view.configRevision,
              })) as { recycled: RecyclingResult[] }
            ).recycled;
      revealRecycleKeys.current.delete(id);
      router.refresh();
      return Object.fromEntries(results.map((result) => [result.cardId, result.credited]));
    } catch (error) {
      if (error instanceof ApiError && error.status < 500) revealRecycleKeys.current.delete(id);
      throw error;
    }
  }
  // Undoing a recycling from the opening results. A request whose outcome is
  // unknown keeps its key, so a retry never undoes twice.
  const undoRecycleKeys = useRef(new Map<string, string>());
  async function undoRecycleFromReveal(cardId: string) {
    if (!view) throw new Error('This realm is not available.');
    const requestKey = undoRecycleKeys.current.get(cardId) ?? crypto.randomUUID();
    undoRecycleKeys.current.set(cardId, requestKey);
    try {
      await post('recycle/undo', { realmId: view.id, cardId, requestKey });
      undoRecycleKeys.current.delete(cardId);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.status < 500) undoRecycleKeys.current.delete(cardId);
      throw error;
    }
  }
  // Recycles the selected cards in batches of up to 50, each all-or-nothing
  // with its own request key. A batch whose outcome is unknown (network or
  // server error) keeps its key, so Retry continues without paying twice.
  async function recycleSelected() {
    if (
      !view ||
      busy ||
      pending ||
      pendingRecycle ||
      pendingWish ||
      settingsBusy ||
      tradeBusy ||
      marketBusy ||
      rankBusy
    )
      return;
    let state: BulkRecycling = pendingBulk ?? {
      chunks: Array.from({ length: Math.ceil(selectedCards.length / bulkBatchSize) }, (_, i) => ({
        cardIds: selectedCards
          .slice(i * bulkBatchSize, (i + 1) * bulkBatchSize)
          .map((card) => card.cardId),
        key: crypto.randomUUID(),
      })),
      next: 0,
      revision: view.configRevision,
      total: selectedCards.length,
      recycled: 0,
      credited: 0,
    };
    if (!state.total) return;
    setPendingBulk(state);
    setBulkConfirm(false);
    setBusy('bulk-recycle');
    setError('');
    try {
      while (state.next < state.chunks.length) {
        setBulkProgress({ done: state.recycled, total: state.total });
        const chunk = state.chunks[state.next];
        const result = (await post('recycle/batch', {
          realmId: view.id,
          cardIds: chunk.cardIds,
          requestKey: chunk.key,
          expectedRevision: state.revision,
        })) as { recycled: RecyclingResult[]; credited: number };
        state = {
          ...state,
          next: state.next + 1,
          recycled: state.recycled + result.recycled.length,
          credited: state.credited + result.credited,
        };
        setPendingBulk(state);
      }
      setPendingBulk(null);
      setSelected([]);
      setRecyclingReceipt(null);
      setBulkReceipt({ count: state.recycled, credited: state.credited });
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.status < 500) {
        setPendingBulk(null);
        setError(
          state.recycled
            ? `Recycled ${state.recycled} of ${state.total} cards (+${state.credited.toLocaleString()} gems); the rest stay in your collection. ${(error as Error).message}`
            : (error as Error).message,
        );
        if (state.recycled) {
          setRecyclingReceipt(null);
          setBulkReceipt({ count: state.recycled, credited: state.credited });
        }
        router.refresh();
      } else
        setError(
          `${(error as Error).message} Choose Retry recycling to continue; no card is recycled twice.`,
        );
    } finally {
      setBusy(null);
      setBulkProgress(null);
    }
  }
  // One character changes through /api/wishlist; several picked together are
  // added in one all-or-nothing request. A retry reuses the same key.
  async function changeWish(characterIds: string[], present: boolean) {
    if (!view || busy || pending || pendingRecycle || pendingBulk || settingsBusy || tradeBusy)
      return;
    const attempt = pendingWish ?? {
      characterIds,
      present,
      key: crypto.randomUUID(),
      revision: view.configRevision,
    };
    setPendingWish(attempt);
    setBusy('wishlist');
    setError('');
    setWishMessage('');
    try {
      if (attempt.characterIds.length === 1)
        await post('wishlist', {
          realmId: view.id,
          characterId: attempt.characterIds[0],
          present: attempt.present,
          requestKey: attempt.key,
          expectedRevision: attempt.revision,
        });
      else
        await post('wishlist/batch', {
          realmId: view.id,
          characterIds: attempt.characterIds,
          requestKey: attempt.key,
          expectedRevision: attempt.revision,
        });
      setPendingWish(null);
      setWishMessage(
        attempt.characterIds.length > 1
          ? `${attempt.characterIds.length} characters added to your wishlist.`
          : 'Wishlist change saved.',
      );
      router.refresh();
    } catch (error) {
      setError((error as Error).message);
      if (error instanceof ApiError && error.status < 500) {
        setPendingWish(null);
        router.refresh();
      }
    } finally {
      setBusy(null);
    }
  }
  async function signOut() {
    if (gamePending || busy) return;
    try {
      await post('logout', {});
      window.location.assign('/');
    } catch (error) {
      setError((error as Error).message);
    }
  }
  const collection = view?.cards ?? [];
  const filteredCollection = collection
    .filter(
      (card) =>
        (collectionTier === 'all' || card.tier === collectionTier) &&
        (!collectionSeries || card.series === collectionSeries) &&
        `${card.name} ${card.series} ${card.categories.join(' ')}`
          .toLowerCase()
          .includes(collectionSearch.trim().toLowerCase()),
    )
    .sort((a, b) =>
      collectionSort === 'name'
        ? a.name.localeCompare(b.name)
        : collectionSort === 'rarity'
          ? tiers.indexOf(b.tier) - tiers.indexOf(a.tier) || a.name.localeCompare(b.name)
          : collectionSort === 'value'
            ? (view?.characterValues[b.id]?.marketValue ?? 0) -
                (view?.characterValues[a.id]?.marketValue ?? 0) || a.name.localeCompare(b.name)
            : b.acquiredAt.localeCompare(a.acquiredAt),
    );
  // Cards that can join a bulk recycling: not reserved, not listed, not
  // protected by the safeguard and not just recycled.
  const bulkEligible = (card: (typeof collection)[number]) =>
    !card.lockedForTrade &&
    !card.listedForSale &&
    recyclingReceipt?.cardId !== card.cardId &&
    !(view && recycleNeedsConfirmation(view.config, card.tier));
  const selectedIds = new Set(selected);
  const selectedCards = collection.filter(
    (card) => selectedIds.has(card.cardId) && bulkEligible(card),
  );
  const selectedGems = selectedCards.reduce(
    (sum, card) => sum + (view?.characterValues[card.id]?.recycleValue ?? 0),
    0,
  );
  const shownSelectable = filteredCollection.filter(bulkEligible);
  const shownGuarded = filteredCollection.filter(
    (card) => !!view && recycleNeedsConfirmation(view.config, card.tier),
  ).length;
  const tierCounts = Object.fromEntries(
    tiers.map((tier) => [tier, collection.filter((card) => card.tier === tier).length]),
  ) as Record<(typeof tiers)[number], number>;
  const collectionValue = collection.reduce(
    (sum, card) => sum + (view?.characterValues[card.id]?.marketValue ?? 0),
    0,
  );
  const catalogSize = view?.catalogSize ?? 0;
  const otherGamePending =
    marketBusy ||
    rankBusy ||
    !!pending ||
    !!pendingRecycle ||
    !!pendingBulk ||
    !!pendingWish ||
    !!preparation ||
    !!reveal ||
    settingsBusy ||
    tradeBusy;
  const gamePending = accountBusy || gemClaimPending || otherGamePending;
  const locked = gamePending || !!busy;
  const requestedPack = pending?.packId ?? initialPack;
  const selectedPack = view?.packs.find((pack) => pack.id === requestedPack);
  const selectedPackAppearance =
    selectedPack && view
      ? { index: view.packs.indexOf(selectedPack), motif: packPresentation(selectedPack).motif }
      : undefined;
  const openingStudio = screen === 'packs' && !!selectedPack;
  // Each lock is the exact condition the screen markup used to spell out.
  const packOpenLocked =
    !!busy ||
    !!reveal ||
    !!pendingRecycle ||
    !!pendingBulk ||
    !!pendingWish ||
    settingsBusy ||
    rankBusy ||
    marketBusy ||
    tradeBusy ||
    gemClaimPending ||
    !!preparation;
  const rankTracksDisabled =
    !!busy ||
    !!pending ||
    !!pendingRecycle ||
    !!pendingBulk ||
    !!pendingWish ||
    settingsBusy ||
    tradeBusy ||
    marketBusy ||
    gemClaimPending;
  const collectionActionsLocked =
    !!busy ||
    !!pending ||
    !!pendingBulk ||
    !!pendingWish ||
    settingsBusy ||
    rankBusy ||
    marketBusy ||
    tradeBusy;
  const recycleLocked =
    !!busy || !!pending || !!pendingWish || settingsBusy || rankBusy || marketBusy || tradeBusy;
  useLayoutEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    const frame = requestAnimationFrame(() =>
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' }),
    );
    return () => {
      cancelAnimationFrame(frame);
      window.history.scrollRestoration = previous;
    };
  }, [screen, initialPack, view?.id]);
  return (
    <>
      {!openingStudio && (
        <GameHeader
          account={account}
          view={view}
          screen={screen}
          canAdmin={canAdmin}
          adminMode={adminMode}
          onAdminMode={changeAdminMode}
          locked={locked}
          onSignOut={() => void signOut()}
        />
      )}
      <main
        id="main"
        className={`shell game-shell routed-screen screen-${screen}${openingStudio ? ' opening-studio' : ''}`}
      >
        {!openingStudio && !adminMode && canAdmin && (
          <p className="player-preview-note" role="status">
            Player preview: your own collection and balance
          </p>
        )}
        {screen === 'account' && (
          <AccountScreen
            account={account}
            realms={realms}
            view={view}
            locked={locked}
            onLockChange={setAccountBusy}
          />
        )}
        {screen === 'admin' && adminVisible && (
          <AdminLocksContext.Provider value={{ locked, onLockChange: setSettingsBusy }}>
            {adminPanel}
          </AdminLocksContext.Provider>
        )}
        <p className="error" role="alert">
          {error}
        </p>
        {screen === 'account' || (screen === 'admin' && adminVisible) ? null : !view ? (
          <section className="empty panel empty-hero">
            <span className="empty-icon" aria-hidden="true">
              <GameIcon name="spark" />
            </span>
            <h1>A world waiting to be opened.</h1>
            <p>
              {account.instanceAdmin
                ? 'Open Administration to create your first realm and start collecting.'
                : 'Your account is ready. Ask your administrator to add you to a realm.'}
            </p>
            {canAdmin && (
              <Link scroll={false} className="button" href="/admin?task=create">
                Create your first realm
              </Link>
            )}
          </section>
        ) : (
          <>
            {screen === 'packs' && !requestedPack && <DiscoveryHero view={view} />}
            {(screen === 'collection' || (screen === 'packs' && !openingStudio)) &&
              (recyclingReceipt || bulkReceipt) && (
                <section className="discovery receipt-banner" aria-live="polite">
                  <span className="receipt-icon" aria-hidden="true">
                    <GameIcon name="recycle" />
                  </span>
                  <div>
                    <h2>
                      {bulkReceipt
                        ? `${bulkReceipt.count.toLocaleString()} ${bulkReceipt.count === 1 ? 'card' : 'cards'} recycled`
                        : `${recyclingReceipt!.name} recycled`}
                    </h2>
                    <p>
                      +{(bulkReceipt ?? recyclingReceipt)!.credited.toLocaleString()} gems · back in
                      this realm’s pack pool.
                    </p>
                  </div>
                </section>
              )}
            {screen === 'packs' && (
              <PacksScreen
                view={view}
                requestedPack={requestedPack}
                selectedPack={selectedPack}
                selectedPackAppearance={selectedPackAppearance}
                preparation={preparation}
                dismissPreparation={dismissPreparation}
                reveal={reveal}
                dismissReveal={dismissReveal}
                customSounds={customSounds}
                recycleFromReveal={recycleFromReveal}
                undoRecycleFromReveal={undoRecycleFromReveal}
                pending={pending}
                packCount={packCount}
                setPackCount={setPackCount}
                open={open}
                busy={busy}
                packOpenLocked={packOpenLocked}
                locked={locked}
                reveals={reveals}
                receipt={receipt}
                packSearch={packSearch}
                setPackSearch={setPackSearch}
              />
            )}
            {screen === 'ranks' && (
              <RanksScreen
                view={view}
                adminVisible={adminVisible}
                gemClaimDisabled={otherGamePending || !!busy}
                onGemClaimPending={setGemClaimPending}
                rankTracksDisabled={rankTracksDisabled}
                onRankLockChange={setRankBusy}
              />
            )}
            {screen === 'collection' && (
              <CollectionScreen
                view={view}
                cards={{ collection, filteredCollection, catalogSize, collectionValue, tierCounts }}
                filters={{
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
                }}
                selection={{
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
                }}
                recycling={{
                  busy,
                  locked,
                  actionsLocked: collectionActionsLocked,
                  recycleLocked,
                  pendingRecycle,
                  recyclingReceipt,
                  confirmRecycle,
                  setConfirmRecycle,
                  recycle,
                  recycleSelected,
                }}
              />
            )}
            {screen === 'wishlist' && (
              <>
                <WishlistLibrary
                  view={view}
                  disabled={locked}
                  onWish={(id, present) => void changeWish([id], present)}
                  onAdd={(ids) => void changeWish(ids, true)}
                />
                {pendingWish && (
                  <button
                    className="secondary"
                    disabled={!!busy}
                    onClick={() => changeWish(pendingWish.characterIds, pendingWish.present)}
                  >
                    Retry wishlist change
                  </button>
                )}
                <p className="status-line" role="status">
                  {wishMessage}
                </p>
              </>
            )}
            {screen === 'market' && (
              <Market
                key={`market:${view.id}`}
                view={view}
                disabled={
                  !!busy ||
                  !!pending ||
                  !!pendingRecycle ||
                  !!pendingBulk ||
                  !!pendingWish ||
                  settingsBusy ||
                  tradeBusy ||
                  rankBusy
                }
                onLockChange={setMarketBusy}
              />
            )}
            {screen === 'profile' && (
              <ProfileScreen
                view={view}
                player={profilePlayer}
                tab={profileView}
                disabled={locked}
              />
            )}
            {screen === 'trades' && (
              <Trades
                key={view.id}
                view={view}
                initialPartner={tradePartner}
                disabled={
                  !!busy ||
                  !!pending ||
                  !!pendingRecycle ||
                  !!pendingBulk ||
                  !!pendingWish ||
                  settingsBusy ||
                  rankBusy ||
                  marketBusy
                }
                onLockChange={setTradeBusy}
              />
            )}
          </>
        )}
      </main>
      {!openingStudio && (
        <footer className="site-footer">
          <span>
            <strong>{siteName}</strong> · open-source card engine
          </span>
          <span>Your progress is always exportable</span>
        </footer>
      )}
    </>
  );
}
