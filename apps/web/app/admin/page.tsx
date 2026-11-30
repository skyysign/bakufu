import { AdminHub } from '../admin-hub';
import { GamePage, type GameSearchParams } from '../game-page';
export const dynamic = 'force-dynamic';
export default function Page({ searchParams }: { searchParams: GameSearchParams }) {
  return (
    <GamePage
      screen="admin"
      searchParams={searchParams}
      renderAdmin={({ account, view, discordEnabled, initialTask }) => (
        <AdminHub
          key={view?.id ?? 'no-realm'}
          account={account}
          view={view}
          discordEnabled={discordEnabled}
          initialTask={initialTask}
        />
      )}
    />
  );
}
