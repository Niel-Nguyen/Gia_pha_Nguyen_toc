CREATE TABLE IF NOT EXISTS `anonymous_graves` (
  `number` int NOT NULL AUTO_INCREMENT,
  `clan_id` varchar(64) NOT NULL,
  `burial_address` text,
  `burial_map_url` text,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`number`),
  KEY `anonymous_graves_clan_idx` (`clan_id`, `number`),
  CONSTRAINT `anonymous_graves_clan_id_clans_id_fk`
    FOREIGN KEY (`clan_id`) REFERENCES `clans` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `revisions`
  MODIFY COLUMN `entity_type`
    enum('clan','person','parent_child','union','event','media','anonymous_grave') NOT NULL;
