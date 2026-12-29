-- Additive initial schema for Gia phả dòng họ Nguyễn (MySQL 8 / TiDB compatible)

CREATE TABLE IF NOT EXISTS `clans` (
  `id` varchar(64) NOT NULL,
  `name` varchar(200) NOT NULL,
  `slug` varchar(120) NOT NULL,
  `description` text,
  `root_person_id` varchar(64),
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `clans_slug_idx` (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `users` (
  `id` varchar(64) NOT NULL,
  `open_id` varchar(191) NOT NULL,
  `display_name` varchar(200) NOT NULL,
  `email` varchar(255),
  `avatar_url` text,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `users_open_id_idx` (`open_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `memberships` (
  `id` varchar(64) NOT NULL,
  `clan_id` varchar(64) NOT NULL,
  `user_id` varchar(64) NOT NULL,
  `role` enum('admin','editor','member') NOT NULL DEFAULT 'member',
  `status` enum('active','pending','revoked') NOT NULL DEFAULT 'pending',
  `allowed_branches` json,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `memberships_clan_user_idx` (`clan_id`, `user_id`),
  KEY `memberships_clan_role_idx` (`clan_id`, `role`),
  CONSTRAINT `fk_memberships_clan` FOREIGN KEY (`clan_id`) REFERENCES `clans` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_memberships_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `people` (
  `id` varchar(64) NOT NULL,
  `clan_id` varchar(64) NOT NULL,
  `full_name` varchar(200) NOT NULL,
  `nickname` varchar(120),
  `gender` enum('male','female','other','unknown') NOT NULL DEFAULT 'unknown',
  `living_status` enum('living','deceased','unknown') NOT NULL DEFAULT 'living',
  `privacy_level` enum('public_clan','members_only','private') NOT NULL DEFAULT 'private',
  `birth_year` int,
  `death_year` int,
  `birth_date` varchar(32),
  `death_date` varchar(32),
  `birth_place` varchar(255),
  `death_place` varchar(255),
  `avatar_url` text,
  `bio` text,
  `generation` int NOT NULL DEFAULT 1,
  `branch` varchar(120) NOT NULL DEFAULT 'Chi trưởng',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `people_clan_idx` (`clan_id`),
  KEY `people_clan_name_idx` (`clan_id`, `full_name`),
  KEY `people_clan_gen_branch_idx` (`clan_id`, `generation`, `branch`),
  KEY `people_clan_status_idx` (`clan_id`, `living_status`),
  CONSTRAINT `fk_people_clan` FOREIGN KEY (`clan_id`) REFERENCES `clans` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `parent_child_edges` (
  `id` varchar(64) NOT NULL,
  `clan_id` varchar(64) NOT NULL,
  `parent_id` varchar(64) NOT NULL,
  `child_id` varchar(64) NOT NULL,
  `relationship_type` enum('biological','adoptive','step') NOT NULL DEFAULT 'biological',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `parent_child_unique_idx` (`clan_id`, `parent_id`, `child_id`),
  KEY `parent_child_clan_parent_idx` (`clan_id`, `parent_id`),
  KEY `parent_child_clan_child_idx` (`clan_id`, `child_id`),
  CONSTRAINT `fk_pc_clan` FOREIGN KEY (`clan_id`) REFERENCES `clans` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pc_parent` FOREIGN KEY (`parent_id`) REFERENCES `people` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pc_child` FOREIGN KEY (`child_id`) REFERENCES `people` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `unions` (
  `id` varchar(64) NOT NULL,
  `clan_id` varchar(64) NOT NULL,
  `partner_a_id` varchar(64) NOT NULL,
  `partner_b_id` varchar(64) NOT NULL,
  `type` enum('marriage','partnership','divorced') NOT NULL DEFAULT 'marriage',
  `start_year` int,
  `end_year` int,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unions_unique_pair_idx` (`clan_id`, `partner_a_id`, `partner_b_id`),
  KEY `unions_clan_idx` (`clan_id`),
  CONSTRAINT `fk_unions_clan` FOREIGN KEY (`clan_id`) REFERENCES `clans` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_unions_a` FOREIGN KEY (`partner_a_id`) REFERENCES `people` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_unions_b` FOREIGN KEY (`partner_b_id`) REFERENCES `people` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `events` (
  `id` varchar(64) NOT NULL,
  `clan_id` varchar(64) NOT NULL,
  `person_id` varchar(64) NOT NULL,
  `type` enum('birth','death','marriage','burial','migration','milestone','other') NOT NULL DEFAULT 'other',
  `title` varchar(200) NOT NULL,
  `date` varchar(32),
  `year` int,
  `place` varchar(255),
  `description` text,
  `privacy_level` enum('public_clan','members_only','private') NOT NULL DEFAULT 'members_only',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `events_clan_person_idx` (`clan_id`, `person_id`),
  KEY `events_clan_privacy_idx` (`clan_id`, `privacy_level`),
  CONSTRAINT `fk_events_clan` FOREIGN KEY (`clan_id`) REFERENCES `clans` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_events_person` FOREIGN KEY (`person_id`) REFERENCES `people` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `media` (
  `id` varchar(64) NOT NULL,
  `clan_id` varchar(64) NOT NULL,
  `person_id` varchar(64),
  `event_id` varchar(64),
  `type` enum('image','document') NOT NULL DEFAULT 'image',
  `url` text NOT NULL,
  `caption` varchar(255),
  `privacy_level` enum('public_clan','members_only','private') NOT NULL DEFAULT 'private',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `media_clan_idx` (`clan_id`),
  KEY `media_clan_person_idx` (`clan_id`, `person_id`),
  CONSTRAINT `fk_media_clan` FOREIGN KEY (`clan_id`) REFERENCES `clans` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_media_person` FOREIGN KEY (`person_id`) REFERENCES `people` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_media_event` FOREIGN KEY (`event_id`) REFERENCES `events` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `revisions` (
  `id` varchar(64) NOT NULL,
  `clan_id` varchar(64) NOT NULL,
  `entity_type` enum('clan','person','parent_child','union','event','media') NOT NULL,
  `entity_id` varchar(64) NOT NULL,
  `action` enum('create','update','delete','import','undo') NOT NULL,
  `actor_user_id` varchar(64) NOT NULL,
  `actor_name` varchar(200),
  `before_json` json,
  `after_json` json,
  `summary` varchar(500),
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `revisions_clan_created_idx` (`clan_id`, `created_at`),
  KEY `revisions_clan_entity_idx` (`clan_id`, `entity_type`, `entity_id`),
  CONSTRAINT `fk_revisions_clan` FOREIGN KEY (`clan_id`) REFERENCES `clans` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `schema_migrations` (
  `version` varchar(120) NOT NULL,
  `applied_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
