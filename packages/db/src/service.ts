import {
  canAddParentChildEdge,
  canAddUnionEdge,
  canEditClan,
  canManageClan,
  canViewEvent,
  canViewMedia,
  checkDataHealth,
  createClanExportBundle,
  findKinshipPath,
  projectSubgraphByRoot,
  redactPersonForMembership,
  resolveKinship,
  validateImportBundle,
  validatePersonDates,
  type Clan,
  type ClanExportBundle,
  type AnonymousGrave,
  type DataHealthIssue,
  type EventType,
  type FamilyEvent,
  type GraphProjection,
  type ImportDryRunSummary,
  type KinshipResult,
  type LivingStatus,
  type MediaAsset,
  type Membership,
  type MembershipStatus,
  type ParentChildEdge,
  type Person,
  type PrivacyLevel,
  type RelationshipType,
  type Revision,
  type Role,
  type UnionEdge,
  type UnionType,
} from '@giapha/domain';
import type { FamilyRepository, UserRecord } from './repository';

export class ServiceError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ServiceError';
  }
}

export interface ActorContext {
  user: UserRecord;
  membership: Membership | null;
}

export interface CreatePersonInput {
  id?: string;
  fullName: string;
  nickname?: string;
  gender: Person['gender'];
  livingStatus: LivingStatus;
  privacyLevel?: PrivacyLevel;
  birthYear?: number;
  deathYear?: number;
  birthDate?: string;
  deathDate?: string;
  birthPlace?: string;
  deathPlace?: string;
  avatarUrl?: string;
  burialAddress?: string;
  burialMapUrl?: string;
  bio?: string;
  generation: number;
  branch: string;
}

export type CreateRelationshipInput =
  | {
      kind: 'parent_child';
      parentId: string;
      childId: string;
      relationshipType: RelationshipType;
    }
  | {
      kind: 'union';
      partnerAId: string;
      partnerBId: string;
      type: UnionType;
      startYear?: number;
      endYear?: number;
    };

export interface CreateEventInput {
  personId: string;
  type: EventType;
  title: string;
  date?: string;
  year?: number;
  place?: string;
  description?: string;
  privacyLevel?: PrivacyLevel;
}

export interface UpdateMembershipInput {
  role: Role;
  status: MembershipStatus;
  allowedBranches?: string[];
}

export class FamilyService {
  constructor(private readonly repo: FamilyRepository) {}

  async ensureMembershipForLogin(clanId: string, user: UserRecord): Promise<Membership> {
    const existing = await this.repo.getMembership(clanId, user.id);
    if (existing) return existing;

    const count = await this.repo.countMemberships(clanId);
    const isFirstMember = count === 0;

    return this.repo.upsertMembership({
      id: `mem-${crypto.randomUUID().slice(0, 12)}`,
      clanId,
      userId: user.id,
      role: isFirstMember ? 'admin' : 'member',
      status: isFirstMember ? 'active' : 'pending',
    });
  }

  private assertActiveMember(actor: ActorContext, clanId: string): Membership {
    if (!actor.membership || actor.membership.clanId !== clanId) {
      throw new ServiceError(403, 'FORBIDDEN_CLAN', 'Bạn không có quyền truy cập dòng họ này.');
    }
    if (actor.membership.status !== 'active') {
      throw new ServiceError(403, 'MEMBERSHIP_PENDING', 'Tài khoản của bạn đang chờ quản trị viên phê duyệt.');
    }
    return actor.membership;
  }

  private assertEditor(actor: ActorContext, clanId: string): Membership {
    const membership = this.assertActiveMember(actor, clanId);
    if (!canEditClan(membership)) {
      throw new ServiceError(403, 'FORBIDDEN_ROLE', 'Bạn cần quyền biên tập viên hoặc quản trị viên để thực hiện thao tác này.');
    }
    return membership;
  }

  private assertAdmin(actor: ActorContext, clanId: string): Membership {
    const membership = this.assertActiveMember(actor, clanId);
    if (!canManageClan(membership)) {
      throw new ServiceError(403, 'FORBIDDEN_ADMIN', 'Chỉ quản trị viên mới có quyền thực hiện thao tác này.');
    }
    return membership;
  }

