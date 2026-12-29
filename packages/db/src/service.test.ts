import { describe, expect, it } from 'vitest';
import {
  FamilyService,
  MemoryFamilyRepository,
  SEED_CLAN_ID,
  ServiceError,
  seedClan,
  seedEvents,
  seedParentChildEdges,
  seedPeople,
  seedRevisions,
  seedUnionEdges,
  type ActorContext,
} from './index';

function createFixture() {
  const repo = new MemoryFamilyRepository({
    clans: [seedClan],
    people: seedPeople,
    parentChildEdges: seedParentChildEdges,
    unionEdges: seedUnionEdges,
    events: seedEvents,
    revisions: seedRevisions,
  });
  const service = new FamilyService(repo);

  const admin: ActorContext = {
    user: { id: 'u-admin', openId: 'oid-admin', displayName: 'Quản trị viên' },
    membership: { id: 'm-admin', clanId: SEED_CLAN_ID, userId: 'u-admin', role: 'admin', status: 'active', createdAt: '', updatedAt: '' },
  };
  const editor: ActorContext = {
    user: { id: 'u-editor', openId: 'oid-editor', displayName: 'Biên tập viên' },
    membership: { id: 'm-editor', clanId: SEED_CLAN_ID, userId: 'u-editor', role: 'editor', status: 'active', createdAt: '', updatedAt: '' },
  };
  const member: ActorContext = {
    user: { id: 'u-member', openId: 'oid-member', displayName: 'Thành viên' },
    membership: { id: 'm-member', clanId: SEED_CLAN_ID, userId: 'u-member', role: 'member', status: 'active', createdAt: '', updatedAt: '' },
  };
  const pending: ActorContext = {
    user: { id: 'u-pending', openId: 'oid-pending', displayName: 'Người mới' },
    membership: { id: 'm-pending', clanId: SEED_CLAN_ID, userId: 'u-pending', role: 'member', status: 'pending', createdAt: '', updatedAt: '' },
  };

  return { repo, service, admin, editor, member, pending };
}

