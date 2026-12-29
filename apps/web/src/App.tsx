import { useEffect, useMemo, useState } from 'react';
import {
  findKinshipPath,
  projectSubgraphByRoot,
  type AnonymousGrave,
  type Clan,
  type ClanExportBundle,
  type EventType,
  type FamilyEvent,
  type LivingStatus,
  type ParentChildEdge,
  type Person,
  type Revision,
  type UnionEdge,
} from '@giapha/domain';
import {
  checkLocalDevAuth,
  createAnonymousGrave as createAnonymousGraveApi,
  createEvent as createEventApi,
  createPerson as createPersonApi,
  createRelationship as createRelationshipApi,
  deleteAnonymousGrave as deleteAnonymousGraveApi,
  deleteRelationship as deleteRelationshipApi,
  endLocalDevSession,
  fetchClanExport,
  fetchAnonymousGraves,
  fetchRevisions,
  fetchSessionInfo,
  importClanBundle,
  startLocalDevSession,
  undoLatestRevision,
  updateAnonymousGrave as updateAnonymousGraveApi,
  updatePerson as updatePersonApi,
  type SessionInfo,
} from './api';
import {
  sampleClan,
  sampleEvents,
  sampleParentChildEdges,
  samplePeople,
  sampleRevisions,
  sampleUnionEdges,
} from './data';
import { KinshipDrawer } from './components/KinshipDrawer';
import { AnonymousGravesPage } from './components/AnonymousGravesPage';
import { LoginView } from './components/LoginView';
import { PersonModal, type ModalMode } from './components/PersonModal';
import { ProfilePanel, type LinkedRelative } from './components/ProfilePanel';
import { ToolsDrawer, type ToolsTab } from './components/ToolsDrawer';
import { TreeCanvas } from './components/TreeCanvas';
import { generateClientId, getInitials } from './utils';

type RouteState =
  | { view: 'tree' }
  | { view: 'login' }
  | { view: 'person'; personId: string }
  | { view: 'kinship' }
  | { view: 'anonymous_graves' };

function parseLocation(pathname: string): RouteState {
  if (pathname === '/login') return { view: 'login' };
  if (pathname === '/kinship') return { view: 'kinship' };
  if (pathname === '/graves') return { view: 'anonymous_graves' };
  const personMatch = pathname.match(/^\/people\/([^/]+)$/);
  if (personMatch) return { view: 'person', personId: decodeURIComponent(personMatch[1]!) };
  return { view: 'tree' };
}