  async getTree(
    clanId: string,
    actor: ActorContext,
    options: { rootPersonId?: string; generations?: number } = {},
  ): Promise<GraphProjection & { clan: Clan }> {
    const membership = this.assertActiveMember(actor, clanId);
    const clan = await this.repo.getClan(clanId);
    if (!clan) throw new ServiceError(404, 'CLAN_NOT_FOUND', 'Không tìm thấy dòng họ.');

    const [allPeople, parentChild, unions] = await Promise.all([
      this.repo.listPeople(clanId),
      this.repo.listParentChildEdges(clanId),
      this.repo.listUnionEdges(clanId),
    ]);

    const redacted = allPeople.map((person) => redactPersonForMembership(person, membership));
    const rootPersonId = options.rootPersonId ?? clan.rootPersonId ?? redacted[0]?.id ?? '';
    const maxGenerations = Math.max(options.generations ?? allPeople.length, 1);

    const projection = projectSubgraphByRoot(
      rootPersonId,
      redacted,
      parentChild,
      unions,
      maxGenerations,
    );

    return { clan, ...projection };
  }

  async listPeople(
    clanId: string,
    actor: ActorContext,
    filters: {
      query?: string;
      generation?: number;
      branch?: string;
      livingStatus?: LivingStatus;
    } = {},
  ): Promise<Person[]> {
    const membership = this.assertActiveMember(actor, clanId);
    const allPeople = await this.repo.listPeople(clanId);
    const normalizedQuery = filters.query?.trim().toLowerCase() ?? '';

    return allPeople
      .filter((person) => {
        if (filters.generation !== undefined && person.generation !== filters.generation) {
          return false;
        }
        if (filters.branch && filters.branch !== 'all' && person.branch !== filters.branch) {
          return false;
        }
        if (filters.livingStatus && person.livingStatus !== filters.livingStatus) {
          return false;
        }
        if (normalizedQuery) {
          const inName = person.fullName.toLowerCase().includes(normalizedQuery);
          const inNick = person.nickname?.toLowerCase().includes(normalizedQuery) ?? false;
          if (!inName && !inNick) return false;
        }
        return true;
      })
      .map((person) => redactPersonForMembership(person, membership));
  }

  async getPersonDetail(
    clanId: string,
    actor: ActorContext,
    personId: string,
  ): Promise<{
    person: Person;
    parents: Person[];
    children: Person[];
    spouses: Person[];
    events: FamilyEvent[];
    media: MediaAsset[];
  }> {
    const membership = this.assertActiveMember(actor, clanId);
    const [person, allPeople, parentChild, unions, events, media] = await Promise.all([
      this.repo.getPerson(clanId, personId),
      this.repo.listPeople(clanId),
      this.repo.listParentChildEdges(clanId),
      this.repo.listUnionEdges(clanId),
      this.repo.listEvents(clanId, personId),
      this.repo.listMedia(clanId, personId),
    ]);

    if (!person) {
      throw new ServiceError(404, 'PERSON_NOT_FOUND', 'Không tìm thấy thành viên trong dòng họ.');
    }

    const byId = new Map(
      allPeople.map((p) => [p.id, redactPersonForMembership(p, membership)]),
    );

    const parents = parentChild
      .filter((e) => e.childId === personId)
      .map((e) => byId.get(e.parentId))
      .filter((p): p is Person => Boolean(p));

    const children = parentChild
      .filter((e) => e.parentId === personId)
      .map((e) => byId.get(e.childId))
      .filter((p): p is Person => Boolean(p));

    const spouses = unions
      .filter((u) => u.partnerAId === personId || u.partnerBId === personId)
      .map((u) => (u.partnerAId === personId ? byId.get(u.partnerBId) : byId.get(u.partnerAId)))
      .filter((p): p is Person => Boolean(p));

    return {
      person: redactPersonForMembership(person, membership),
      parents,
      children,
      spouses,
      events: events.filter((ev) => canViewEvent(ev, membership)),
      media: media.filter((md) => canViewMedia(md, membership)),
    };
  }

