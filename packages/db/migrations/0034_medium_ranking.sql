-- Ranking by medium: an admin of an older realm can raise characters to the
-- tier their rank within their own medium (Anime, Manga, Manhwa, ...) earns
-- them, or turn that off again. Each change is journaled with the other rarity
-- changes, so a restore can check every character's tier history. The tiers a
-- character was raised to live in its provenance (mediumTier, mediumStanding);
-- no table or realm config changes.
ALTER TABLE tier_adjustments DROP CONSTRAINT tier_adjustments_kind_check;
ALTER TABLE tier_adjustments ADD CONSTRAINT tier_adjustments_kind_check
  CHECK (kind IN ('floors','override','medium'));
ALTER TABLE tier_adjustments DROP CONSTRAINT tier_adjustments_check;
ALTER TABLE tier_adjustments ADD CONSTRAINT tier_adjustments_check CHECK (
  (kind='floors' AND preview_hash IS NOT NULL AND before_floors IS NOT NULL AND after_floors IS NOT NULL
    AND character_id IS NULL AND override_before IS NULL AND override_after IS NULL)
  OR (kind='override' AND character_id IS NOT NULL AND preview_hash IS NULL AND config_change_id IS NULL
    AND before_floors IS NULL AND after_floors IS NULL AND override_before IS DISTINCT FROM override_after)
  OR (kind='medium' AND preview_hash IS NOT NULL AND config_change_id IS NULL
    AND before_floors IS NULL AND after_floors IS NULL AND character_id IS NULL
    AND override_before IS NULL AND override_after IS NULL
    AND jsonb_typeof(result->'enabled')='boolean')
);