export function App() {
  const [route, setRoute] = useState<RouteState>(() =>
    typeof window !== 'undefined' ? parseLocation(window.location.pathname) : { view: 'tree' },
  );

  const [clan, setClan] = useState<Clan>(sampleClan);
  const [people, setPeople] = useState<Person[]>(samplePeople);
  const [parentChildEdges, setParentChildEdges] =
    useState<ParentChildEdge[]>(sampleParentChildEdges);
  const [unionEdges, setUnionEdges] = useState<UnionEdge[]>(sampleUnionEdges);
  const [events, setEvents] = useState<FamilyEvent[]>(sampleEvents);
  const [revisions, setRevisions] = useState<Revision[]>(sampleRevisions);
  const [anonymousGraves, setAnonymousGraves] = useState<AnonymousGrave[]>([]);

  const [rootPersonId, setRootPersonId] = useState('p1');
  const [selectedPersonId, setSelectedPersonId] = useState('p7');
  const [mobileProfileOpen, setMobileProfileOpen] = useState(false);

  const [query, setQuery] = useState('');
  const [branchFilter, setBranchFilter] = useState('all');
  const [generationFilter, setGenerationFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | LivingStatus>('all');

  const [modalMode, setModalMode] = useState<ModalMode | null>(null);
  const [toolsTab, setToolsTab] = useState<ToolsTab | null>(null);
  const [kinshipFromId, setKinshipFromId] = useState('p7');
  const [kinshipToId, setKinshipToId] = useState('p5');
  const [toast, setToast] = useState<string | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [localAuthAvailable, setLocalAuthAvailable] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [apiBacked, setApiBacked] = useState(false);

  const refreshFromApi = async () => {
    const [bundle, nextRevisions, nextAnonymousGraves] = await Promise.all([
      fetchClanExport(sampleClan.id),
      fetchRevisions(sampleClan.id),
      fetchAnonymousGraves(sampleClan.id),
    ]);
    setClan(bundle.clan);
    setPeople(bundle.people);
    setParentChildEdges(bundle.parentChildEdges);
    setUnionEdges(bundle.unionEdges);
    setEvents(bundle.events);
    setRevisions(nextRevisions);
    setAnonymousGraves(nextAnonymousGraves);
    setApiBacked(true);
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      let localEnabled = false;
      try {
        localEnabled = await checkLocalDevAuth();
      } catch (error) {
        if (active) {
          setToast(error instanceof Error ? error.message : 'Không kiểm tra được đăng nhập local.');
        }
      }
      const info = await fetchSessionInfo();
      if (!active) return;
      setLocalAuthAvailable(localEnabled);
      if (!info) return;
      setSession(info);
      try {
        await refreshFromApi();
      } catch (error) {
        if (active) {
          setToast(error instanceof Error ? error.message : 'Không tải được dữ liệu từ máy chủ.');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const navigate = (path: string) => {
    if (typeof window !== 'undefined' && window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(parseLocation(path));
  };

  useEffect(() => {
    const onPopState = () => setRoute(parseLocation(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (route.view === 'person' && people.some((p) => p.id === route.personId)) {
      setSelectedPersonId(route.personId);
    }
  }, [people, route]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = (message: string) => setToast(message);

  const handleLocalLogin = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await startLocalDevSession();
      const info = await fetchSessionInfo();
      if (!info) throw new Error('Đăng nhập xong nhưng không lấy được phiên làm việc.');
      setSession(info);
      await refreshFromApi();
      navigate('/');
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Không thể đăng nhập local.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLocalLogout = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await endLocalDevSession();
      setSession(null);
      setApiBacked(false);
      setClan(sampleClan);
      setPeople(samplePeople);
      setParentChildEdges(sampleParentChildEdges);
      setUnionEdges(sampleUnionEdges);
      setEvents(sampleEvents);
      setRevisions(sampleRevisions);
      setAnonymousGraves([]);
      navigate('/');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Không thể đăng xuất local.';
      setAuthError(message);
      showToast(message);
    } finally {
      setAuthBusy(false);
    }
  };

  const appendRevision = (
    entityType: Revision['entityType'],
    entityId: string,
    action: Revision['action'],
    summary: string,
    before: Record<string, unknown> | null,
    after: Record<string, unknown> | null,
  ) => {
    const entry: Revision = {
      id: generateClientId('rev'),
      clanId: clan.id,
      entityType,
      entityId,
      action,
      actorUserId: 'local-preview',
      actorName: 'Người xem mẫu',
      before,
      after,
      summary,
      createdAt: new Date().toISOString(),
    };
    setRevisions((prev) => [entry, ...prev]);
  };

  const branches = useMemo(
    () => Array.from(new Set(people.map((p) => p.branch))).sort(),
    [people],
  );
  const allGenerations = useMemo(
    () => Array.from(new Set(people.map((p) => p.generation))).sort((a, b) => a - b),
    [people],
  );

  const projection = useMemo(
    () => projectSubgraphByRoot(rootPersonId, people, parentChildEdges, unionEdges, people.length),
    [parentChildEdges, people, rootPersonId, unionEdges],
  );

  const hasActiveFilter =
    query.trim().length > 0 ||
    branchFilter !== 'all' ||
    generationFilter !== 'all' ||
    statusFilter !== 'all';

  const matchingPeople = useMemo(() => {
    const q = query.trim().toLowerCase();
    return people.filter((person) => {
      if (q) {
        const hitName = person.fullName.toLowerCase().includes(q);
        const hitNick = person.nickname?.toLowerCase().includes(q) ?? false;
        if (!hitName && !hitNick) return false;
      }
      if (branchFilter !== 'all' && person.branch !== branchFilter) return false;
      if (generationFilter !== 'all' && person.generation !== Number(generationFilter)) {
        return false;
      }
      if (statusFilter !== 'all' && person.livingStatus !== statusFilter) return false;
      return true;
    });
  }, [branchFilter, generationFilter, people, query, statusFilter]);

  const matchingFilterIds = useMemo(
    () => new Set(matchingPeople.map((p) => p.id)),
    [matchingPeople],
  );

  const highlightedPathIds = useMemo(() => {
    if (route.view !== 'kinship') return new Set<string>();
    const path = findKinshipPath(kinshipFromId, kinshipToId, parentChildEdges, unionEdges);
    return new Set(path?.personIds ?? []);
  }, [kinshipFromId, kinshipToId, parentChildEdges, route.view, unionEdges]);

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const selectedPerson = peopleById.get(selectedPersonId) ?? people[0] ?? null;
  const canEditGraves = Boolean(
    session?.memberships.some(
      (membership) =>
        membership.clanId === clan.id &&
        membership.status === 'active' &&
        (membership.role === 'admin' || membership.role === 'editor'),
    ),
  );

  const selectedParents = useMemo<LinkedRelative[]>(() => {
    if (!selectedPerson) return [];
    const items: Array<LinkedRelative | null> = parentChildEdges
      .filter((e) => e.childId === selectedPerson.id)
      .map((e) => {
        const p = peopleById.get(e.parentId);
        if (!p) return null;
        return {
          edgeId: e.id ?? `pc-${e.parentId}-${e.childId}`,
          edgeKind: 'parent_child',
          person: p,
          relationHint: 'Cha/mẹ',
        };
      });
    return items.filter((item): item is LinkedRelative => item !== null);
  }, [parentChildEdges, peopleById, selectedPerson]);

  const selectedChildren = useMemo<LinkedRelative[]>(() => {
    if (!selectedPerson) return [];
    const items: Array<LinkedRelative | null> = parentChildEdges
      .filter((e) => e.parentId === selectedPerson.id)
      .map((e) => {
        const p = peopleById.get(e.childId);
        if (!p) return null;
        return {
          edgeId: e.id ?? `pc-${e.parentId}-${e.childId}`,
          edgeKind: 'parent_child',
          person: p,
          relationHint: 'Con',
        };
      });
    return items.filter((item): item is LinkedRelative => item !== null);
  }, [parentChildEdges, peopleById, selectedPerson]);

  const selectedSpouses = useMemo<LinkedRelative[]>(() => {
    if (!selectedPerson) return [];
    const items: Array<LinkedRelative | null> = unionEdges
      .filter((u) => u.partnerAId === selectedPerson.id || u.partnerBId === selectedPerson.id)
      .map((u) => {
        const p =
          u.partnerAId === selectedPerson.id
            ? peopleById.get(u.partnerBId)
            : peopleById.get(u.partnerAId);
        if (!p) return null;
        return {
          edgeId: u.id,
          edgeKind: 'union',
          person: p,
          relationHint: 'Vợ/chồng',
        };
      });
    return items.filter((item): item is LinkedRelative => item !== null);
  }, [peopleById, selectedPerson, unionEdges]);

  const selectedEvents = useMemo(
    () => (selectedPerson ? events.filter((ev) => ev.personId === selectedPerson.id) : []),
    [events, selectedPerson],
  );

  const handleSelectPerson = (personId: string) => {
    setSelectedPersonId(personId);
    setMobileProfileOpen(true);
    navigate(`/people/${encodeURIComponent(personId)}`);
  };

  const handleSetRoot = (personId: string) => {
    setRootPersonId(personId);
    const person = peopleById.get(personId);
    showToast(`Đã đặt "${person?.fullName ?? personId}" làm nút gốc.`);
  };

  const handleSavePerson = async (person: Person, isNew: boolean) => {
    if (session) {
      try {
        const saved = isNew
          ? await createPersonApi({ ...person, clanId: clan.id })
          : await updatePersonApi({ ...person, clanId: clan.id });
        await refreshFromApi();
        setSelectedPersonId(saved.id);
        showToast(isNew ? `Đã thêm ${saved.fullName} vào MySQL.` : `Đã cập nhật ${saved.fullName}.`);
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Không thể lưu thành viên.');
      }
      return;
    }

    if (isNew) {
      setPeople((prev) => [...prev, person]);
      setSelectedPersonId(person.id);
      appendRevision('person', person.id, 'create', `Thêm thành viên ${person.fullName}`, null, person as unknown as Record<string, unknown>);
      showToast(`Đã thêm ${person.fullName}.`);
    } else {
      const before = peopleById.get(person.id) ?? null;
      setPeople((prev) => prev.map((p) => (p.id === person.id ? person : p)));
      appendRevision(
        'person',
        person.id,
        'update',
        `Cập nhật hồ sơ ${person.fullName}`,
        before as unknown as Record<string, unknown> | null,
        person as unknown as Record<string, unknown>,
      );
      showToast(`Đã cập nhật hồ sơ ${person.fullName}.`);
    }
  };

  const handleCreateAnonymousGrave = async (
    input: Pick<AnonymousGrave, 'burialAddress' | 'burialMapUrl'>,
  ) => {
    if (!session) throw new Error('Đăng nhập để lưu mộ vô danh vào MySQL.');
    const grave = await createAnonymousGraveApi(clan.id, input);
    setAnonymousGraves((previous) => [...previous, grave].sort((a, b) => a.number - b.number));
    showToast(`Đã lưu Vô danh ${grave.number}.`);
  };

  const handleUpdateAnonymousGrave = async (
    number: number,
    input: Pick<AnonymousGrave, 'burialAddress' | 'burialMapUrl'>,
  ) => {
    if (!session) throw new Error('Đăng nhập để chỉnh sửa mộ vô danh.');
    const grave = await updateAnonymousGraveApi(clan.id, number, input);
    setAnonymousGraves((previous) =>
      previous.map((item) => (item.number === number ? grave : item)),
    );
    showToast(`Đã cập nhật Vô danh ${number}.`);
  };

  const handleDeleteAnonymousGrave = async (number: number) => {
    if (!session) throw new Error('Đăng nhập để xóa mộ vô danh.');
    await deleteAnonymousGraveApi(clan.id, number);
    setAnonymousGraves((previous) => previous.filter((grave) => grave.number !== number));
    showToast(`Đã xóa Vô danh ${number}.`);
  };

  const handleAddRelation = async (payload: {
    relationKind: 'parent' | 'child' | 'spouse';
    anchorPersonId: string;
    targetPersonId: string;
    newPerson?: Person;
  }) => {
    if (session) {
      let targetPersonId = payload.targetPersonId;
      try {
        if (payload.newPerson) {
          const createdPerson = await createPersonApi({ ...payload.newPerson, clanId: clan.id });
          targetPersonId = createdPerson.id;
        }

        if (payload.relationKind === 'parent') {
          await createRelationshipApi(clan.id, {
            kind: 'parent_child',
            parentId: targetPersonId,
            childId: payload.anchorPersonId,
          });
        } else if (payload.relationKind === 'child') {
          await createRelationshipApi(clan.id, {
            kind: 'parent_child',
            parentId: payload.anchorPersonId,
            childId: targetPersonId,
          });
        } else {
          await createRelationshipApi(clan.id, {
            kind: 'union',
            partnerAId: payload.anchorPersonId,
            partnerBId: targetPersonId,
          });
        }

        await refreshFromApi();
        if (payload.relationKind === 'parent' && rootPersonId === payload.anchorPersonId) {
          setRootPersonId(targetPersonId);
        }
        setSelectedPersonId(targetPersonId);
        showToast('Đã lưu thành viên và quan hệ vào MySQL.');
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Không thể lưu quan hệ.';
        try {
          await refreshFromApi();
        } catch (refreshError) {
          const refreshMessage =
            refreshError instanceof Error ? refreshError.message : 'lỗi không xác định';
          showToast(`${message} Đồng bộ lại cũng thất bại: ${refreshMessage}`);
          return;
        }
        showToast(
          `${message}${payload.newPerson ? ' Nếu người đã được tạo, hãy kiểm tra hồ sơ trước khi thử lại.' : ''}`,
        );
      }
      return;
    }

    if (payload.newPerson) {
      setPeople((prev) => [...prev, payload.newPerson!]);
      appendRevision(
        'person',
        payload.newPerson.id,
        'create',
        `Thêm thành viên ${payload.newPerson.fullName}`,
        null,
        payload.newPerson as unknown as Record<string, unknown>,
      );
    }

    if (payload.relationKind === 'parent') {
      const edge: ParentChildEdge = {
        id: generateClientId('pc'),
        clanId: clan.id,
        parentId: payload.targetPersonId,
        childId: payload.anchorPersonId,
        relationshipType: 'biological',
      };
      setParentChildEdges((prev) => [...prev, edge]);
      if (rootPersonId === payload.anchorPersonId) {
        setRootPersonId(payload.targetPersonId);
      }
      appendRevision('parent_child', edge.id!, 'create', 'Thêm quan hệ cha/mẹ – con', null, edge as unknown as Record<string, unknown>);
    } else if (payload.relationKind === 'child') {
      const edge: ParentChildEdge = {
        id: generateClientId('pc'),
        clanId: clan.id,
        parentId: payload.anchorPersonId,
        childId: payload.targetPersonId,
        relationshipType: 'biological',
      };
      setParentChildEdges((prev) => [...prev, edge]);
      appendRevision('parent_child', edge.id!, 'create', 'Thêm quan hệ cha/mẹ – con', null, edge as unknown as Record<string, unknown>);
    } else {
      const union: UnionEdge = {
        id: generateClientId('u'),
        clanId: clan.id,
        partnerAId: payload.anchorPersonId,
        partnerBId: payload.targetPersonId,
        type: 'marriage',
      };
      setUnionEdges((prev) => [...prev, union]);
      appendRevision('union', union.id, 'create', 'Thêm quan hệ hôn phối', null, union as unknown as Record<string, unknown>);
    }

    setSelectedPersonId(payload.targetPersonId);
    showToast('Đã thêm quan hệ mới vào cây gia phả.');
  };

  const handleRemoveRelation = async (rel: LinkedRelative) => {
    if (session) {
      try {
        await deleteRelationshipApi(clan.id, rel.edgeId);
        await refreshFromApi();
        showToast(`Đã gỡ quan hệ với ${rel.person.fullName}.`);
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Không thể gỡ quan hệ.');
      }
      return;
    }

    if (rel.edgeKind === 'parent_child') {
      const removed = parentChildEdges.find(
        (e) => (e.id ?? `pc-${e.parentId}-${e.childId}`) === rel.edgeId,
      );
      if (!removed) return;
      setParentChildEdges((prev) =>
        prev.filter((e) => (e.id ?? `pc-${e.parentId}-${e.childId}`) !== rel.edgeId),
      );
      appendRevision(
        'parent_child',
        rel.edgeId,
        'delete',
        `Gỡ quan hệ cha/mẹ – con với ${rel.person.fullName}`,
        removed as unknown as Record<string, unknown>,
        null,
      );
    } else {
      const removed = unionEdges.find((u) => u.id === rel.edgeId);
      if (!removed) return;
      setUnionEdges((prev) => prev.filter((u) => u.id !== rel.edgeId));
      appendRevision(
        'union',
        rel.edgeId,
        'delete',
        `Gỡ quan hệ hôn phối với ${rel.person.fullName}`,
        removed as unknown as Record<string, unknown>,
        null,
      );
    }
    showToast(`Đã gỡ quan hệ với ${rel.person.fullName}.`);
  };

  const handleAddEvent = async (input: {
    personId: string;
    type: EventType;
    title: string;
    year?: number;
    place?: string;
    description?: string;
  }) => {
    if (session) {
      try {
        const created = await createEventApi(clan.id, input);
        await refreshFromApi();
        showToast(`Đã lưu sự kiện "${created.title}" vào MySQL.`);
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Không thể lưu sự kiện.');
      }
      return;
    }

    const person = peopleById.get(input.personId);
    const created: FamilyEvent = {
      id: generateClientId('ev'),
      clanId: clan.id,
      personId: input.personId,
      type: input.type,
      title: input.title,
      year: input.year,
      place: input.place,
      description: input.description,
      privacyLevel: person?.livingStatus === 'living' ? 'private' : 'members_only',
      createdAt: new Date().toISOString(),
    };
    setEvents((prev) => [created, ...prev]);
    appendRevision(
      'event',
      created.id,
      'create',
      `Thêm sự kiện "${created.title}" cho ${person?.fullName ?? input.personId}`,
      null,
      created as unknown as Record<string, unknown>,
    );
    showToast(`Đã thêm sự kiện "${created.title}".`);
  };

  const undoneIds = useMemo(() => {
    const ids = new Set<string>();
    for (const rev of revisions) {
      if (rev.action === 'undo' && rev.before && typeof rev.before.__undoneRevisionId === 'string') {
        ids.add(rev.before.__undoneRevisionId);
      }
    }
    return ids;
  }, [revisions]);

  const latestReversibleRevision = useMemo(
    () =>
      revisions.find(
        (r) =>
          !undoneIds.has(r.id) &&
          (r.action === 'create' || r.action === 'update' || r.action === 'delete') &&
          (r.entityType === 'person' ||
            r.entityType === 'parent_child' ||
          r.entityType === 'union' ||
          r.entityType === 'anonymous_grave' ||
          (!session && r.entityType === 'event')),
      ) ?? null,
    [revisions, session, undoneIds],
  );

  const handleUndoLatest = () => {
    const target = latestReversibleRevision;
    if (!target) return;
    if (session) {
      void (async () => {
        try {
          await undoLatestRevision(clan.id);
          await refreshFromApi();
          showToast('Đã hoàn tác thay đổi trong MySQL.');
        } catch (error) {
          showToast(error instanceof Error ? error.message : 'Không thể hoàn tác thay đổi.');
        }
      })();
      return;
    }

    if (target.entityType === 'person') {
      if (target.action === 'create') {
        const hasRefs =
          parentChildEdges.some(
            (e) => e.parentId === target.entityId || e.childId === target.entityId,
          ) ||
          unionEdges.some(
            (u) => u.partnerAId === target.entityId || u.partnerBId === target.entityId,
          );
        if (hasRefs) {
          showToast('Không thể hoàn tác vì thành viên đang có quan hệ liên kết.');
          return;
        }
        setPeople((prev) => prev.filter((p) => p.id !== target.entityId));
      } else if (target.action === 'update' && target.before) {
        const restored = target.before as unknown as Person;
        setPeople((prev) => prev.map((p) => (p.id === target.entityId ? restored : p)));
      }
    } else if (target.entityType === 'parent_child') {
      if (target.action === 'create') {
        setParentChildEdges((prev) =>
          prev.filter((e) => (e.id ?? `pc-${e.parentId}-${e.childId}`) !== target.entityId),
        );
      } else if (target.action === 'delete' && target.before) {
        const edge = target.before as unknown as ParentChildEdge;
        setParentChildEdges((prev) => [...prev, edge]);
      }
    } else if (target.entityType === 'union') {
      if (target.action === 'create') {
        setUnionEdges((prev) => prev.filter((u) => u.id !== target.entityId));
      } else if (target.action === 'delete' && target.before) {
        const union = target.before as unknown as UnionEdge;
        setUnionEdges((prev) => [...prev, union]);
      }
    } else if (target.entityType === 'anonymous_grave') {
      const number = Number(target.entityId);
      if (target.action === 'create') {
        setAnonymousGraves((prev) => prev.filter((grave) => grave.number !== number));
      } else if (target.action === 'update' && target.before) {
        const restored = target.before as unknown as AnonymousGrave;
        setAnonymousGraves((prev) =>
          prev.map((grave) => (grave.number === number ? restored : grave)),
        );
      } else if (target.action === 'delete' && target.before) {
        const restored = target.before as unknown as AnonymousGrave;
        setAnonymousGraves((prev) => [...prev, restored].sort((a, b) => a.number - b.number));
      }
    } else if (target.entityType === 'event' && target.action === 'create') {
      setEvents((prev) => prev.filter((ev) => ev.id !== target.entityId));
    }

    appendRevision(
      target.entityType,
      target.entityId,
      'undo',
      `Hoàn tác: ${target.summary ?? `${target.action} ${target.entityType}`}`,
      { ...(target.after ?? {}), __undoneRevisionId: target.id },
      target.before ?? null,
    );
    showToast(`Đã hoàn tác: ${target.summary ?? target.entityType}`);
  };

  const handleImportApply = async (bundle: ClanExportBundle) => {
    if (session) {
      try {
        const result = await importClanBundle(clan.id, bundle);
        if (!result.valid || !result.applied) {
          throw new Error(result.errors.join(' ') || 'Import không được áp dụng.');
        }
        await refreshFromApi();
        showToast(`Đã import ${result.counts.people} thành viên vào MySQL.`);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Không thể import dữ liệu.';
        showToast(message);
        throw new Error(message);
      }
      return;
    }

    setClan(bundle.clan);
    setPeople(bundle.people);
    setParentChildEdges(bundle.parentChildEdges);
    setUnionEdges(bundle.unionEdges);
    setEvents(bundle.events ?? []);
    setAnonymousGraves(bundle.anonymousGraves ?? []);
    const nextRoot = bundle.clan.rootPersonId ?? bundle.people[0]?.id ?? '';
    setRootPersonId(nextRoot);
    setSelectedPersonId(nextRoot);
    appendRevision(
      'clan',
      bundle.clan.id,
      'import',
      `Import JSON: ${bundle.people.length} thành viên`,
      null,
      { people: bundle.people.length, parentChildEdges: bundle.parentChildEdges.length },
    );
    showToast(`Đã import ${bundle.people.length} thành viên.`);
  };

  if (route.view === 'login') {
    return (
      <LoginView
        session={session}
        localAuthAvailable={localAuthAvailable}
        authBusy={authBusy}
        authError={authError}
        onBackToTree={() => navigate('/')}
        onLocalLogin={handleLocalLogin}
        onLocalLogout={handleLocalLogout}
      />
    );
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <button className="brand-lockup brand-button" type="button" onClick={() => navigate('/')}>
          <div className="brand-mark">枝</div>
          <div>
            <p className="eyebrow">LƯU GIỮ CỘI NGUỒN</p>
            <h1>Gia phả Nguyễn</h1>
          </div>
        </button>

        <nav className="topbar-actions" aria-label="Điều hướng chính">
          <span className="sample-badge">
            {apiBacked
              ? `MySQL local · ${people.length} người`
              : `Dữ liệu mẫu · ${people.length} người`}
          </span>
          <button
            className="button button--secondary button--sm"
            type="button"
            onClick={() => navigate('/graves')}
            aria-current={route.view === 'anonymous_graves' ? 'page' : undefined}
          >
            Mộ vô danh
          </button>
          <button
            className="button button--secondary button--sm"
            type="button"
            onClick={() => {
              setKinshipFromId(selectedPersonId);
              navigate('/kinship');
            }}
          >
            Tìm vai vế
          </button>
          <button
            className="button button--secondary button--sm"
            type="button"
            onClick={() => setToolsTab('audit')}
          >
            Quản trị
          </button>
          <button
            className="profile-button"
            type="button"
            title={session?.authMode === 'local-dev' ? 'Đăng xuất local' : 'Thông tin đăng nhập'}
            aria-label={session?.authMode === 'local-dev' ? 'Đăng xuất local' : 'Trang đăng nhập'}
            onClick={() =>
              session?.authMode === 'local-dev' ? void handleLocalLogout() : navigate('/login')
            }
          >
            {session ? getInitials(session.user.displayName) : getInitials(selectedPerson?.fullName ?? 'NK')}
          </button>
        </nav>
      </header>

      {route.view === 'anonymous_graves' ? (
        <AnonymousGravesPage
          graves={anonymousGraves}
          canEdit={canEditGraves}
          onCreate={handleCreateAnonymousGrave}
          onUpdate={handleUpdateAnonymousGrave}
          onDelete={handleDeleteAnonymousGrave}
        />
      ) : (
        <>
      <section className="intro-row">
        <div>
          <p className="eyebrow">
            CÂY GIA PHẢ · {allGenerations.length} THẾ HỆ · GỐC: {peopleById.get(rootPersonId)?.fullName ?? '—'}
          </p>
          <h2>Mỗi người một nhánh, cùng chung cội nguồn.</h2>
          <p className="intro-copy">
            Chọn một thành viên để xem hồ sơ, thêm người thân vào nhánh này hoặc tra cứu vai vế
            tiếng Việt giữa hai thế hệ.
          </p>
        </div>
        <div className="intro-actions">
          <button
            className="button button--primary"
            type="button"
            onClick={() => setModalMode({ type: 'create_person' })}
          >
            ＋ Thêm thành viên
          </button>
          <button
            className="button button--secondary"
            type="button"
            onClick={() => setToolsTab('export')}
          >
            ⌄ Xuất / Nhập
          </button>
        </div>
      </section>

      <section className="workspace">
        <div className="tree-column">
          <div className="toolbar">
            <label className="search-box">
              <span aria-hidden="true">⌕</span>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm theo họ tên hoặc tên thường gọi..."
                aria-label="Tìm thành viên"
              />
              {query && (
                <button
                  type="button"
                  className="clear-btn"
                  aria-label="Xóa tìm kiếm"
                  onClick={() => setQuery('')}
                >
                  ×
                </button>
              )}
            </label>

            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              aria-label="Lọc theo nhánh"
            >
              <option value="all">Tất cả nhánh</option>
              {branches.map((branch) => (
                <option key={branch} value={branch}>
                  {branch}
                </option>
              ))}
            </select>

            <select
              value={generationFilter}
              onChange={(e) => setGenerationFilter(e.target.value)}
              aria-label="Lọc theo thế hệ"
            >
              <option value="all">Mọi thế hệ</option>
              {allGenerations.map((gen) => (
                <option key={gen} value={String(gen)}>
                  Đời {gen}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | LivingStatus)}
              aria-label="Lọc theo trạng thái"
            >
              <option value="all">Mọi trạng thái</option>
              <option value="living">Còn sống</option>
              <option value="deceased">Đã mất</option>
            </select>

          </div>

          {hasActiveFilter && (
            <div className="filter-results" aria-live="polite">
              <span>
                Tìm thấy <strong>{matchingPeople.length}</strong> thành viên phù hợp
              </span>
              {matchingPeople.length > 0 ? (
                <div className="filter-chips">
                  {matchingPeople.slice(0, 8).map((person) => (
                    <button
                      type="button"
                      key={person.id}
                      onClick={() => handleSelectPerson(person.id)}
                    >
                      {person.fullName}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="muted-copy">
                  Thử xóa bớt bộ lọc để quay lại toàn bộ cây gia phả.
                </span>
              )}
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  setQuery('');
                  setBranchFilter('all');
                  setGenerationFilter('all');
                  setStatusFilter('all');
                }}
              >
                Xóa bộ lọc
              </button>
            </div>
          )}

          <div className="tree-meta">
            <span>
              <i className="legend-dot legend-dot--deceased" /> Đã mất
            </span>
            <span>
              <i className="legend-dot legend-dot--living" /> Còn sống (riêng tư)
            </span>
            <span>
              <i className="legend-line" /> Cha/mẹ – con
            </span>
            <span>
              <i className="legend-line legend-line--union" /> Hôn phối
            </span>
            <span>
              <i className="legend-card legend-card--bloodline" /> Con ruột trong nhánh
            </span>
            <span>
              <i className="legend-card legend-card--in-law" /> Con dâu / con rể
            </span>
            <span className="tree-meta__count">
              Đang hiển thị {projection.people.length}/{people.length} thành viên
            </span>
          </div>

          <TreeCanvas
            people={projection.people}
            generations={projection.generations}
            parentChildEdges={projection.parentChildEdges}
            unionEdges={projection.unionEdges}
            rootPersonId={rootPersonId}
            selectedPersonId={selectedPersonId}
            highlightedPathIds={highlightedPathIds}
            matchingFilterIds={matchingFilterIds}
            hasActiveFilter={hasActiveFilter}
            onSelectPerson={handleSelectPerson}
            onQuickAddRelation={(anchorId) =>
              setModalMode({ type: 'add_relation', anchorPersonId: anchorId })
            }
            onSetRoot={handleSetRoot}
          />
        </div>

        <div className={`profile-container ${mobileProfileOpen ? 'is-open' : ''}`}>
          <ProfilePanel
            person={selectedPerson}
            parents={selectedParents}
            spouses={selectedSpouses}
            childrenList={selectedChildren}
            events={selectedEvents}
            isRoot={selectedPerson?.id === rootPersonId}
            onClose={() => setMobileProfileOpen(false)}
            onSelectPerson={handleSelectPerson}
            onEdit={(person) => setModalMode({ type: 'edit_person', person })}
            onAddRelation={(anchorId) =>
              setModalMode({ type: 'add_relation', anchorPersonId: anchorId })
            }
            onRemoveRelation={handleRemoveRelation}
            onAddEvent={handleAddEvent}
            onSetRoot={handleSetRoot}
            onFindKinship={(personId) => {
              setKinshipFromId(personId);
              navigate('/kinship');
            }}
          />
        </div>
      </section>
        </>
      )}

      {modalMode && (
        <PersonModal
          mode={modalMode}
          people={people}
          parentChildEdges={parentChildEdges}
          unionEdges={unionEdges}
          clanId={clan.id}
          onClose={() => setModalMode(null)}
          onSavePerson={handleSavePerson}
          onAddRelation={handleAddRelation}
        />
      )}

      {route.view === 'kinship' && (
        <KinshipDrawer
          people={people}
          parentChildEdges={parentChildEdges}
          unionEdges={unionEdges}
          fromId={kinshipFromId}
          toId={kinshipToId}
          onChangeFrom={setKinshipFromId}
          onChangeTo={setKinshipToId}
          onFocusPerson={(id) => {
            setSelectedPersonId(id);
            navigate(`/people/${encodeURIComponent(id)}`);
          }}
          onClose={() => navigate('/')}
        />
      )}

      {toolsTab && (
        <ToolsDrawer
          initialTab={toolsTab}
          clan={clan}
          people={people}
          parentChildEdges={parentChildEdges}
          unionEdges={unionEdges}
          events={events}
          anonymousGraves={anonymousGraves}
          revisions={revisions}
          canUndo={Boolean(latestReversibleRevision)}
          onUndoLatest={handleUndoLatest}
          onImportApply={handleImportApply}
          onFocusPerson={handleSelectPerson}
          onClose={() => setToolsTab(null)}
        />
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </main>
  );
}