  async createPerson(clanId: string, actor: ActorContext, input: CreatePersonInput): Promise<Person> {
    this.assertEditor(actor, clanId);
    const dateError = validatePersonDates(input);
    if (dateError) {
      throw new ServiceError(400, 'INVALID_DATES', dateError);
    }

    const person: Person = {
      id: input.id ?? `p-${crypto.randomUUID().slice(0, 8)}`,
      clanId,
      fullName: input.fullName.trim(),
      nickname: input.nickname?.trim() || undefined,
      gender: input.gender,
      livingStatus: input.livingStatus,
      privacyLevel:
        input.privacyLevel ?? (input.livingStatus === 'living' ? 'private' : 'members_only'),
      birthYear: input.birthYear,
      deathYear: input.deathYear,
      birthDate: input.birthDate || undefined,
      deathDate: input.deathDate || undefined,
      birthPlace: input.birthPlace?.trim() || undefined,
      deathPlace: input.deathPlace?.trim() || undefined,
      avatarUrl: input.avatarUrl,
      burialAddress: input.burialAddress?.trim() || undefined,
      burialMapUrl: input.burialMapUrl?.trim() || undefined,
      bio: input.bio?.trim() || undefined,
      generation: input.generation,
      branch: input.branch.trim(),
    };

    const created = await this.repo.createPerson(clanId, person);
    await this.repo.createRevision(clanId, {
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      clanId,
      entityType: 'person',
      entityId: created.id,
      action: 'create',
      actorUserId: actor.user.id,
      actorName: actor.user.displayName,
      before: null,
      after: created as unknown as Record<string, unknown>,
      summary: `Thêm thành viên ${created.fullName}`,
      createdAt: new Date().toISOString(),
    });

    return created;
  }

  async updatePerson(
    clanId: string,
    actor: ActorContext,
    personId: string,
    patch: Partial<CreatePersonInput>,
  ): Promise<Person> {
    this.assertEditor(actor, clanId);
    const existing = await this.repo.getPerson(clanId, personId);
    if (!existing) {
      throw new ServiceError(404, 'PERSON_NOT_FOUND', 'Không tìm thấy thành viên cần cập nhật.');
    }

    const merged = { ...existing, ...patch };
    const dateError = validatePersonDates(merged);
    if (dateError) {
      throw new ServiceError(400, 'INVALID_DATES', dateError);
    }

    const updated = await this.repo.updatePerson(clanId, personId, patch);
    if (!updated) {
      throw new ServiceError(404, 'PERSON_NOT_FOUND', 'Không tìm thấy thành viên cần cập nhật.');
    }

    await this.repo.createRevision(clanId, {
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      clanId,
      entityType: 'person',
      entityId: personId,
      action: 'update',
      actorUserId: actor.user.id,
      actorName: actor.user.displayName,
      before: existing as unknown as Record<string, unknown>,
      after: updated as unknown as Record<string, unknown>,
      summary: `Cập nhật hồ sơ ${updated.fullName}`,
      createdAt: new Date().toISOString(),
    });

    return updated;
  }

  async listAnonymousGraves(clanId: string, actor: ActorContext): Promise<AnonymousGrave[]> {
    this.assertActiveMember(actor, clanId);
    return this.repo.listAnonymousGraves(clanId);
  }

  async createAnonymousGrave(
    clanId: string,
    actor: ActorContext,
    input: Pick<AnonymousGrave, 'burialAddress' | 'burialMapUrl'>,
  ): Promise<AnonymousGrave> {
    this.assertEditor(actor, clanId);
    const normalized = {
      burialAddress: input.burialAddress?.trim() || undefined,
      burialMapUrl: input.burialMapUrl?.trim() || undefined,
    };
    if (!normalized.burialAddress && !normalized.burialMapUrl) {
      throw new ServiceError(400, 'INVALID_ANONYMOUS_GRAVE', 'Cần nhập địa chỉ hoặc liên kết Google Maps.');
    }

    const created = await this.repo.createAnonymousGrave(clanId, normalized);
    await this.repo.createRevision(clanId, {
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      clanId,
      entityType: 'anonymous_grave',
      entityId: String(created.number),
      action: 'create',
      actorUserId: actor.user.id,
      actorName: actor.user.displayName,
      before: null,
      after: created as unknown as Record<string, unknown>,
      summary: `Thêm mộ vô danh ${created.number}`,
      createdAt: new Date().toISOString(),
    });
    return created;
  }

