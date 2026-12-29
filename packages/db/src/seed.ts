import mysql from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import {
  clans,
  events,
  parentChildEdges,
  people,
  revisions,
  unions,
} from './schema';
import {
  seedClan,
  seedEvents,
  seedParentChildEdges,
  seedPeople,
  seedRevisions,
  seedUnionEdges,
} from './seed-data';
import { validatePersonDates, checkDataHealth } from '@giapha/domain';

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('[seed] Missing DATABASE_URL environment variable.');
    process.exit(1);
  }

  // Validate seed data through the exact same domain validators as user input
  for (const person of seedPeople) {
    const err = validatePersonDates(person);
    if (err) {
      throw new Error(`Invalid seed person ${person.id}: ${err}`);
    }
  }
  const healthErrors = checkDataHealth(seedPeople, seedParentChildEdges, seedUnionEdges).filter(
    (issue) => issue.severity === 'error',
  );
  if (healthErrors.length > 0) {
    throw new Error(`Seed data failed graph health validation: ${healthErrors.map((e) => e.message).join('; ')}`);
  }

  console.log('[seed] Connecting to MySQL database...');
  const pool = mysql.createPool({ uri: databaseUrl, connectionLimit: 2 });
  const db = drizzle(pool);

  try {
    await db
      .insert(clans)
      .values({
        id: seedClan.id,
        name: seedClan.name,
        slug: seedClan.slug,
        description: seedClan.description ?? null,
        rootPersonId: seedClan.rootPersonId ?? null,
      })
      .onDuplicateKeyUpdate({
        set: {
          name: seedClan.name,
          description: seedClan.description ?? null,
          rootPersonId: seedClan.rootPersonId ?? null,
        },
      });

    for (const person of seedPeople) {
      await db
        .insert(people)
        .values({
          id: person.id,
          clanId: seedClan.id,
          fullName: person.fullName,
          nickname: person.nickname ?? null,
          gender: person.gender,
          livingStatus: person.livingStatus,
          privacyLevel: person.privacyLevel ?? 'private',
          birthYear: person.birthYear ?? null,
          deathYear: person.deathYear ?? null,
          birthDate: person.birthDate ?? null,
          deathDate: person.deathDate ?? null,
          birthPlace: person.birthPlace ?? null,
          deathPlace: person.deathPlace ?? null,
          avatarUrl: person.avatarUrl ?? null,
          bio: person.bio ?? null,
          generation: person.generation,
          branch: person.branch,
        })
        .onDuplicateKeyUpdate({
          set: {
            fullName: person.fullName,
            nickname: person.nickname ?? null,
            gender: person.gender,
            livingStatus: person.livingStatus,
            privacyLevel: person.privacyLevel ?? 'private',
            birthYear: person.birthYear ?? null,
            deathYear: person.deathYear ?? null,
            birthPlace: person.birthPlace ?? null,
            deathPlace: person.deathPlace ?? null,
            bio: person.bio ?? null,
            generation: person.generation,
            branch: person.branch,
          },
        });
    }

    for (const edge of seedParentChildEdges) {
      const id = edge.id ?? `pc-${edge.parentId}-${edge.childId}`;
      await db
        .insert(parentChildEdges)
        .values({
          id,
          clanId: seedClan.id,
          parentId: edge.parentId,
          childId: edge.childId,
          relationshipType: edge.relationshipType,
        })
        .onDuplicateKeyUpdate({
          set: { relationshipType: edge.relationshipType },
        });
    }

    for (const union of seedUnionEdges) {
      await db
        .insert(unions)
        .values({
          id: union.id,
          clanId: seedClan.id,
          partnerAId: union.partnerAId,
          partnerBId: union.partnerBId,
          type: union.type,
          startYear: union.startYear ?? null,
          endYear: union.endYear ?? null,
        })
        .onDuplicateKeyUpdate({
          set: {
            type: union.type,
            startYear: union.startYear ?? null,
            endYear: union.endYear ?? null,
          },
        });
    }

    for (const event of seedEvents) {
      await db
        .insert(events)
        .values({
          id: event.id,
          clanId: seedClan.id,
          personId: event.personId,
          type: event.type,
          title: event.title,
          date: event.date ?? null,
          year: event.year ?? null,
          place: event.place ?? null,
          description: event.description ?? null,
          privacyLevel: event.privacyLevel,
        })
        .onDuplicateKeyUpdate({
          set: {
            title: event.title,
            description: event.description ?? null,
            privacyLevel: event.privacyLevel,
          },
        });
    }

    for (const rev of seedRevisions) {
      await db
        .insert(revisions)
        .values({
          id: rev.id,
          clanId: seedClan.id,
          entityType: rev.entityType,
          entityId: rev.entityId,
          action: rev.action,
          actorUserId: rev.actorUserId,
          actorName: rev.actorName ?? null,
          beforeJson: rev.before ?? null,
          afterJson: rev.after ?? null,
          summary: rev.summary ?? null,
        })
        .onDuplicateKeyUpdate({
          set: { summary: rev.summary ?? null },
        });
    }

    console.log(
      `[seed] Seeded clan "${seedClan.slug}" idempotently: ${seedPeople.length} people, ${seedParentChildEdges.length} parent-child edges, ${seedUnionEdges.length} unions.`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown seed error';
  console.error(`[seed] Failed: ${message}`);
  process.exit(1);
});
