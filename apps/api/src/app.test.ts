import { describe, expect, it } from 'vitest';
import {
  MemoryFamilyRepository,
  SEED_CLAN_ID,
  seedClan,
  seedEvents,
  seedParentChildEdges,
  seedPeople,
  seedRevisions,
  seedUnionEdges,
} from '@giapha/db';
import { buildApp } from './app';
import { SESSION_COOKIE_NAME, signSessionJwt } from './auth';

const TEST_SECRET = 'unit-test-only-jwt-secret-key';

function createTestApp() {
  const repo = new MemoryFamilyRepository({
    clans: [seedClan],
    people: seedPeople,
    parentChildEdges: seedParentChildEdges,
    unionEdges: seedUnionEdges,
    events: seedEvents,
    revisions: seedRevisions,
  });
  const app = buildApp({ repo, jwtSecret: TEST_SECRET, defaultClanId: SEED_CLAN_ID, logger: false });
  return { app, repo };
}

function cookieFor(openId: string, name: string): string {
  const token = signSessionJwt({ openId, name }, TEST_SECRET);
  return `${SESSION_COOKIE_NAME}=${token}`;
}

describe('Gia phả API', () => {
  it('accepts and persists a resized avatar image data URL', async () => {
    const { app } = createTestApp();
    const adminCookie = cookieFor('oid-avatar', 'Quản trị viên ảnh');
    await app.inject({
      method: 'GET',
      url: '/api/me',
      headers: { cookie: adminCookie },
    });

    const avatarUrl = 'data:image/webp;base64,AAAA';
    const updateAvatar = await app.inject({
      method: 'PATCH',
      url: `/api/clans/${SEED_CLAN_ID}/people/p8`,
      headers: { cookie: adminCookie },
      payload: { avatarUrl },
    });

    expect(updateAvatar.statusCode).toBe(200);
    expect(updateAvatar.json().person.avatarUrl).toBe(avatarUrl);
    await app.close();
  });

  it('accepts burial details with Google Maps links and rejects unsafe links', async () => {
    const { app } = createTestApp();
    const adminCookie = cookieFor('oid-burial', 'Quản trị viên mộ phần');
    await app.inject({
      method: 'GET',
      url: '/api/me',
      headers: { cookie: adminCookie },
    });

    const updateBurial = await app.inject({
      method: 'PATCH',
      url: `/api/clans/${SEED_CLAN_ID}/people/p7`,
      headers: { cookie: adminCookie },
      payload: {
        burialAddress: 'Nghĩa trang gia đình, Hà Nội',
        burialMapUrl: 'https://maps.app.goo.gl/example',
      },
    });

    expect(updateBurial.statusCode).toBe(200);
    expect(updateBurial.json().person.burialAddress).toBe('Nghĩa trang gia đình, Hà Nội');
    expect(updateBurial.json().person.burialMapUrl).toBe('https://maps.app.goo.gl/example');

    const unsafeLink = await app.inject({
      method: 'PATCH',
      url: `/api/clans/${SEED_CLAN_ID}/people/p7`,
      headers: { cookie: adminCookie },
      payload: { burialMapUrl: 'https://google.com.example.org/maps' },
    });
    expect(unsafeLink.statusCode).toBe(400);

    await app.close();
  });

  it('accepts partial birth and death dates and clears old values', async () => {
    const { app } = createTestApp();
    const adminCookie = cookieFor('oid-partial-date', 'Quản trị viên ngày tháng');
    await app.inject({
      method: 'GET',
      url: '/api/me',
      headers: { cookie: adminCookie },
    });

    const created = await app.inject({
      method: 'POST',
      url: `/api/clans/${SEED_CLAN_ID}/people`,
      headers: { cookie: adminCookie },
      payload: {
        fullName: 'Nguyễn Ngày Tháng',
        gender: 'unknown',
        livingStatus: 'deceased',
        birthDate: '3/5/1990',
        deathDate: '12/2020',
        generation: 2,
        branch: 'Chi trưởng',
      },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().person.birthDate).toBe('1990-05-03');
    expect(created.json().person.birthYear).toBe(1990);
    expect(created.json().person.deathDate).toBe('2020-12');
    expect(created.json().person.deathYear).toBe(2020);

    const cleared = await app.inject({
      method: 'PATCH',
      url: `/api/clans/${SEED_CLAN_ID}/people/${created.json().person.id}`,
      headers: { cookie: adminCookie },
      payload: { birthDate: '' },
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().person.birthDate).toBeUndefined();
    expect(cleared.json().person.birthYear).toBeUndefined();

    const invalid = await app.inject({
      method: 'PATCH',
      url: `/api/clans/${SEED_CLAN_ID}/people/${created.json().person.id}`,
      headers: { cookie: adminCookie },
      payload: { deathDate: '31/2/2020' },
    });
    expect(invalid.statusCode).toBe(400);

    await app.close();
  });

  it('creates, lists, updates, and deletes anonymous graves', async () => {
    const { app } = createTestApp();
    const adminCookie = cookieFor('oid-anonymous-grave', 'Quản trị viên mộ vô danh');
    await app.inject({
      method: 'GET',
      url: '/api/me',
      headers: { cookie: adminCookie },
    });

    const created = await app.inject({
      method: 'POST',
      url: `/api/clans/${SEED_CLAN_ID}/anonymous-graves`,
      headers: { cookie: adminCookie },
      payload: {
        burialAddress: 'Nghĩa trang gia đình, Hà Nội',
        burialMapUrl: 'https://maps.app.goo.gl/example',
      },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().grave.number).toBe(1);

    const listed = await app.inject({
      method: 'GET',
      url: `/api/clans/${SEED_CLAN_ID}/anonymous-graves`,
      headers: { cookie: adminCookie },
    });
    expect(listed.json().graves).toHaveLength(1);

    const updated = await app.inject({
      method: 'PATCH',
      url: `/api/clans/${SEED_CLAN_ID}/anonymous-graves/1`,
      headers: { cookie: adminCookie },
      payload: { burialAddress: 'Nghĩa trang gia đình, khu A' },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().grave.burialAddress).toBe('Nghĩa trang gia đình, khu A');
    expect(updated.json().grave.burialMapUrl).toBe('https://maps.app.goo.gl/example');

    const clearedMap = await app.inject({
      method: 'PATCH',
      url: `/api/clans/${SEED_CLAN_ID}/anonymous-graves/1`,
      headers: { cookie: adminCookie },
      payload: { burialMapUrl: '' },
    });
    expect(clearedMap.statusCode).toBe(200);
    expect(clearedMap.json().grave.burialMapUrl).toBeUndefined();
    expect(clearedMap.json().grave.burialAddress).toBe('Nghĩa trang gia đình, khu A');

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/clans/${SEED_CLAN_ID}/anonymous-graves/1`,
      headers: { cookie: adminCookie },
    });
    expect(deleted.statusCode).toBe(200);

    await app.close();
  });

  it('serves unauthenticated health check', async () => {
    const { app } = createTestApp();
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, service: 'giapha-api' });
    await app.close();
  });

  it('rejects unauthenticated requests to protected endpoints', async () => {
    const { app } = createTestApp();
    const me = await app.inject({ method: 'GET', url: '/api/me' });
    expect(me.statusCode).toBe(401);

    const tree = await app.inject({ method: 'GET', url: `/api/clans/${SEED_CLAN_ID}/tree` });
    expect(tree.statusCode).toBe(401);
    await app.close();
  });

  it('enables localhost development login only when explicitly configured', async () => {
    const disabled = createTestApp().app;
    const unavailable = await disabled.inject({ method: 'GET', url: '/api/dev/session' });
    expect(unavailable.statusCode).toBe(404);
    await disabled.close();

    const repo = new MemoryFamilyRepository({
      clans: [seedClan],
      people: seedPeople,
      parentChildEdges: seedParentChildEdges,
      unionEdges: seedUnionEdges,
      events: seedEvents,
      revisions: seedRevisions,
    });
    const enabled = buildApp({
      repo,
      jwtSecret: TEST_SECRET,
      defaultClanId: SEED_CLAN_ID,
      enableLocalDevAuth: true,
      logger: false,
    });
    const login = await enabled.inject({ method: 'POST', url: '/api/dev/session' });
    expect(login.statusCode).toBe(200);
    expect(login.headers['set-cookie']).toContain('HttpOnly');
    const cookie = String(login.headers['set-cookie']).split(';')[0];

    const me = await enabled.inject({
      method: 'GET',
      url: '/api/me',
      headers: { cookie },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().memberships[0].role).toBe('admin');
    expect(me.json().authMode).toBe('local-dev');
    await enabled.close();
  });

  it('grants admin to first user, pending to second user, and enforces role checks', async () => {
    const { app, repo } = createTestApp();

    // First user signs in -> active admin
    const adminCookie = cookieFor('oid-first', 'Nguyễn Minh Khang');
    const meAdmin = await app.inject({
      method: 'GET',
      url: '/api/me',
      headers: { cookie: adminCookie },
    });
    expect(meAdmin.statusCode).toBe(200);
    expect(meAdmin.json().memberships[0].role).toBe('admin');
    expect(meAdmin.json().memberships[0].status).toBe('active');

    // Second user signs in -> pending member (blocked from clan data)
    const pendingCookie = cookieFor('oid-second', 'Khách Mới');
    const pendingTree = await app.inject({
      method: 'GET',
      url: `/api/clans/${SEED_CLAN_ID}/tree`,
      headers: { cookie: pendingCookie },
    });
    expect(pendingTree.statusCode).toBe(403);

    // Promote second user to active member -> can view deceased, redacted living, no writes
    const secondUser = await repo.getUserByOpenId('oid-second');
    await repo.upsertMembership({
      id: 'mem-second',
      clanId: SEED_CLAN_ID,
      userId: secondUser!.id,
      role: 'member',
      status: 'active',
    });

    const memberDetail = await app.inject({
      method: 'GET',
      url: `/api/clans/${SEED_CLAN_ID}/people/p7`,
      headers: { cookie: pendingCookie },
    });
    expect(memberDetail.statusCode).toBe(200);
    expect(memberDetail.json().person.isRedacted).toBe(true);

    const forbiddenWrite = await app.inject({
      method: 'POST',
      url: `/api/clans/${SEED_CLAN_ID}/people`,
      headers: { cookie: pendingCookie },
      payload: { fullName: 'Test', gender: 'male', livingStatus: 'living', generation: 4, branch: 'Chi trưởng' },
    });
    expect(forbiddenWrite.statusCode).toBe(403);

    // Admin creates person and rejects cyclic edge
    const created = await app.inject({
      method: 'POST',
      url: `/api/clans/${SEED_CLAN_ID}/people`,
      headers: { cookie: adminCookie },
      payload: { fullName: 'Nguyễn Minh Quân', gender: 'male', livingStatus: 'living', birthYear: 2021, generation: 5, branch: 'Chi trưởng' },
    });
    expect(created.statusCode).toBe(201);

    const cycle = await app.inject({
      method: 'POST',
      url: `/api/clans/${SEED_CLAN_ID}/relationships`,
      headers: { cookie: adminCookie },
      payload: { kind: 'parent_child', parentId: 'p10', childId: 'p1', relationshipType: 'biological' },
    });
    expect(cycle.statusCode).toBe(400);

    const kinship = await app.inject({
      method: 'GET',
      url: `/api/clans/${SEED_CLAN_ID}/kinship?from=p7&to=p5`,
      headers: { cookie: adminCookie },
    });
    expect(kinship.statusCode).toBe(200);
    expect(kinship.json().label).toBe('Chú');

    // Data health check detects the newly created unlinked person as isolated_person
    const health = await app.inject({
      method: 'GET',
      url: `/api/clans/${SEED_CLAN_ID}/data-health`,
      headers: { cookie: adminCookie },
    });
    expect(health.statusCode).toBe(200);
    expect(health.json().issues).toHaveLength(1);
    expect(health.json().issues[0].code).toBe('isolated_person');

    // Admin creates an event on living person -> hidden from member
    const createEv = await app.inject({
      method: 'POST',
      url: `/api/clans/${SEED_CLAN_ID}/events`,
      headers: { cookie: adminCookie },
      payload: { personId: 'p8', type: 'milestone', title: 'Ghi chép riêng', year: 2026 },
    });
    expect(createEv.statusCode).toBe(201);

    const memberP8 = await app.inject({
      method: 'GET',
      url: `/api/clans/${SEED_CLAN_ID}/people/p8`,
      headers: { cookie: pendingCookie },
    });
    expect(memberP8.json().events).toHaveLength(0);

    // Undo latest person create (Nguyễn Minh Quân) -> data health returns clean
    const undoRes = await app.inject({
      method: 'POST',
      url: `/api/clans/${SEED_CLAN_ID}/revisions/undo`,
      headers: { cookie: adminCookie },
    });
    expect(undoRes.statusCode).toBe(200);
    expect(undoRes.json().undoRevision.action).toBe('undo');

    const healthAfterUndo = await app.inject({
      method: 'GET',
      url: `/api/clans/${SEED_CLAN_ID}/data-health`,
      headers: { cookie: adminCookie },
    });
    expect(healthAfterUndo.statusCode).toBe(200);
    expect(healthAfterUndo.json().issues).toEqual([]);

    // Export and dry-run import
    const exported = await app.inject({
      method: 'GET',
      url: `/api/clans/${SEED_CLAN_ID}/export`,
      headers: { cookie: adminCookie },
    });
    expect(exported.statusCode).toBe(200);

    const dryRun = await app.inject({
      method: 'POST',
      url: `/api/clans/${SEED_CLAN_ID}/import?dryRun=true`,
      headers: { cookie: adminCookie },
      payload: exported.json(),
    });
    expect(dryRun.statusCode).toBe(200);
    expect(dryRun.json().valid).toBe(true);
    expect(dryRun.json().applied).toBe(false);

    // Membership update guard: member cannot escalate own role
    const escalate = await app.inject({
      method: 'PATCH',
      url: `/api/clans/${SEED_CLAN_ID}/memberships/${secondUser!.id}`,
      headers: { cookie: pendingCookie },
      payload: { role: 'admin', status: 'active' },
    });
    expect(escalate.statusCode).toBe(403);

    // Admin updates member role cleanly
    const promote = await app.inject({
      method: 'PATCH',
      url: `/api/clans/${SEED_CLAN_ID}/memberships/${secondUser!.id}`,
      headers: { cookie: adminCookie },
      payload: { role: 'editor', status: 'active' },
    });
    expect(promote.statusCode).toBe(200);
    expect(promote.json().membership.role).toBe('editor');

    await app.close();
  });
});