  async updateAnonymousGrave(
    clanId: string,
    actor: ActorContext,
    number: number,
    patch: Partial<Pick<AnonymousGrave, 'burialAddress' | 'burialMapUrl'>>,
  ): Promise<AnonymousGrave> {
    this.assertEditor(actor, clanId);
    const existing = (await this.repo.listAnonymousGraves(clanId)).find(
      (grave) => grave.number === number,
    );
    if (!existing) {
      throw new ServiceError(404, 'ANONYMOUS_GRAVE_NOT_FOUND', 'Không tìm thấy mộ vô danh.');
    }

    const normalized = {
      ...(Object.prototype.hasOwnProperty.call(patch, 'burialAddress')
        ? { burialAddress: patch.burialAddress?.trim() || undefined }
        : {}),
      ...(Object.prototype.hasOwnProperty.call(patch, 'burialMapUrl')
        ? { burialMapUrl: patch.burialMapUrl?.trim() || undefined }
        : {}),
    };
    const nextAddress = Object.prototype.hasOwnProperty.call(patch, 'burialAddress')
      ? normalized.burialAddress
      : existing.burialAddress;
    const nextMapUrl = Object.prototype.hasOwnProperty.call(patch, 'burialMapUrl')
      ? normalized.burialMapUrl
      : existing.burialMapUrl;
    if (!nextAddress && !nextMapUrl) {
      throw new ServiceError(400, 'INVALID_ANONYMOUS_GRAVE', 'Mộ cần có địa chỉ hoặc liên kết Google Maps.');
    }

    const updated = await this.repo.updateAnonymousGrave(clanId, number, normalized);
    if (!updated) {
      throw new ServiceError(404, 'ANONYMOUS_GRAVE_NOT_FOUND', 'Không tìm thấy mộ vô danh.');
    }
    await this.repo.createRevision(clanId, {
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      clanId,
      entityType: 'anonymous_grave',
      entityId: String(number),
      action: 'update',
      actorUserId: actor.user.id,
      actorName: actor.user.displayName,
      before: existing as unknown as Record<string, unknown>,
      after: updated as unknown as Record<string, unknown>,
      summary: `Cập nhật mộ vô danh ${number}`,
      createdAt: new Date().toISOString(),
    });
    return updated;
  }

  async deleteAnonymousGrave(
    clanId: string,
    actor: ActorContext,
    number: number,
  ): Promise<void> {
    this.assertEditor(actor, clanId);
    const existing = (await this.repo.listAnonymousGraves(clanId)).find(
      (grave) => grave.number === number,
    );
    if (!existing) {
      throw new ServiceError(404, 'ANONYMOUS_GRAVE_NOT_FOUND', 'Không tìm thấy mộ vô danh.');
    }
    await this.repo.deleteAnonymousGrave(clanId, number);
    await this.repo.createRevision(clanId, {
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      clanId,
      entityType: 'anonymous_grave',
      entityId: String(number),
      action: 'delete',
      actorUserId: actor.user.id,
      actorName: actor.user.displayName,
      before: existing as unknown as Record<string, unknown>,
      after: null,
      summary: `Xóa mộ vô danh ${number}`,
      createdAt: new Date().toISOString(),
    });
  }

