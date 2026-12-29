import { and, desc, eq, or } from 'drizzle-orm';
import type { MySql2Database } from 'drizzle-orm/mysql2';
import type {
  AnonymousGrave,
  Clan,
  FamilyEvent,
  MediaAsset,
  Membership,
  ParentChildEdge,
  Person,
  Revision,
  Role,
  UnionEdge,
} from '@giapha/domain';
import * as schema from './schema';

export interface UserRecord {
  id: string;
  openId: string;
  displayName: string;
  email?: string;
  avatarUrl?: string;
}

export interface FamilyRepository {
  // Users & memberships
  upsertUserByOpenId(input: {
    openId: string;
    displayName: string;
    email?: string;
    avatarUrl?: string;
  }): Promise<UserRecord>;
  getUserByOpenId(openId: string): Promise<UserRecord | null>;
  listMembershipsForUser(userId: string): Promise<Membership[]>;
  getMembership(clanId: string, userId: string): Promise<Membership | null>;
  countMemberships(clanId: string): Promise<number>;
  upsertMembership(input: Omit<Membership, 'createdAt' | 'updatedAt'>): Promise<Membership>;

  // Clans
  listClans(): Promise<Clan[]>;
  getClan(clanId: string): Promise<Clan | null>;
  upsertClan(clan: Clan): Promise<Clan>;

  // People
  listPeople(clanId: string): Promise<Person[]>;
  getPerson(clanId: string, personId: string): Promise<Person | null>;
  createPerson(clanId: string, person: Person): Promise<Person>;
  updatePerson(clanId: string, personId: string, patch: Partial<Person>): Promise<Person | null>;
  deletePerson(clanId: string, personId: string): Promise<boolean>;

  // Anonymous graves
  listAnonymousGraves(clanId: string): Promise<AnonymousGrave[]>;
  createAnonymousGrave(
    clanId: string,
    input: Pick<AnonymousGrave, 'burialAddress' | 'burialMapUrl'> & Partial<Pick<AnonymousGrave, 'id'>>,
  ): Promise<AnonymousGrave>;
  restoreAnonymousGrave(clanId: string, grave: AnonymousGrave): Promise<AnonymousGrave>;
  updateAnonymousGrave(
    clanId: string,
    number: number,
    patch: Partial<Pick<AnonymousGrave, 'burialAddress' | 'burialMapUrl'>>,
  ): Promise<AnonymousGrave | null>;
  deleteAnonymousGrave(clanId: string, number: number): Promise<boolean>;

  // Relationships
  listParentChildEdges(clanId: string): Promise<ParentChildEdge[]>;
  createParentChildEdge(clanId: string, edge: ParentChildEdge & { id: string }): Promise<ParentChildEdge & { id: string }>;
  deleteParentChildEdge(clanId: string, edgeId: string): Promise<(ParentChildEdge & { id: string }) | null>;

  listUnionEdges(clanId: string): Promise<UnionEdge[]>;
  createUnionEdge(clanId: string, edge: UnionEdge): Promise<UnionEdge>;
  deleteUnionEdge(clanId: string, edgeId: string): Promise<UnionEdge | null>;

  // Events & media
  listEvents(clanId: string, personId?: string): Promise<FamilyEvent[]>;
  createEvent(clanId: string, event: FamilyEvent): Promise<FamilyEvent>;
  listMedia(clanId: string, personId?: string): Promise<MediaAsset[]>;

  // Revisions
  listRevisions(clanId: string, limit?: number): Promise<Revision[]>;
  getRevision(clanId: string, revisionId: string): Promise<Revision | null>;
  createRevision(clanId: string, revision: Revision): Promise<Revision>;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

export class MemoryFamilyRepository implements FamilyRepository {
  private users = new Map<string, UserRecord>();
  private clans = new Map<string, Clan>();
  private memberships = new Map<string, Membership>();
  private people = new Map<string, Person>();
  private anonymousGraves = new Map<number, AnonymousGrave>();
  private nextAnonymousGraveNumber = 0;
  private parentChild = new Map<string, ParentChildEdge & { id: string; clanId: string }>();
  private unions = new Map<string, UnionEdge & { clanId: string }>();
  private events = new Map<string, FamilyEvent>();
  private media = new Map<string, MediaAsset>();
  private revisions: Revision[] = [];

