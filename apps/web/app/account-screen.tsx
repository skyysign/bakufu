'use client';
import { useRouter } from 'next/navigation';
import type { Account } from '@card-engine/db';
import type { ClientRealmView as RealmView } from '../lib/client-view';
import { AccountSettings } from './account-settings';
import { PageHeader } from './app-shell';
import { screenHref } from './screens';

/** Account: the realm switch and the account settings. State stays in Dashboard. */
export function AccountScreen({
  account,
  realms,
  view,
  locked,
  onLockChange,
}: {
  account: Account;
  realms: { id: string; name: string }[];
  view: RealmView | null;
  locked: boolean;
  onLockChange: (locked: boolean) => void;
}) {
  const router = useRouter();
  return (
    <>
      <PageHeader
        title="Account"
        lede={
          account.email ??
          (view?.discordProfile
            ? `Signed in with Discord as @${view.discordProfile.username}`
            : 'Signed in')
        }
      />
      <div className="account-layout">
        <section className="realm-preferences panel" aria-label="Realm settings">
          <h2>Your realm</h2>
          <p className="quiet">
            Each realm keeps its own collection, gems and rules. Switch any time.
          </p>
          <label htmlFor="realm">Choose realm</label>
          <select
            id="realm"
            value={view?.id ?? ''}
            onChange={(event) => window.location.assign(screenHref('account', event.target.value))}
            disabled={!realms.length || locked}
          >
            {!realms.length && <option value="">No realms yet</option>}
            {realms.map((realm) => (
              <option key={realm.id} value={realm.id}>
                {realm.name}
              </option>
            ))}
          </select>
          <details className="inline-details">
            <summary>Ownership rules</summary>
            <p>
              Classic unique ownership: each character has one active owner in this realm. Recycling
              releases it. Other realms have their own collections.
            </p>
          </details>
        </section>
        <AccountSettings
          key={account.id}
          account={account}
          onLockChange={onLockChange}
          onClose={() => router.push(screenHref('packs', view?.id))}
        />
      </div>
    </>
  );
}