  async createRelationship(
    clanId: string,
    actor: ActorContext,
    input: CreateRelationshipInput,
  ): Promise<ParentChildEdge | UnionEdge> {
    this.assertEditor(actor, clanId);
    const [allPeople, parentChild, unions] = await Promise.all([
      this.repo.listPeople(clanId),
      this.repo.listParentChildEdges(clanId),
      this.repo.listUnionEdges(clanId),
    ]);
    const knownIds = new Set(allPeople.map((p) => p.id));

    if (input.kind === 'parent_child') {
      const check = canAddParentChildEdge(input.parentId, input.childId, parentChild, knownIds);
      if (!check.ok) {
        throw new ServiceError(400, check.reason ?? 'INVALID_RELATIONSHIP', check.message ?? 'Quan hệ không hợp lệ.');
      }

      const created = await this.repo.createParentChildEdge(clanId, {
        id: `pc-${crypto.randomUUID().slice(0, 10)}`,
        clanId,
        parentId: input.parentId,
        childId: input.childId,
        relationshipType: input.relationshipType,
      });

      await this.repo.createRevision(clanId, {
        id: `rev-${crypto.randomUUID().slice(0, 12)}`,
        clanId,
        entityType: 'parent_child',
        entityId: created.id,
        action: 'create',
        actorUserId: actor.user.id,
        actorName: actor.user.displayName,
        before: null,
        after: created as unknown as Record<string, unknown>,
        summary: `Thêm quan hệ cha/mẹ – con`,
        createdAt: new Date().toISOString(),
      });

      return created;
    }

    const check = canAddUnionEdge(input.partnerAId, input.partnerBId, unions, knownIds);
    if (!check.ok) {
      throw new ServiceError(400, check.reason ?? 'INVALID_RELATIONSHIP', check.message ?? 'Quan hệ hôn phối không hợp lệ.');
    }

    const created = await this.repo.createUnionEdge(clanId, {
      id: `u-${crypto.randomUUID().slice(0, 10)}`,
      clanId,
      partnerAId: input.partnerAId,
      partnerBId: input.partnerBId,
      type: input.type,
      startYear: input.startYear,
      endYear: input.endYear,
    });

    await this.repo.createRevision(clanId, {
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      clanId,
      entityType: 'union',
      entityId: created.id,
      action: 'create',
      actorUserId: actor.user.id,
      actorName: actor.user.displayName,
      before: null,
      after: created as unknown as Record<string, unknown>,
      summary: `Thêm quan hệ hôn phối`,
      createdAt: new Date().toISOString(),
    });

    return created;
  }

  async deleteRelationship(
    clanId: string,
    actor: ActorContext,
    relationshipId: string,
  ): Promise<{ deleted: boolean; kind: 'parent_child' | 'union' }> {
    this.assertEditor(actor, clanId);

    const deletedPC = await this.repo.deleteParentChildEdge(clanId, relationshipId);
    if (deletedPC) {
      await this.repo.createRevision(clanId, {
        id: `rev-${crypto.randomUUID().slice(0, 12)}`,
        clanId,
        entityType: 'parent_child',
        entityId: relationshipId,
        action: 'delete',
        actorUserId: actor.user.id,
        actorName: actor.user.displayName,
        before: deletedPC as unknown as Record<string, unknown>,
        after: null,
        summary: `Xóa quan hệ cha/mẹ – con`,
        createdAt: new Date().toISOString(),
      });
      return { deleted: true, kind: 'parent_child' };
    }

    const deletedUnion = await this.repo.deleteUnionEdge(clanId, relationshipId);
    if (deletedUnion) {
      await this.repo.createRevision(clanId, {
        id: `rev-${crypto.randomUUID().slice(0, 12)}`,
        clanId,
        entityType: 'union',
        entityId: relationshipId,
        action: 'delete',
        actorUserId: actor.user.id,
        actorName: actor.user.displayName,
        before: deletedUnion as unknown as Record<string, unknown>,
        after: null,
        summary: `Xóa quan hệ hôn phối`,
        createdAt: new Date().toISOString(),
      });
      return { deleted: true, kind: 'union' };
    }

    throw new ServiceError(404, 'RELATIONSHIP_NOT_FOUND', 'Không tìm thấy quan hệ cần xóa.');
  }

  async getKinship(
    clanId: string,
    actor: ActorContext,
    fromId: string,
    toId: string,
  ): Promise<KinshipResult> {
    const membership = this.assertActiveMember(actor, clanId);
    const [allPeople, parentChild, unions] = await Promise.all([
      this.repo.listPeople(clanId),
      this.repo.listParentChildEdges(clanId),
      this.repo.listUnionEdges(clanId),
    ]);

    const peopleMap = new Map(
      allPeople.map((p) => [p.id, redactPersonForMembership(p, membership)]),
    );
    if (!peopleMap.has(fromId) || !peopleMap.has(toId)) {
      throw new ServiceError(404, 'PERSON_NOT_FOUND', 'Không tìm thấy một trong hai thành viên.');
    }

    const path = findKinshipPath(fromId, toId, parentChild, unions);
    return resolveKinship(path, peopleMap);
  }

  async listRevisions(clanId: string, actor: ActorContext, limit = 50): Promise<Revision[]> {
    this.assertAdmin(actor, clanId);
    return this.repo.listRevisions(clanId, limit);
  }