  constructor(initial?: {
    clans?: Clan[];
    people?: Person[];
    parentChildEdges?: ParentChildEdge[];
    unionEdges?: UnionEdge[];
    events?: FamilyEvent[];
    media?: MediaAsset[];
    revisions?: Revision[];
    memberships?: Membership[];
    users?: UserRecord[];
    anonymousGraves?: AnonymousGrave[];
  }) {
    for (const u of initial?.users ?? []) this.users.set(u.id, u);
    for (const c of initial?.clans ?? []) this.clans.set(c.id, c);
    for (const m of initial?.memberships ?? []) this.memberships.set(m.id, m);
    for (const p of initial?.people ?? []) this.people.set(p.id, { ...p });
    for (const grave of initial?.anonymousGraves ?? []) {
      this.anonymousGraves.set(grave.number, { ...grave });
      this.nextAnonymousGraveNumber = Math.max(this.nextAnonymousGraveNumber, grave.number);
    }
    for (const pc of initial?.parentChildEdges ?? []) {
      const id = pc.id ?? `pc-${pc.parentId}-${pc.childId}`;
      const clanId = pc.clanId ?? initial?.clans?.[0]?.id ?? 'clan-default';
      this.parentChild.set(id, { ...pc, id, clanId });
    }
    for (const u of initial?.unionEdges ?? []) {
      const clanId = u.clanId ?? initial?.clans?.[0]?.id ?? 'clan-default';
      this.unions.set(u.id, { ...u, clanId });
    }
    for (const ev of initial?.events ?? []) this.events.set(ev.id, { ...ev });
    for (const md of initial?.media ?? []) this.media.set(md.id, { ...md });
    this.revisions = [...(initial?.revisions ?? [])];
  }

  async upsertUserByOpenId(input: {
    openId: string;
    displayName: string;
    email?: string;
    avatarUrl?: string;
  }): Promise<UserRecord> {
    for (const existing of this.users.values()) {
      if (existing.openId === input.openId) {
        const updated: UserRecord = { ...existing, ...input };
        this.users.set(existing.id, updated);
        return updated;
      }
    }
    const created: UserRecord = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      ...input,
    };
    this.users.set(created.id, created);
    return created;
  }

  async getUserByOpenId(openId: string): Promise<UserRecord | null> {
    for (const user of this.users.values()) {
      if (user.openId === openId) return user;
    }
    return null;
  }

  async listMembershipsForUser(userId: string): Promise<Membership[]> {
    return Array.from(this.memberships.values()).filter((m) => m.userId === userId);
  }

  async getMembership(clanId: string, userId: string): Promise<Membership | null> {
    for (const m of this.memberships.values()) {
      if (m.clanId === clanId && m.userId === userId) return m;
    }
    return null;
  }

  async countMemberships(clanId: string): Promise<number> {
    return Array.from(this.memberships.values()).filter((m) => m.clanId === clanId).length;
  }

