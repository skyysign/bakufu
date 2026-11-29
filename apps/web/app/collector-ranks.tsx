'use client';
import { useState } from 'react';
import { defaultCollectorRanks, type CollectorRanksConfig } from '@card-engine/config';

/** Settings fields for the collector rank ladder (`config.ranks`). */
export function CollectorRankFields({
  value,
  prefix,
  onChanged,
}: {
  value: CollectorRanksConfig;
  prefix: string;
  onChanged?: () => void;
}) {
  const [enabled, setEnabled] = useState(value.enabled),
    [levels, setLevels] = useState(JSON.stringify(value.levels, null, 2));
  return (
    <fieldset className="reward-settings">
      <legend>Collector ranks</legend>
      <label className="check-label">
        <input
          type="checkbox"
          name="collectorRanksEnabled"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        Enable gem-purchased collector ranks
      </label>
      <p className="small quiet">
        Separate from XP levels. Names, gem costs and cumulative benefits are configurable; ranks
        never change rarity odds.
      </p>
      <button
        type="button"
        className="secondary"
        onClick={() => {
          setEnabled(true);
          setLevels(JSON.stringify(defaultCollectorRanks.levels, null, 2));
          onChanged?.();
        }}
      >
        Use default metal rank ladder
      </button>
      <label htmlFor={`${prefix}-collectorRanks`}>Rank ladder (JSON)</label>
      <textarea
        id={`${prefix}-collectorRanks`}
        name="collectorRankLevels"
        rows={8}
        value={levels}
        onChange={(event) => setLevels(event.target.value)}
        spellCheck={false}
      />
      <p className="small quiet">
        Each row has name, cost, packDiscount, recycleBonus, wishlistSlots and
        cooldownReductionSeconds. Benefits are total values at that rank and must not decrease.
      </p>
    </fieldset>
  );
}
export function readCollectorRanks(form: FormData) {
  let levels: unknown;
  try {
    levels = JSON.parse(String(form.get('collectorRankLevels') ?? '[]'));
  } catch {
    throw new Error('Enter a valid JSON rank ladder.');
  }
  return { enabled: form.get('collectorRanksEnabled') === 'on', levels };
}