  async createEvent(
    clanId: string,
    actor: ActorContext,
    input: CreateEventInput,
  ): Promise<FamilyEvent> {
    this.assertEditor(actor, clanId);
    const person = await this.repo.getPerson(clanId, input.personId);
    if (!person) {
      throw new ServiceError(404, 'PERSON_NOT_FOUND', 'Không tìm thấy thành viên gắn với sự kiện.');
    }

    const event: FamilyEvent = {
      id: `ev-${crypto.randomUUID().slice(0, 10)}`,
      clanId,
      personId: input.personId,
      type: input.type,
      title: input.title.trim(),
      date: input.date?.trim() || undefined,
      year: input.year,
      place: input.place?.trim() || undefined,
      description: input.description?.trim() || undefined,
      privacyLevel:
        input.privacyLevel ?? (person.livingStatus === 'living' ? 'private' : 'members_only'),
      createdAt: new Date().toISOString(),
    };

    const created = await this.repo.createEvent(clanId, event);
    await this.repo.createRevision(clanId, {
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      clanId,
      entityType: 'event',
      entityId: created.id,
      action: 'create',
      actorUserId: actor.user.id,
      actorName: actor.user.displayName,
      before: null,
      after: created as unknown as Record<string, unknown>,
      summary: `Thêm sự kiện "${created.title}" cho ${person.fullName}`,
      createdAt: new Date().toISOString(),
    });
    return created;
  }

  async updateMembership(
    clanId: string,
    actor: ActorContext,
    targetUserId: string,
    input: UpdateMembershipInput,
  ): Promise<Membership> {
    this.assertAdmin(actor, clanId);
    const existing = await this.repo.getMembership(clanId, targetUserId);
    if (!existing) {
      throw new ServiceError(404, 'MEMBERSHIP_NOT_FOUND', 'Không tìm thấy thành viên trong dòng họ.');
    }
    return this.repo.upsertMembership({
      id: existing.id,
      clanId,
      userId: targetUserId,
      role: input.role,
      status: input.status,
      allowedBranches: input.allowedBranches,
    });
  }