  async upsertMembership(input: Omit<Membership, 'createdAt' | 'updatedAt'>): Promise<Membership> {
    const now = new Date().toISOString();
    const existing = await this.getMembership(input.clanId, input.userId);
    const saved: Membership = {
      ...input,
      id: existing?.id ?? input.id,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.memberships.set(saved.id, saved);
    return saved;
  }

  async listClans(): Promise<Clan[]> {
    return Array.from(this.clans.values());
  }

  async getClan(clanId: string): Promise<Clan | null> {
    return this.clans.get(clanId) ?? null;
  }

  async upsertClan(clan: Clan): Promise<Clan> {
    this.clans.set(clan.id, { ...clan });
    return { ...clan };
  }

  async listPeople(clanId: string): Promise<Person[]> {
    return Array.from(this.people.values())
      .filter((p) => p.clanId === clanId)
      .map((p) => ({ ...p }));
  }

  async getPerson(clanId: string, personId: string): Promise<Person | null> {
    const person = this.people.get(personId);
    if (!person || person.clanId !== clanId) return null;
    return { ...person };
  }

  async createPerson(clanId: string, person: Person): Promise<Person> {
    const saved: Person = { ...person, clanId };
    this.people.set(saved.id, saved);
    return { ...saved };
  }

  async updatePerson(clanId: string, personId: string, patch: Partial<Person>): Promise<Person | null> {
    const existing = this.people.get(personId);
    if (!existing || existing.clanId !== clanId) return null;
    const updated: Person = { ...existing, ...patch, id: existing.id, clanId };
    this.people.set(personId, updated);
    return { ...updated };
  }

  async deletePerson(clanId: string, personId: string): Promise<boolean> {
    const existing = this.people.get(personId);
    if (!existing || existing.clanId !== clanId) return false;
    this.people.delete(personId);
    for (const [id, edge] of this.parentChild.entries()) {
      if (edge.clanId === clanId && (edge.parentId === personId || edge.childId === personId)) {
        this.parentChild.delete(id);
      }
    }
    for (const [id, union] of this.unions.entries()) {
      if (union.clanId === clanId && (union.partnerAId === personId || union.partnerBId === personId)) {
        this.unions.delete(id);
      }
    }
    return true;
  }

  async listAnonymousGraves(clanId: string): Promise<AnonymousGrave[]> {
    return Array.from(this.anonymousGraves.values())
      .filter((grave) => grave.clanId === clanId)
      .sort((a, b) => a.number - b.number)
      .map((grave) => ({ ...grave }));
  }

  async createAnonymousGrave(
    clanId: string,
    input: Pick<AnonymousGrave, 'burialAddress' | 'burialMapUrl'> & Partial<Pick<AnonymousGrave, 'id'>>,
  ): Promise<AnonymousGrave> {
    this.nextAnonymousGraveNumber += 1;
    const grave: AnonymousGrave = {
      id: input.id ?? `grave-${crypto.randomUUID()}`,
      number: this.nextAnonymousGraveNumber,
      clanId,
      ...input,
      createdAt: new Date().toISOString(),
    };
    this.anonymousGraves.set(grave.number, grave);
    return { ...grave };
  }

  async restoreAnonymousGrave(clanId: string, grave: AnonymousGrave): Promise<AnonymousGrave> {
    if (this.anonymousGraves.has(grave.number)) {
      throw new Error(`Anonymous grave number ${grave.number} is already in use.`);
    }
    if (
      Array.from(this.anonymousGraves.values()).some(
        (item) => item.clanId === clanId && item.id === grave.id,
      )
    ) {
      throw new Error(`Anonymous grave id ${grave.id} is already in use.`);
    }
    const restored = { ...grave, clanId };
    this.anonymousGraves.set(restored.number, restored);
    this.nextAnonymousGraveNumber = Math.max(this.nextAnonymousGraveNumber, restored.number);
    return { ...restored };
  }

  async updateAnonymousGrave(
    clanId: string,
    number: number,
    patch: Partial<Pick<AnonymousGrave, 'burialAddress' | 'burialMapUrl'>>,
  ): Promise<AnonymousGrave | null> {
    const existing = this.anonymousGraves.get(number);
    if (!existing || existing.clanId !== clanId) return null;
    const updated = { ...existing, ...patch };
    this.anonymousGraves.set(number, updated);
    return { ...updated };
  }

  async deleteAnonymousGrave(clanId: string, number: number): Promise<boolean> {
    const existing = this.anonymousGraves.get(number);
    if (!existing || existing.clanId !== clanId) return false;
    this.anonymousGraves.delete(number);
    return true;
  }

  async listParentChildEdges(clanId: string): Promise<ParentChildEdge[]> {
    return Array.from(this.parentChild.values())
      .filter((e) => e.clanId === clanId)
      .map((e) => ({ ...e }));
  }

  async createParentChildEdge(
    clanId: string,
    edge: ParentChildEdge & { id: string },
  ): Promise<ParentChildEdge & { id: string }> {
    const saved = { ...edge, clanId };
    this.parentChild.set(saved.id, saved);
    return { ...saved };
  }

  async deleteParentChildEdge(
    clanId: string,
    edgeId: string,
  ): Promise<(ParentChildEdge & { id: string }) | null> {
    const existing = this.parentChild.get(edgeId);
    if (!existing || existing.clanId !== clanId) return null;
    this.parentChild.delete(edgeId);
    return { ...existing };
  }

  async listUnionEdges(clanId: string): Promise<UnionEdge[]> {
    return Array.from(this.unions.values())
      .filter((u) => u.clanId === clanId)
      .map((u) => ({ ...u }));
  }

  async createUnionEdge(clanId: string, edge: UnionEdge): Promise<UnionEdge> {
    const saved = { ...edge, clanId };
    this.unions.set(saved.id, saved);
    return { ...saved };
  }

  async deleteUnionEdge(clanId: string, edgeId: string): Promise<UnionEdge | null> {
    const existing = this.unions.get(edgeId);
    if (!existing || existing.clanId !== clanId) return null;
    this.unions.delete(edgeId);
    return { ...existing };
  }

  async listEvents(clanId: string, personId?: string): Promise<FamilyEvent[]> {
    return Array.from(this.events.values())
      .filter((ev) => ev.clanId === clanId && (!personId || ev.personId === personId))
      .map((ev) => ({ ...ev }));
  }

  async createEvent(clanId: string, event: FamilyEvent): Promise<FamilyEvent> {
    const saved = { ...event, clanId };
    this.events.set(saved.id, saved);
    return { ...saved };
  }

  async listMedia(clanId: string, personId?: string): Promise<MediaAsset[]> {
    return Array.from(this.media.values())
      .filter((md) => md.clanId === clanId && (!personId || md.personId === personId))
      .map((md) => ({ ...md }));
  }

  async listRevisions(clanId: string, limit = 50): Promise<Revision[]> {
    return this.revisions
      .filter((r) => r.clanId === clanId)
      .reverse()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  async getRevision(clanId: string, revisionId: string): Promise<Revision | null> {
    return this.revisions.find((r) => r.clanId === clanId && r.id === revisionId) ?? null;
  }

  async createRevision(clanId: string, revision: Revision): Promise<Revision> {
    const saved = { ...revision, clanId };
    this.revisions.push(saved);
    return { ...saved };
  }
}

export class MySqlFamilyRepository implements FamilyRepository {
  constructor(private readonly db: MySql2Database<typeof schema>) {}

  async upsertUserByOpenId(input: {
    openId: string;
    displayName: string;
    email?: string;
    avatarUrl?: string;
  }): Promise<UserRecord> {
    const existing = await this.getUserByOpenId(input.openId);
    const id = existing?.id ?? `usr-${crypto.randomUUID().slice(0, 12)}`;
    await this.db
      .insert(schema.users)
      .values({
        id,
        openId: input.openId,
        displayName: input.displayName,
        email: input.email ?? null,
        avatarUrl: input.avatarUrl ?? null,
      })
      .onDuplicateKeyUpdate({
        set: {
          displayName: input.displayName,
          email: input.email ?? null,
          avatarUrl: input.avatarUrl ?? null,
        },
      });
    return { id, ...input };
  }

  async getUserByOpenId(openId: string): Promise<UserRecord | null> {
    const rows = await this.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.openId, openId))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      openId: row.openId,
      displayName: row.displayName,
      email: row.email ?? undefined,
      avatarUrl: row.avatarUrl ?? undefined,
    };
  }

  async listMembershipsForUser(userId: string): Promise<Membership[]> {
    const rows = await this.db
      .select()
      .from(schema.memberships)
      .where(eq(schema.memberships.userId, userId));
    return rows.map((row) => ({
      id: row.id,
      clanId: row.clanId,
      userId: row.userId,
      role: row.role as Role,
      status: row.status,
      allowedBranches: row.allowedBranches ?? undefined,
      createdAt: toIso(row.createdAt),
      updatedAt: toIso(row.updatedAt),
    }));
  }

  async getMembership(clanId: string, userId: string): Promise<Membership | null> {
    const rows = await this.db
      .select()
      .from(schema.memberships)
      .where(and(eq(schema.memberships.clanId, clanId), eq(schema.memberships.userId, userId)))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      clanId: row.clanId,
      userId: row.userId,
      role: row.role as Role,
      status: row.status,
      allowedBranches: row.allowedBranches ?? undefined,
      createdAt: toIso(row.createdAt),
      updatedAt: toIso(row.updatedAt),
    };
  }

  async countMemberships(clanId: string): Promise<number> {
    const rows = await this.db
      .select({ id: schema.memberships.id })
      .from(schema.memberships)
      .where(eq(schema.memberships.clanId, clanId));
    return rows.length;
  }

  async upsertMembership(input: Omit<Membership, 'createdAt' | 'updatedAt'>): Promise<Membership> {
    await this.db
      .insert(schema.memberships)
      .values({
        id: input.id,
        clanId: input.clanId,
        userId: input.userId,
        role: input.role,
        status: input.status,
        allowedBranches: input.allowedBranches ?? null,
      })
      .onDuplicateKeyUpdate({
        set: {
          role: input.role,
          status: input.status,
          allowedBranches: input.allowedBranches ?? null,
        },
      });
    const saved = await this.getMembership(input.clanId, input.userId);
    if (!saved) throw new Error('Failed to load membership after upsert');
    return saved;
  }

  async listClans(): Promise<Clan[]> {
    const rows = await this.db.select().from(schema.clans);
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description ?? undefined,
      rootPersonId: row.rootPersonId ?? undefined,
      createdAt: toIso(row.createdAt),
      updatedAt: toIso(row.updatedAt),
    }));
  }

  async getClan(clanId: string): Promise<Clan | null> {
    const rows = await this.db
      .select()
      .from(schema.clans)
      .where(eq(schema.clans.id, clanId))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description ?? undefined,
      rootPersonId: row.rootPersonId ?? undefined,
      createdAt: toIso(row.createdAt),
      updatedAt: toIso(row.updatedAt),
    };
  }

  async upsertClan(clan: Clan): Promise<Clan> {
    await this.db
      .insert(schema.clans)
      .values({
        id: clan.id,
        name: clan.name,
        slug: clan.slug,
        description: clan.description ?? null,
        rootPersonId: clan.rootPersonId ?? null,
      })
      .onDuplicateKeyUpdate({
        set: {
          name: clan.name,
          description: clan.description ?? null,
          rootPersonId: clan.rootPersonId ?? null,
        },
      });
    return clan;
  }

  private mapPerson(row: typeof schema.people.$inferSelect): Person {
    return {
      id: row.id,
      clanId: row.clanId,
      fullName: row.fullName,
      nickname: row.nickname ?? undefined,
      gender: row.gender,
      livingStatus: row.livingStatus,
      privacyLevel: row.privacyLevel,
      birthYear: row.birthYear ?? undefined,
      deathYear: row.deathYear ?? undefined,
      birthDate: row.birthDate ?? undefined,
      deathDate: row.deathDate ?? undefined,
      birthPlace: row.birthPlace ?? undefined,
      deathPlace: row.deathPlace ?? undefined,
      avatarUrl: row.avatarUrl ?? undefined,
      burialAddress: row.burialAddress ?? undefined,
      burialMapUrl: row.burialMapUrl ?? undefined,
      bio: row.bio ?? undefined,
      generation: row.generation,
      branch: row.branch,
    };
  }

  async listPeople(clanId: string): Promise<Person[]> {
    const rows = await this.db
      .select()
      .from(schema.people)
      .where(eq(schema.people.clanId, clanId));
    return rows.map((row) => this.mapPerson(row));
  }

  async getPerson(clanId: string, personId: string): Promise<Person | null> {
    const rows = await this.db
      .select()
      .from(schema.people)
      .where(and(eq(schema.people.clanId, clanId), eq(schema.people.id, personId)))
      .limit(1);
    return rows[0] ? this.mapPerson(rows[0]) : null;
  }

  async createPerson(clanId: string, person: Person): Promise<Person> {
    await this.db.insert(schema.people).values({
      id: person.id,
      clanId,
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
      burialAddress: person.burialAddress ?? null,
      burialMapUrl: person.burialMapUrl ?? null,
      bio: person.bio ?? null,
      generation: person.generation,
      branch: person.branch,
    });
    return { ...person, clanId };
  }

  async updatePerson(clanId: string, personId: string, patch: Partial<Person>): Promise<Person | null> {
    const existing = await this.getPerson(clanId, personId);
    if (!existing) return null;
    const next: Person = { ...existing, ...patch, id: existing.id, clanId };
    await this.db
      .update(schema.people)
      .set({
        fullName: next.fullName,
        nickname: next.nickname ?? null,
        gender: next.gender,
        livingStatus: next.livingStatus,
        privacyLevel: next.privacyLevel ?? 'private',
        birthYear: next.birthYear ?? null,
        deathYear: next.deathYear ?? null,
        birthDate: next.birthDate ?? null,
        deathDate: next.deathDate ?? null,
        birthPlace: next.birthPlace ?? null,
        deathPlace: next.deathPlace ?? null,
        avatarUrl: next.avatarUrl ?? null,
        burialAddress: next.burialAddress ?? null,
        burialMapUrl: next.burialMapUrl ?? null,
        bio: next.bio ?? null,
        generation: next.generation,
        branch: next.branch,
      })
      .where(and(eq(schema.people.clanId, clanId), eq(schema.people.id, personId)));
    return next;
  }

  async deletePerson(clanId: string, personId: string): Promise<boolean> {
    const existing = await this.getPerson(clanId, personId);
    if (!existing) return false;
    await this.db
      .delete(schema.parentChildEdges)
      .where(
        and(
          eq(schema.parentChildEdges.clanId, clanId),
          or(
            eq(schema.parentChildEdges.parentId, personId),
            eq(schema.parentChildEdges.childId, personId),
          ),
        ),
      );
    await this.db
      .delete(schema.unions)
      .where(
        and(
          eq(schema.unions.clanId, clanId),
          or(
            eq(schema.unions.partnerAId, personId),
            eq(schema.unions.partnerBId, personId),
          ),
        ),
      );
    await this.db
      .delete(schema.people)
      .where(and(eq(schema.people.clanId, clanId), eq(schema.people.id, personId)));
    return true;
  }

  private mapAnonymousGrave(
    row: typeof schema.anonymousGraves.$inferSelect,
  ): AnonymousGrave {
    return {
      id: row.id,
      number: row.number,
      clanId: row.clanId,
      burialAddress: row.burialAddress ?? undefined,
      burialMapUrl: row.burialMapUrl ?? undefined,
      createdAt: toIso(row.createdAt),
    };
  }

  async listAnonymousGraves(clanId: string): Promise<AnonymousGrave[]> {
    const rows = await this.db
      .select()
      .from(schema.anonymousGraves)
      .where(eq(schema.anonymousGraves.clanId, clanId))
      .orderBy(schema.anonymousGraves.number);
    return rows.map((row) => this.mapAnonymousGrave(row));
  }

  async createAnonymousGrave(
    clanId: string,
    input: Pick<AnonymousGrave, 'burialAddress' | 'burialMapUrl'> & Partial<Pick<AnonymousGrave, 'id'>>,
  ): Promise<AnonymousGrave> {
    const inserted = await this.db
      .insert(schema.anonymousGraves)
      .values({
        id: input.id ?? `grave-${crypto.randomUUID()}`,
        clanId,
        burialAddress: input.burialAddress ?? null,
        burialMapUrl: input.burialMapUrl ?? null,
      })
      .$returningId();
    const number = inserted[0]?.number;
    if (number === undefined) {
      throw new Error('MySQL did not return the new anonymous grave number.');
    }

    const rows = await this.db
      .select()
      .from(schema.anonymousGraves)
      .where(and(eq(schema.anonymousGraves.clanId, clanId), eq(schema.anonymousGraves.number, number)))
      .limit(1);
    const row = rows[0];
    if (!row) {
      throw new Error(`Created anonymous grave ${number} could not be reloaded.`);
    }
    return this.mapAnonymousGrave(row);
  }

  async restoreAnonymousGrave(clanId: string, grave: AnonymousGrave): Promise<AnonymousGrave> {
    await this.db.insert(schema.anonymousGraves).values({
      number: grave.number,
      id: grave.id,
      clanId,
      burialAddress: grave.burialAddress ?? null,
      burialMapUrl: grave.burialMapUrl ?? null,
      createdAt: new Date(grave.createdAt),
    });
    return { ...grave, clanId };
  }

  async updateAnonymousGrave(
    clanId: string,
    number: number,
    patch: Partial<Pick<AnonymousGrave, 'burialAddress' | 'burialMapUrl'>>,
  ): Promise<AnonymousGrave | null> {
    const rows = await this.db
      .select()
      .from(schema.anonymousGraves)
      .where(and(eq(schema.anonymousGraves.clanId, clanId), eq(schema.anonymousGraves.number, number)))
      .limit(1);
    const existing = rows[0];
    if (!existing) return null;

    const burialAddress = Object.prototype.hasOwnProperty.call(patch, 'burialAddress')
      ? patch.burialAddress ?? null
      : existing.burialAddress;
    const burialMapUrl = Object.prototype.hasOwnProperty.call(patch, 'burialMapUrl')
      ? patch.burialMapUrl ?? null
      : existing.burialMapUrl;
    await this.db
      .update(schema.anonymousGraves)
      .set({ burialAddress, burialMapUrl })
      .where(and(eq(schema.anonymousGraves.clanId, clanId), eq(schema.anonymousGraves.number, number)));

    return this.mapAnonymousGrave({ ...existing, burialAddress, burialMapUrl });
  }

  async deleteAnonymousGrave(clanId: string, number: number): Promise<boolean> {
    const existing = await this.db
      .select({ number: schema.anonymousGraves.number })
      .from(schema.anonymousGraves)
      .where(and(eq(schema.anonymousGraves.clanId, clanId), eq(schema.anonymousGraves.number, number)))
      .limit(1);
    if (!existing[0]) return false;
    await this.db
      .delete(schema.anonymousGraves)
      .where(and(eq(schema.anonymousGraves.clanId, clanId), eq(schema.anonymousGraves.number, number)));
    return true;
  }

  async listParentChildEdges(clanId: string): Promise<ParentChildEdge[]> {
    const rows = await this.db
      .select()
      .from(schema.parentChildEdges)
      .where(eq(schema.parentChildEdges.clanId, clanId));
    return rows.map((row) => ({
      id: row.id,
      clanId: row.clanId,
      parentId: row.parentId,
      childId: row.childId,
      relationshipType: row.relationshipType,
    }));
  }

  async createParentChildEdge(
    clanId: string,
    edge: ParentChildEdge & { id: string },
  ): Promise<ParentChildEdge & { id: string }> {
    await this.db.insert(schema.parentChildEdges).values({
      id: edge.id,
      clanId,
      parentId: edge.parentId,
      childId: edge.childId,
      relationshipType: edge.relationshipType,
    });
    return { ...edge, clanId };
  }

  async deleteParentChildEdge(
    clanId: string,
    edgeId: string,
  ): Promise<(ParentChildEdge & { id: string }) | null> {
    const rows = await this.db
      .select()
      .from(schema.parentChildEdges)
      .where(and(eq(schema.parentChildEdges.clanId, clanId), eq(schema.parentChildEdges.id, edgeId)))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    await this.db
      .delete(schema.parentChildEdges)
      .where(and(eq(schema.parentChildEdges.clanId, clanId), eq(schema.parentChildEdges.id, edgeId)));
    return {
      id: row.id,
      clanId: row.clanId,
      parentId: row.parentId,
      childId: row.childId,
      relationshipType: row.relationshipType,
    };
  }

  async listUnionEdges(clanId: string): Promise<UnionEdge[]> {
    const rows = await this.db
      .select()
      .from(schema.unions)
      .where(eq(schema.unions.clanId, clanId));
    return rows.map((row) => ({
      id: row.id,
      clanId: row.clanId,
      partnerAId: row.partnerAId,
      partnerBId: row.partnerBId,
      type: row.type,
      startYear: row.startYear ?? undefined,
      endYear: row.endYear ?? undefined,
    }));
  }

  async createUnionEdge(clanId: string, edge: UnionEdge): Promise<UnionEdge> {
    await this.db.insert(schema.unions).values({
      id: edge.id,
      clanId,
      partnerAId: edge.partnerAId,
      partnerBId: edge.partnerBId,
      type: edge.type,
      startYear: edge.startYear ?? null,
      endYear: edge.endYear ?? null,
    });
    return { ...edge, clanId };
  }

  async deleteUnionEdge(clanId: string, edgeId: string): Promise<UnionEdge | null> {
    const rows = await this.db
      .select()
      .from(schema.unions)
      .where(and(eq(schema.unions.clanId, clanId), eq(schema.unions.id, edgeId)))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    await this.db
      .delete(schema.unions)
      .where(and(eq(schema.unions.clanId, clanId), eq(schema.unions.id, edgeId)));
    return {
      id: row.id,
      clanId: row.clanId,
      partnerAId: row.partnerAId,
      partnerBId: row.partnerBId,
      type: row.type,
      startYear: row.startYear ?? undefined,
      endYear: row.endYear ?? undefined,
    };
  }

  async listEvents(clanId: string, personId?: string): Promise<FamilyEvent[]> {
    const whereClause = personId
      ? and(eq(schema.events.clanId, clanId), eq(schema.events.personId, personId))
      : eq(schema.events.clanId, clanId);
    const rows = await this.db.select().from(schema.events).where(whereClause);
    return rows.map((row) => ({
      id: row.id,
      clanId: row.clanId,
      personId: row.personId,
      type: row.type,
      title: row.title,
      date: row.date ?? undefined,
      year: row.year ?? undefined,
      place: row.place ?? undefined,
      description: row.description ?? undefined,
      privacyLevel: row.privacyLevel,
      createdAt: toIso(row.createdAt),
    }));
  }

  async createEvent(clanId: string, event: FamilyEvent): Promise<FamilyEvent> {
    await this.db.insert(schema.events).values({
      id: event.id,
      clanId,
      personId: event.personId,
      type: event.type,
      title: event.title,
      date: event.date ?? null,
      year: event.year ?? null,
      place: event.place ?? null,
      description: event.description ?? null,
      privacyLevel: event.privacyLevel,
    });
    return { ...event, clanId };
  }

  async listMedia(clanId: string, personId?: string): Promise<MediaAsset[]> {
    const whereClause = personId
      ? and(eq(schema.media.clanId, clanId), eq(schema.media.personId, personId))
      : eq(schema.media.clanId, clanId);
    const rows = await this.db.select().from(schema.media).where(whereClause);
    return rows.map((row) => ({
      id: row.id,
      clanId: row.clanId,
      personId: row.personId ?? undefined,
      eventId: row.eventId ?? undefined,
      type: row.type,
      url: row.url,
      caption: row.caption ?? undefined,
      privacyLevel: row.privacyLevel,
      createdAt: toIso(row.createdAt),
    }));
  }

  async listRevisions(clanId: string, limit = 50): Promise<Revision[]> {
    const rows = await this.db
      .select()
      .from(schema.revisions)
      .where(eq(schema.revisions.clanId, clanId))
      .orderBy(desc(schema.revisions.createdAt))
      .limit(limit);
    return rows.map((row) => ({
      id: row.id,
      clanId: row.clanId,
      entityType: row.entityType,
      entityId: row.entityId,
      action: row.action,
      actorUserId: row.actorUserId,
      actorName: row.actorName ?? undefined,
      before: row.beforeJson ?? null,
      after: row.afterJson ?? null,
      summary: row.summary ?? undefined,
      createdAt: toIso(row.createdAt),
    }));
  }

  async getRevision(clanId: string, revisionId: string): Promise<Revision | null> {
    const rows = await this.db
      .select()
      .from(schema.revisions)
      .where(and(eq(schema.revisions.clanId, clanId), eq(schema.revisions.id, revisionId)))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      clanId: row.clanId,
      entityType: row.entityType,
      entityId: row.entityId,
      action: row.action,
      actorUserId: row.actorUserId,
      actorName: row.actorName ?? undefined,
      before: row.beforeJson ?? null,
      after: row.afterJson ?? null,
      summary: row.summary ?? undefined,
      createdAt: toIso(row.createdAt),
    };
  }

  async createRevision(clanId: string, revision: Revision): Promise<Revision> {
    await this.db.insert(schema.revisions).values({
      id: revision.id,
      clanId,
      entityType: revision.entityType,
      entityId: revision.entityId,
      action: revision.action,
      actorUserId: revision.actorUserId,
      actorName: revision.actorName ?? null,
      beforeJson: revision.before ?? null,
      afterJson: revision.after ?? null,
      summary: revision.summary ?? null,
    });
    return { ...revision, clanId };
  }
}
