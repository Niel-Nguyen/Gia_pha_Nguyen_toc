ALTER TABLE `anonymous_graves`
  DROP INDEX `anonymous_graves_id_unique`,
  ADD UNIQUE KEY `anonymous_graves_clan_id_unique` (`clan_id`, `id`);