  /**
   * Reverts the most recent reversible revision while preserving data integrity.
   */
  async undoLatestRevision(
    clanId: string,
    actor: ActorContext,
  ): Promise<{ undoneRevisionId: string; undoRevision: Revision }> {
    this.assertAdmin(actor, clanId);
    const revisions = await this.repo.listRevisions(clanId, 30);
    const undoneIds = new Set<string>();
    for (const rev of revisions) {
      if (rev.action === 'undo' && rev.before && typeof rev.before.__undoneRevisionId === 'string') {
        undoneIds.add(rev.before.__undoneRevisionId);
      }
    }
    const target = revisions.find(
      (r) =>
        !undoneIds.has(r.id) &&
        (r.action === 'create' || r.action === 'update' || r.action === 'delete') &&
        (r.entityType === 'person' ||
          r.entityType === 'parent_child' ||
          r.entityType === 'union' ||
          r.entityType === 'anonymous_grave'),
    );

    if (!target) {
      throw new ServiceError(400, 'NO_REVERSIBLE_REVISION', 'Không có thay đổi gần nhất nào có thể hoàn tác.');
    }

    if (target.entityType === 'person') {
      if (target.action === 'create') {
        const [parentChild, unions] = await Promise.all([
          this.repo.listParentChildEdges(clanId),
          this.repo.listUnionEdges(clanId),
        ]);
        const hasRefs =
          parentChild.some((e) => e.parentId === target.entityId || e.childId === target.entityId) ||
          unions.some((u) => u.partnerAId === target.entityId || u.partnerBId === target.entityId);
        if (hasRefs) {
          throw new ServiceError(
            409,
            'UNDO_INTEGRITY_CONFLICT',
            'Không thể hoàn tác việc thêm thành viên vì đang có quan hệ liên kết. Hãy xóa quan hệ trước.',
          );
        }
        await this.repo.deletePerson(clanId, target.entityId);
      } else if (target.action === 'update' && target.before) {
        await this.repo.updatePerson(clanId, target.entityId, target.before as Partial<Person>);
      } else {
        throw new ServiceError(400, 'UNDO_UNSUPPORTED', 'Không đủ dữ liệu before để hoàn tác.');
      }
    } else if (target.entityType === 'parent_child') {
      if (target.action === 'create') {
        await this.repo.deleteParentChildEdge(clanId, target.entityId);
      } else if (target.action === 'delete' && target.before) {
        const edge = target.before as unknown as ParentChildEdge & { id?: string };
        const [allPeople, existingEdges] = await Promise.all([
          this.repo.listPeople(clanId),
          this.repo.listParentChildEdges(clanId),
        ]);
        const check = canAddParentChildEdge(
          edge.parentId,
          edge.childId,
          existingEdges,
          new Set(allPeople.map((p) => p.id)),
        );
        if (!check.ok) {
          throw new ServiceError(
            409,
            'UNDO_INTEGRITY_CONFLICT',
            check.message ?? 'Không thể khôi phục quan hệ vì vi phạm tính toàn vẹn dữ liệu.',
          );
        }
        await this.repo.createParentChildEdge(clanId, {
          ...edge,
          id: edge.id ?? target.entityId,
          clanId,
        });
      } else {
        throw new ServiceError(400, 'UNDO_UNSUPPORTED', 'Không thể hoàn tác thay đổi quan hệ này.');
      }
    } else if (target.entityType === 'union') {
      if (target.action === 'create') {
        await this.repo.deleteUnionEdge(clanId, target.entityId);
      } else if (target.action === 'delete' && target.before) {
        const union = target.before as unknown as UnionEdge;
        const [allPeople, existingUnions] = await Promise.all([
          this.repo.listPeople(clanId),
          this.repo.listUnionEdges(clanId),
        ]);
        const check = canAddUnionEdge(
          union.partnerAId,
          union.partnerBId,
          existingUnions,
          new Set(allPeople.map((p) => p.id)),
        );
        if (!check.ok) {
          throw new ServiceError(
            409,
            'UNDO_INTEGRITY_CONFLICT',
            check.message ?? 'Không thể khôi phục hôn phối vì vi phạm tính toàn vẹn dữ liệu.',
          );
        }
        await this.repo.createUnionEdge(clanId, { ...union, id: union.id ?? target.entityId, clanId });
      } else {
        throw new ServiceError(400, 'UNDO_UNSUPPORTED', 'Không thể hoàn tác thay đổi hôn phối này.');
      }
    } else if (target.entityType === 'anonymous_grave') {
      const number = Number(target.entityId);
      if (!Number.isInteger(number) || number < 1) {
        throw new ServiceError(400, 'UNDO_INVALID_TARGET', 'Số mộ vô danh cần hoàn tác không hợp lệ.');
      }
      if (target.action === 'create') {
        const deleted = await this.repo.deleteAnonymousGrave(clanId, number);
        if (!deleted) {
          throw new ServiceError(409, 'UNDO_INTEGRITY_CONFLICT', 'Không tìm thấy mộ vô danh cần xóa.');
        }
      } else if (target.action === 'update' && target.before) {
        const previous = target.before as unknown as AnonymousGrave;
        const restored = await this.repo.updateAnonymousGrave(clanId, number, {
          burialAddress: previous.burialAddress,
          burialMapUrl: previous.burialMapUrl,
        });
        if (!restored) {
          throw new ServiceError(409, 'UNDO_INTEGRITY_CONFLICT', 'Không tìm thấy mộ vô danh cần khôi phục.');
        }
      } else if (target.action === 'delete' && target.before) {
        const grave = target.before as unknown as AnonymousGrave;
        await this.repo.restoreAnonymousGrave(clanId, grave);
      } else {
        throw new ServiceError(400, 'UNDO_UNSUPPORTED', 'Không đủ dữ liệu để hoàn tác mộ vô danh.');
      }
    }

    const undoRevision = await this.repo.createRevision(clanId, {
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      clanId,
      entityType: target.entityType,
      entityId: target.entityId,
      action: 'undo',
      actorUserId: actor.user.id,
      actorName: actor.user.displayName,
      before: { ...(target.after ?? {}), __undoneRevisionId: target.id },
      after: target.before ?? null,
      summary: `Hoàn tác: ${target.summary ?? `${target.action} ${target.entityType}`}`,
      createdAt: new Date().toISOString(),
    });

    return { undoneRevisionId: target.id, undoRevision };
  }

