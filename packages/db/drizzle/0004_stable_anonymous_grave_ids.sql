ALTER TABLE `anonymous_graves`
  ADD COLUMN `id` varchar(64) NULL AFTER `number`;

UPDATE `anonymous_graves`
SET `id` = CONCAT('grave-', `number`)
WHERE `id` IS NULL;

ALTER TABLE `anonymous_graves`
  MODIFY COLUMN `id` varchar(64) NOT NULL,
  ADD UNIQUE KEY `anonymous_graves_id_unique` (`id`);
