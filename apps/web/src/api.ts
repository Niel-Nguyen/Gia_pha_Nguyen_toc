import type {
  AnonymousGrave,
  ClanExportBundle,
  FamilyEvent,
  ImportDryRunSummary,
  Membership,
  ParentChildEdge,
  Person,
  Revision,
  UnionEdge,
} from '@giapha/domain';

export interface SessionInfo {
  user: {
    id: string;
    displayName: string;
    avatarUrl?: string;
  };
  memberships: Membership[];
  authMode?: 'local-dev' | 'oauth';
}

interface ApiErrorBody {
  error?: {
    message?: string;
  };
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('accept', 'application/json');
  if (init.body && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  const res = await fetch(path, {
    ...init,
    credentials: 'include',
    headers,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
    throw new Error(body?.error?.message ?? `Yêu cầu thất bại (HTTP ${res.status}).`);
  }
  return (await res.json()) as T;
}

export async function fetchSessionInfo(): Promise<SessionInfo | null> {
  try {
    const res = await fetch('/api/me', { credentials: 'include' });
    if (!res.ok) return null;
    return (await res.json()) as SessionInfo;
  } catch {
    return null;
  }
}

export async function checkApiHealth(): Promise<boolean> {
  try {
    const res = await fetch('/health', { headers: { accept: 'application/json' } });
    if (!res.ok) return false;
    const data = (await res.json()) as { ok?: boolean };
    return data.ok === true;
  } catch {
    return false;
  }
}

export async function checkLocalDevAuth(): Promise<boolean> {
  const res = await fetch('/api/dev/session', { credentials: 'include' });
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`Kiểm tra đăng nhập local thất bại (HTTP ${res.status}).`);
  const data = (await res.json()) as { enabled?: boolean };
  return data.enabled === true;
}

export async function startLocalDevSession(): Promise<void> {
  await requestJson<{ ok: boolean }>('/api/dev/session', { method: 'POST' });
}

export async function endLocalDevSession(): Promise<void> {
  await requestJson<{ ok: boolean }>('/api/dev/logout', { method: 'POST' });
}

const clanApiPath = (clanId: string) => `/api/clans/${encodeURIComponent(clanId)}`;

export async function fetchAnonymousGraves(clanId: string): Promise<AnonymousGrave[]> {
  const result = await requestJson<{ graves: AnonymousGrave[] }>(
    `${clanApiPath(clanId)}/anonymous-graves`,
  );
  return result.graves;
}

export async function createAnonymousGrave(
  clanId: string,
  input: Pick<AnonymousGrave, 'burialAddress' | 'burialMapUrl'>,
): Promise<AnonymousGrave> {
  const result = await requestJson<{ grave: AnonymousGrave }>(
    `${clanApiPath(clanId)}/anonymous-graves`,
    { method: 'POST', body: JSON.stringify(input) },
  );
  return result.grave;
}

export async function updateAnonymousGrave(
  clanId: string,
  number: number,
  input: Partial<Pick<AnonymousGrave, 'burialAddress' | 'burialMapUrl'>>,
): Promise<AnonymousGrave> {
  const result = await requestJson<{ grave: AnonymousGrave }>(
    `${clanApiPath(clanId)}/anonymous-graves/${number}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
  return result.grave;
}

export async function deleteAnonymousGrave(clanId: string, number: number): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    `${clanApiPath(clanId)}/anonymous-graves/${number}`,
    { method: 'DELETE' },
  );
}

export async function fetchClanExport(clanId: string): Promise<ClanExportBundle> {
  return requestJson<ClanExportBundle>(`${clanApiPath(clanId)}/export`);
}

export async function fetchRevisions(clanId: string): Promise<Revision[]> {
  const result = await requestJson<{ revisions: Revision[] }>(`${clanApiPath(clanId)}/revisions`);
  return result.revisions;
}

export async function createPerson(person: Person & { clanId: string }): Promise<Person> {
  const result = await requestJson<{ person: Person }>(`${clanApiPath(person.clanId)}/people`, {
    method: 'POST',
    body: JSON.stringify(person),
  });
  return result.person;
}

export async function updatePerson(person: Person & { clanId: string }): Promise<Person> {
  const result = await requestJson<{ person: Person }>(
    `${clanApiPath(person.clanId)}/people/${encodeURIComponent(person.id)}`,
    { method: 'PATCH', body: JSON.stringify(person) },
  );
  return result.person;
}

export async function createRelationship(
  clanId: string,
  input:
    | { kind: 'parent_child'; parentId: string; childId: string }
    | { kind: 'union'; partnerAId: string; partnerBId: string },
): Promise<void> {
  await requestJson<{ relationship: ParentChildEdge | UnionEdge }>(
    `${clanApiPath(clanId)}/relationships`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export async function deleteRelationship(clanId: string, relationshipId: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    `${clanApiPath(clanId)}/relationships/${encodeURIComponent(relationshipId)}`,
    { method: 'DELETE' },
  );
}

export async function createEvent(
  clanId: string,
  event: Pick<FamilyEvent, 'personId' | 'type' | 'title' | 'year' | 'place' | 'description'>,
): Promise<FamilyEvent> {
  const result = await requestJson<{ event: FamilyEvent }>(`${clanApiPath(clanId)}/events`, {
    method: 'POST',
    body: JSON.stringify(event),
  });
  return result.event;
}

export async function undoLatestRevision(clanId: string): Promise<void> {
  await requestJson(`${clanApiPath(clanId)}/revisions/undo`, { method: 'POST' });
}

export async function importClanBundle(
  clanId: string,
  bundle: ClanExportBundle,
): Promise<ImportDryRunSummary & { applied: boolean }> {
  return requestJson<ImportDryRunSummary & { applied: boolean }>(
    `${clanApiPath(clanId)}/import?dryRun=false`,
    {
      method: 'POST',
      body: JSON.stringify(bundle),
    },
  );
}
