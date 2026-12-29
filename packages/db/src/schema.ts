import {
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/mysql-core';

export const clans = mysqlTable(
  'clans',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    name: varchar('name', { length: 200 }).notNull(),
    slug: varchar('slug', { length: 120 }).notNull(),
    description: text('description'),
    rootPersonId: varchar('root_person_id', { length: 64 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [uniqueIndex('clans_slug_idx').on(table.slug)],
);

export const users = mysqlTable(
  'users',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    openId: varchar('open_id', { length: 191 }).notNull(),
    displayName: varchar('display_name', { length: 200 }).notNull(),
    email: varchar('email', { length: 255 }),
    avatarUrl: text('avatar_url'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [uniqueIndex('users_open_id_idx').on(table.openId)],
);

export const memberships = mysqlTable(
  'memberships',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    clanId: varchar('clan_id', { length: 64 })
      .notNull()
      .references(() => clans.id, { onDelete: 'cascade' }),
    userId: varchar('user_id', { length: 64 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: mysqlEnum('role', ['admin', 'editor', 'member']).notNull().default('member'),
    status: mysqlEnum('status', ['active', 'pending', 'revoked']).notNull().default('pending'),
    allowedBranches: json('allowed_branches').$type<string[]>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex('memberships_clan_user_idx').on(table.clanId, table.userId),
    index('memberships_clan_role_idx').on(table.clanId, table.role),
  ],
);

export const people = mysqlTable(
  'people',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    clanId: varchar('clan_id', { length: 64 })
      .notNull()
      .references(() => clans.id, { onDelete: 'cascade' }),
    fullName: varchar('full_name', { length: 200 }).notNull(),
    nickname: varchar('nickname', { length: 120 }),
    gender: mysqlEnum('gender', ['male', 'female', 'other', 'unknown']).notNull().default('unknown'),
    livingStatus: mysqlEnum('living_status', ['living', 'deceased', 'unknown'])
      .notNull()
      .default('living'),
    privacyLevel: mysqlEnum('privacy_level', ['public_clan', 'members_only', 'private'])
      .notNull()
      .default('private'),
    birthYear: int('birth_year'),
    deathYear: int('death_year'),
    birthDate: varchar('birth_date', { length: 32 }),
    deathDate: varchar('death_date', { length: 32 }),
    birthPlace: varchar('birth_place', { length: 255 }),
    deathPlace: varchar('death_place', { length: 255 }),
    avatarUrl: text('avatar_url'),
    burialAddress: text('burial_address'),
    burialMapUrl: text('burial_map_url'),
    bio: text('bio'),
    generation: int('generation').notNull().default(1),
    branch: varchar('branch', { length: 120 }).notNull().default('Chi trưởng'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('people_clan_idx').on(table.clanId),
    index('people_clan_name_idx').on(table.clanId, table.fullName),
    index('people_clan_gen_branch_idx').on(table.clanId, table.generation, table.branch),
    index('people_clan_status_idx').on(table.clanId, table.livingStatus),
  ],
);

export const parentChildEdges = mysqlTable(
  'parent_child_edges',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    clanId: varchar('clan_id', { length: 64 })
      .notNull()
      .references(() => clans.id, { onDelete: 'cascade' }),
    parentId: varchar('parent_id', { length: 64 })
      .notNull()
      .references(() => people.id, { onDelete: 'cascade' }),
    childId: varchar('child_id', { length: 64 })
      .notNull()
      .references(() => people.id, { onDelete: 'cascade' }),
    relationshipType: mysqlEnum('relationship_type', ['biological', 'adoptive', 'step'])
      .notNull()
      .default('biological'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('parent_child_unique_idx').on(table.clanId, table.parentId, table.childId),
    index('parent_child_clan_parent_idx').on(table.clanId, table.parentId),
    index('parent_child_clan_child_idx').on(table.clanId, table.childId),
  ],
);

export const unions = mysqlTable(
  'unions',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    clanId: varchar('clan_id', { length: 64 })
      .notNull()
      .references(() => clans.id, { onDelete: 'cascade' }),
    partnerAId: varchar('partner_a_id', { length: 64 })
      .notNull()
      .references(() => people.id, { onDelete: 'cascade' }),
    partnerBId: varchar('partner_b_id', { length: 64 })
      .notNull()
      .references(() => people.id, { onDelete: 'cascade' }),
    type: mysqlEnum('type', ['marriage', 'partnership', 'divorced']).notNull().default('marriage'),
    startYear: int('start_year'),
    endYear: int('end_year'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('unions_unique_pair_idx').on(table.clanId, table.partnerAId, table.partnerBId),
    index('unions_clan_idx').on(table.clanId),
  ],
);

export const events = mysqlTable(
  'events',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    clanId: varchar('clan_id', { length: 64 })
      .notNull()
      .references(() => clans.id, { onDelete: 'cascade' }),
    personId: varchar('person_id', { length: 64 })
      .notNull()
      .references(() => people.id, { onDelete: 'cascade' }),
    type: mysqlEnum('type', [
      'birth',
      'death',
      'marriage',
      'burial',
      'migration',
      'milestone',
      'other',
    ])
      .notNull()
      .default('other'),
    title: varchar('title', { length: 200 }).notNull(),
    date: varchar('date', { length: 32 }),
    year: int('year'),
    place: varchar('place', { length: 255 }),
    description: text('description'),
    privacyLevel: mysqlEnum('privacy_level', ['public_clan', 'members_only', 'private'])
      .notNull()
      .default('members_only'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('events_clan_person_idx').on(table.clanId, table.personId),
    index('events_clan_privacy_idx').on(table.clanId, table.privacyLevel),
  ],
);

export const media = mysqlTable(
  'media',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    clanId: varchar('clan_id', { length: 64 })
      .notNull()
      .references(() => clans.id, { onDelete: 'cascade' }),
    personId: varchar('person_id', { length: 64 }).references(() => people.id, {
      onDelete: 'set null',
    }),
    eventId: varchar('event_id', { length: 64 }).references(() => events.id, {
      onDelete: 'set null',
    }),
    type: mysqlEnum('type', ['image', 'document']).notNull().default('image'),
    url: text('url').notNull(),
    caption: varchar('caption', { length: 255 }),
    privacyLevel: mysqlEnum('privacy_level', ['public_clan', 'members_only', 'private'])
      .notNull()
      .default('private'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('media_clan_idx').on(table.clanId),
    index('media_clan_person_idx').on(table.clanId, table.personId),
  ],
);

export const anonymousGraves = mysqlTable(
  'anonymous_graves',
  {
    number: int('number').autoincrement().primaryKey(),
    id: varchar('id', { length: 64 }).notNull(),
    clanId: varchar('clan_id', { length: 64 })
      .notNull()
      .references(() => clans.id, { onDelete: 'cascade' }),
    burialAddress: text('burial_address'),
    burialMapUrl: text('burial_map_url'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('anonymous_graves_clan_id_unique').on(table.clanId, table.id),
    index('anonymous_graves_clan_idx').on(table.clanId, table.number),
  ],
);

export const revisions = mysqlTable(
  'revisions',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    clanId: varchar('clan_id', { length: 64 })
      .notNull()
      .references(() => clans.id, { onDelete: 'cascade' }),
    entityType: mysqlEnum('entity_type', [
      'clan',
      'person',
      'parent_child',
      'union',
      'event',
      'media',
      'anonymous_grave',
    ]).notNull(),
    entityId: varchar('entity_id', { length: 64 }).notNull(),
    action: mysqlEnum('action', ['create', 'update', 'delete', 'import', 'undo']).notNull(),
    actorUserId: varchar('actor_user_id', { length: 64 }).notNull(),
    actorName: varchar('actor_name', { length: 200 }),
    beforeJson: json('before_json').$type<Record<string, unknown> | null>(),
    afterJson: json('after_json').$type<Record<string, unknown> | null>(),
    summary: varchar('summary', { length: 500 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('revisions_clan_created_idx').on(table.clanId, table.createdAt),
    index('revisions_clan_entity_idx').on(table.clanId, table.entityType, table.entityId),
  ],
);
