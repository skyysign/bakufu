import { randomUUID } from 'node:crypto';
import type { Transaction } from './connection';

/**
 * Gives one active card to another member and records the move in the card's
 * ownership journal (`card_transfers`, numbered per card from 1). Trades and
 * market sales name their trade; an admin returning a card names the
 * collection action. Restores check this journal against every card's owner,
 * so all moves go through here.
 */
export async function moveCard(
  tx: Transaction,
  realmId: string,
  cardId: string,
  move: { from: string; to: string; at: Date; tradeId?: string; adminActionId?: string },
) {
  const sequence = (
    await tx.query(
      'SELECT COALESCE(max(sequence),0)+1 AS next FROM card_transfers WHERE realm_id=$1 AND card_id=$2',
      [realmId, cardId],
    )
  ).rows[0].next;
  await tx.query(
    'INSERT INTO card_transfers(realm_id,id,trade_id,admin_action_id,card_id,sequence,from_id,to_id,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [
      realmId,
      randomUUID(),
      move.tradeId ?? null,
      move.adminActionId ?? null,
      cardId,
      sequence,
      move.from,
      move.to,
      move.at,
    ],
  );
  await tx.query('UPDATE cards SET owner_id=$3 WHERE realm_id=$1 AND id=$2', [
    realmId,
    cardId,
    move.to,
  ]);
}