  async getDataHealth(clanId: string, actor: ActorContext): Promise<DataHealthIssue[]> {
    this.assertEditor(actor, clanId);
    const [allPeople, parentChild, unions] = await Promise.all([
      this.repo.listPeople(clanId),
      this.repo.listParentChildEdges(clanId),
      this.repo.listUnionEdges(clanId),
    ]);
    return checkDataHealth(allPeople, parentChild, unions);
  }

  async exportClan(clanId: string, actor: ActorContext): Promise<ClanExportBundle> {
    this.assertAdmin(actor, clanId);
    const clan = await this.repo.getClan(clanId);
    if (!clan) throw new ServiceError(404, 'CLAN_NOT_FOUND', 'Không tìm thấy dòng họ.');
    const [people, parentChildEdges, unionEdges, events, media, anonymousGraves] = await Promise.all([
      this.repo.listPeople(clanId),
      this.repo.listParentChildEdges(clanId),
      this.repo.listUnionEdges(clanId),
      this.repo.listEvents(clanId),
      this.repo.listMedia(clanId),
      this.repo.listAnonymousGraves(clanId),
    ]);
    return createClanExportBundle({
      clan,
      people,
      parentChildEdges,
      unionEdges,
      events,
      media,
      anonymousGraves,
    });
  }

  async importClan(
    clanId: string,
    actor: ActorContext,
    raw: unknown,
    options: { dryRun?: boolean } = { dryRun: true },
  ): Promise<ImportDryRunSummary & { applied: boolean }> {
    this.assertAdmin(actor, clanId);
    const summary = validateImportBundle(raw);
    if (!summary.valid || options.dryRun) {
      return { ...summary, applied: false };
    }

    const bundle = raw as ClanExportBundle;
    await this.repo.upsertClan({ ...bundle.clan, id: clanId });
    for (const person of bundle.people) {
      const existing = await this.repo.getPerson(clanId, person.id);
      if (existing) {
        await this.repo.updatePerson(clanId, person.id, person);
      } else {
        await this.repo.createPerson(clanId, { ...person, clanId });
      }
    }

    const existingPC = await this.repo.listParentChildEdges(clanId);
    for (const edge of bundle.parentChildEdges) {
      const dup = existingPC.some((e) => e.parentId === edge.parentId && e.childId === edge.childId);
      if (!dup) {
        await this.repo.createParentChildEdge(clanId, {
          ...edge,
          id: edge.id ?? `pc-${edge.parentId}-${edge.childId}`,
          clanId,
        });
      }
    }

    const existingUnions = await this.repo.listUnionEdges(clanId);
    for (const union of bundle.unionEdges) {
      const dup = existingUnions.some(
        (u) =>
          (u.partnerAId === union.partnerAId && u.partnerBId === union.partnerBId) ||
          (u.partnerAId === union.partnerBId && u.partnerBId === union.partnerAId),
      );
      if (!dup) {
        await this.repo.createUnionEdge(clanId, { ...union, clanId });
      }
    }

    const existingGraves = await this.repo.listAnonymousGraves(clanId);
    for (const grave of bundle.anonymousGraves ?? []) {
      const existing = existingGraves.find((item) => item.id === grave.id);
      if (existing) {
        await this.repo.updateAnonymousGrave(clanId, existing.number, {
          burialAddress: grave.burialAddress,
          burialMapUrl: grave.burialMapUrl,
        });
      } else {
        await this.repo.createAnonymousGrave(clanId, {
          id: grave.id,
          burialAddress: grave.burialAddress,
          burialMapUrl: grave.burialMapUrl,
        });
      }
    }

    await this.repo.createRevision(clanId, {
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      clanId,
      entityType: 'clan',
      entityId: clanId,
      action: 'import',
      actorUserId: actor.user.id,
      actorName: actor.user.displayName,
      before: null,
      after: summary.counts as unknown as Record<string, unknown>,
      summary: `Import JSON: ${summary.counts.people} thành viên`,
      createdAt: new Date().toISOString(),
    });

    return { ...summary, applied: true };
  }
}