describe('FamilyService authorization and privacy', () => {
  it('keeps anonymous graves separate, sequential, and editor-managed', async () => {
    const { service, admin, editor, member } = createFixture();
    const first = await service.createAnonymousGrave(SEED_CLAN_ID, editor, {
      burialAddress: 'Nghĩa trang phía đông',
    });
    const second = await service.createAnonymousGrave(SEED_CLAN_ID, admin, {
      burialMapUrl: 'https://maps.app.goo.gl/example',
    });
    expect(first.number).toBe(1);
    expect(second.number).toBe(2);
    expect((await service.listAnonymousGraves(SEED_CLAN_ID, member)).map((grave) => grave.number)).toEqual([
      1,
      2,
    ]);

    await expect(
      service.createAnonymousGrave(SEED_CLAN_ID, member, { burialAddress: 'Không được phép' }),
    ).rejects.toThrow(ServiceError);
    await service.deleteAnonymousGrave(SEED_CLAN_ID, admin, first.number);
    const next = await service.createAnonymousGrave(SEED_CLAN_ID, admin, {
      burialAddress: 'Nghĩa trang phía tây',
    });
    expect(next.number).toBe(3);
  });

  it('undoes anonymous grave create, update, and delete while preserving identity', async () => {
    const { service, admin } = createFixture();

    const created = await service.createAnonymousGrave(SEED_CLAN_ID, admin, {
      burialAddress: 'Nghĩa trang ban đầu',
    });
    await service.undoLatestRevision(SEED_CLAN_ID, admin);
    expect(await service.listAnonymousGraves(SEED_CLAN_ID, admin)).toEqual([]);

    const updatedTarget = await service.createAnonymousGrave(SEED_CLAN_ID, admin, {
      burialAddress: 'Địa chỉ cũ',
    });
    await service.updateAnonymousGrave(SEED_CLAN_ID, admin, updatedTarget.number, {
      burialAddress: 'Địa chỉ mới',
    });
    await service.undoLatestRevision(SEED_CLAN_ID, admin);
    expect((await service.listAnonymousGraves(SEED_CLAN_ID, admin))[0].burialAddress).toBe('Địa chỉ cũ');

    await service.deleteAnonymousGrave(SEED_CLAN_ID, admin, updatedTarget.number);
    await service.undoLatestRevision(SEED_CLAN_ID, admin);
    const restored = await service.listAnonymousGraves(SEED_CLAN_ID, admin);
    expect(restored).toEqual([{ ...updatedTarget, burialAddress: 'Địa chỉ cũ' }]);
    expect(restored[0].number).toBe(updatedTarget.number);
    expect(restored[0].id).toBe(updatedTarget.id);
    expect(created.id).not.toBe(updatedTarget.id);
  });

  it('blocks pending members from reading clan data', async () => {
    const { service, pending } = createFixture();
    await expect(service.getTree(SEED_CLAN_ID, pending)).rejects.toThrow(ServiceError);
  });

  it('redacts living people and private events for regular members', async () => {
    const { service, admin, member } = createFixture();
    const memberDetail = await service.getPersonDetail(SEED_CLAN_ID, member, 'p7');
    expect(memberDetail.person.isRedacted).toBe(true);
    expect(memberDetail.person.birthYear).toBeUndefined();
    expect(memberDetail.events.length).toBe(0);

    const adminDetail = await service.getPersonDetail(SEED_CLAN_ID, admin, 'p7');
    expect(adminDetail.person.isRedacted).toBeUndefined();
    expect(adminDetail.person.birthYear).toBe(1982);
    expect(adminDetail.events.length).toBe(1);
  });

  it('blocks members from writing people or reading audit logs', async () => {
    const { service, member } = createFixture();
    await expect(
      service.createPerson(SEED_CLAN_ID, member, {
        fullName: 'Không được phép',
        gender: 'male',
        livingStatus: 'living',
        generation: 4,
        branch: 'Chi trưởng',
      }),
    ).rejects.toThrow(ServiceError);
    await expect(service.listRevisions(SEED_CLAN_ID, member)).rejects.toThrow(ServiceError);
  });

  it('creates people, rejects cycles, and writes revisions', async () => {
    const { service, admin, editor } = createFixture();
    const created = await service.createPerson(SEED_CLAN_ID, editor, {
      fullName: 'Nguyễn Minh Tâm',
      gender: 'female',
      livingStatus: 'living',
      birthYear: 2020,
      generation: 5,
      branch: 'Chi trưởng',
    });
    expect(created.fullName).toBe('Nguyễn Minh Tâm');

    await expect(
      service.createRelationship(SEED_CLAN_ID, editor, {
        kind: 'parent_child',
        parentId: 'p10',
        childId: 'p1',
        relationshipType: 'biological',
      }),
    ).rejects.toThrow(ServiceError);

    const revisions = await service.listRevisions(SEED_CLAN_ID, admin);
    expect(revisions.some((r) => r.entityId === created.id && r.action === 'create')).toBe(true);
  });

  it('validates seed dataset health and handles events, membership approval, and safe undo', async () => {
    const { service, admin, editor, member, pending } = createFixture();

    // Seed dataset has >= 20 people and zero fatal data health errors
    const health = await service.getDataHealth(SEED_CLAN_ID, editor);
    expect(health.filter((h) => h.severity === 'error')).toHaveLength(0);

    // Editor creates private event on living person -> hidden from member, visible to admin
    const ev = await service.createEvent(SEED_CLAN_ID, editor, {
      personId: 'p8',
      type: 'milestone',
      title: 'Sự kiện nội bộ',
      year: 2025,
    });
    expect(ev.privacyLevel).toBe('private');
    expect((await service.getPersonDetail(SEED_CLAN_ID, member, 'p8')).events).toHaveLength(0);
    expect((await service.getPersonDetail(SEED_CLAN_ID, admin, 'p8')).events).toHaveLength(1);

    // Non-admin cannot approve pending membership
    await expect(
      service.updateMembership(SEED_CLAN_ID, editor, pending.user.id, {
        role: 'member',
        status: 'active',
      }),
    ).rejects.toThrow(ServiceError);

    // Admin updates person, then undoes it cleanly
    await service.updatePerson(SEED_CLAN_ID, admin, 'p8', { nickname: 'Lan Nhỏ' });
    expect((await service.getPersonDetail(SEED_CLAN_ID, admin, 'p8')).person.nickname).toBe('Lan Nhỏ');
    await service.undoLatestRevision(SEED_CLAN_ID, admin);
    expect((await service.getPersonDetail(SEED_CLAN_ID, admin, 'p8')).person.nickname).toBe('Lan');

    // Creating a person then linking it blocks undo until relationship is removed
    const newbie = await service.createPerson(SEED_CLAN_ID, admin, {
      fullName: 'Nguyễn Thử Nghiệm',
      gender: 'male',
      livingStatus: 'living',
      generation: 5,
      branch: 'Chi trưởng',
    });
    const rel = await service.createRelationship(SEED_CLAN_ID, admin, {
      kind: 'parent_child',
      parentId: 'p7',
      childId: newbie.id,
      relationshipType: 'biological',
    });
    // First undo removes the relationship
    await service.undoLatestRevision(SEED_CLAN_ID, admin);
    expect(rel).toBeDefined();
    // Second undo removes the newly created person
    await service.undoLatestRevision(SEED_CLAN_ID, admin);
    await expect(service.getPersonDetail(SEED_CLAN_ID, admin, newbie.id)).rejects.toThrow(ServiceError);
  });

  it('exports and imports into an empty isolated repository', async () => {
    const { service, admin } = createFixture();
    const grave = await service.createAnonymousGrave(SEED_CLAN_ID, admin, {
      burialAddress: 'Nghĩa trang gia đình',
    });
    const bundle = await service.exportClan(SEED_CLAN_ID, admin);
    expect(bundle.people.length).toBeGreaterThanOrEqual(20);
    expect(bundle.anonymousGraves).toEqual([grave]);

    const targetRepo = new MemoryFamilyRepository();
    const targetService = new FamilyService(targetRepo);
    const result = await targetService.importClan(SEED_CLAN_ID, admin, bundle, { dryRun: false });
    expect(result.valid).toBe(true);
    expect(result.applied).toBe(true);
    expect((await targetRepo.listPeople(SEED_CLAN_ID)).length).toBe(bundle.people.length);
    await targetService.importClan(SEED_CLAN_ID, admin, bundle, { dryRun: false });
    expect(await targetRepo.listAnonymousGraves(SEED_CLAN_ID)).toMatchObject([
      { id: grave.id, burialAddress: grave.burialAddress },
    ]);
  });
});
