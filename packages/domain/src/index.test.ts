import { describe, expect, it } from 'vitest';
import {
  calculateGenerations,
  canAddParentChildEdge,
  canAddUnionEdge,
  canViewEvent,
  canViewMedia,
  canViewPersonFull,
  checkDataHealth,
  createClanExportBundle,
  describeKinship,
  findKinshipPath,
  hasCycle,
  formatGenealogyDate,
  parseGenealogyDate,
  projectSubgraphByRoot,
  redactPersonForMembership,
  resolveKinship,
  validateImportBundle,
  validatePersonDates,
  type FamilyEvent,
  type MediaAsset,
  type Membership,
  type ParentChildEdge,
  type Person,
  type UnionEdge,
} from './index';

describe('partial genealogy dates', () => {
  it('normalizes day, month, and year precision and rejects invalid calendar dates', () => {
    expect(parseGenealogyDate('3/5/1990')).toEqual({ value: '1990-05-03', year: 1990 });
    expect(parseGenealogyDate('5/1990')).toEqual({ value: '1990-05', year: 1990 });
    expect(parseGenealogyDate('1990')).toEqual({ value: '1990', year: 1990 });
    expect(parseGenealogyDate('31/2/1990')).toBeNull();
    expect(formatGenealogyDate('1990-05-03')).toBe('03/05/1990');
    expect(formatGenealogyDate('1990-05')).toBe('05/1990');
  });

  it('validates partial dates through the existing person date rules', () => {
    expect(
      validatePersonDates({
        birthDate: '31/2/1990',
        livingStatus: 'living',
      }),
    ).toContain('Ngày sinh');
    expect(
      validatePersonDates({
        birthDate: '12/1990',
        deathDate: '1990',
        livingStatus: 'deceased',
      }),
    ).toBeNull();
  });
});

const samplePeopleList: Person[] = [
  { id: 'grandpa', fullName: 'Nguyễn Văn Tổ', gender: 'male', livingStatus: 'deceased', birthYear: 1920, deathYear: 1995, generation: 1, branch: 'Chi trưởng' },
  { id: 'grandma', fullName: 'Trần Thị An', gender: 'female', livingStatus: 'deceased', birthYear: 1924, deathYear: 2002, generation: 1, branch: 'Chi trưởng' },
  { id: 'bac', fullName: 'Nguyễn Văn Bắc', gender: 'male', livingStatus: 'deceased', birthYear: 1945, deathYear: 2018, generation: 2, branch: 'Chi trưởng' },
  { id: 'father', fullName: 'Nguyễn Văn Bình', gender: 'male', livingStatus: 'living', birthYear: 1950, generation: 2, branch: 'Chi trưởng' },
  { id: 'mother', fullName: 'Lê Thị Hoa', gender: 'female', livingStatus: 'living', birthYear: 1954, generation: 2, branch: 'Chi trưởng' },
  { id: 'chu', fullName: 'Nguyễn Văn Cường', gender: 'male', livingStatus: 'living', birthYear: 1958, generation: 2, branch: 'Chi thứ' },
  { id: 'co', fullName: 'Nguyễn Thị Dung', gender: 'female', livingStatus: 'living', birthYear: 1960, generation: 2, branch: 'Chi thứ' },
  { id: 'maternal_grandpa', fullName: 'Lê Văn Tâm', gender: 'male', livingStatus: 'deceased', birthYear: 1925, deathYear: 1999, generation: 1, branch: 'Ngoại' },
  { id: 'di', fullName: 'Lê Thị Lan', gender: 'female', livingStatus: 'living', birthYear: 1959, generation: 2, branch: 'Ngoại' },
  { id: 'cau', fullName: 'Lê Văn Minh', gender: 'male', livingStatus: 'living', birthYear: 1952, generation: 2, branch: 'Ngoại' },
  { id: 'older_brother', fullName: 'Nguyễn Minh Anh', gender: 'male', livingStatus: 'living', birthYear: 1978, generation: 3, branch: 'Chi trưởng' },
  { id: 'older_sister', fullName: 'Nguyễn Thị Mai', gender: 'female', livingStatus: 'living', birthYear: 1980, generation: 3, branch: 'Chi trưởng' },
  { id: 'me', fullName: 'Nguyễn Minh Châu', gender: 'female', livingStatus: 'living', birthYear: 1985, generation: 3, branch: 'Chi trưởng' },
  { id: 'younger_sibling', fullName: 'Nguyễn Minh Đức', gender: 'male', livingStatus: 'living', birthYear: 1989, generation: 3, branch: 'Chi trưởng' },
  { id: 'husband', fullName: 'Trần Văn Dũng', gender: 'male', livingStatus: 'living', birthYear: 1983, generation: 3, branch: 'Chi trưởng' },
  { id: 'child', fullName: 'Trần Minh Khôi', gender: 'male', livingStatus: 'living', birthYear: 2012, generation: 4, branch: 'Chi trưởng' },
  { id: 'grandchild', fullName: 'Trần An Nhiên', gender: 'female', livingStatus: 'living', birthYear: 2040, generation: 5, branch: 'Chi trưởng' },
  { id: 'isolated', fullName: 'Nguyễn Vô Danh', gender: 'unknown', livingStatus: 'unknown', generation: 1, branch: 'Khác' },
];

const people = new Map<string, Person>(samplePeopleList.map((p) => [p.id, p]));

const parentChildEdges: ParentChildEdge[] = [
  { parentId: 'grandpa', childId: 'bac', relationshipType: 'biological' },
  { parentId: 'grandpa', childId: 'father', relationshipType: 'biological' },
  { parentId: 'grandpa', childId: 'chu', relationshipType: 'biological' },
  { parentId: 'grandpa', childId: 'co', relationshipType: 'biological' },
  { parentId: 'grandma', childId: 'father', relationshipType: 'biological' },
  { parentId: 'maternal_grandpa', childId: 'mother', relationshipType: 'biological' },
  { parentId: 'maternal_grandpa', childId: 'di', relationshipType: 'biological' },
  { parentId: 'maternal_grandpa', childId: 'cau', relationshipType: 'biological' },
  { parentId: 'father', childId: 'older_brother', relationshipType: 'biological' },
  { parentId: 'father', childId: 'older_sister', relationshipType: 'biological' },
  { parentId: 'father', childId: 'me', relationshipType: 'biological' },
  { parentId: 'father', childId: 'younger_sibling', relationshipType: 'biological' },
  { parentId: 'mother', childId: 'me', relationshipType: 'biological' },
  { parentId: 'me', childId: 'child', relationshipType: 'biological' },
  { parentId: 'child', childId: 'grandchild', relationshipType: 'biological' },
];

const unionEdges: UnionEdge[] = [
  { id: 'u1', partnerAId: 'grandpa', partnerBId: 'grandma', type: 'marriage' },
  { id: 'u2', partnerAId: 'father', partnerBId: 'mother', type: 'marriage' },
  { id: 'u3', partnerAId: 'me', partnerBId: 'husband', type: 'marriage' },
];

describe('graph invariants', () => {
  it('allows valid parent-child edges and rejects self, duplicate, missing, and cycle edges', () => {
    const ids = new Set(people.keys());
    expect(canAddParentChildEdge('mother', 'older_brother', parentChildEdges, ids).ok).toBe(true);
    expect(canAddParentChildEdge('me', 'me', parentChildEdges, ids).reason).toBe('self_link');
    expect(canAddParentChildEdge('father', 'me', parentChildEdges, ids).reason).toBe('duplicate_edge');
    expect(canAddParentChildEdge('ghost', 'me', parentChildEdges, ids).reason).toBe('missing_person');
    expect(canAddParentChildEdge('grandchild', 'grandpa', parentChildEdges, ids).reason).toBe('cycle_detected');
  });

  it('rejects self-union and duplicate union regardless of partner order', () => {
    const ids = new Set(people.keys());
    expect(canAddUnionEdge('me', 'me', unionEdges, ids).reason).toBe('self_link');
    expect(canAddUnionEdge('husband', 'me', unionEdges, ids).reason).toBe('duplicate_edge');
    expect(canAddUnionEdge('chu', 'di', unionEdges, ids).ok).toBe(true);
  });

  it('detects cycles in corrupted edge lists', () => {
    expect(hasCycle(parentChildEdges)).toBe(false);
    expect(
      hasCycle([
        ...parentChildEdges,
        { parentId: 'child', childId: 'father', relationshipType: 'biological' },
      ]),
    ).toBe(true);
  });

  it('calculates generations and projects a root-scoped subgraph', () => {
    const gens = calculateGenerations(samplePeopleList, parentChildEdges, unionEdges);
    expect(gens.get('grandpa')).toBe(1);
    expect(gens.get('father')).toBe(2);
    expect(gens.get('me')).toBe(3);
    expect(gens.get('husband')).toBe(3);
    expect(gens.get('child')).toBe(4);

    const projection = projectSubgraphByRoot('father', samplePeopleList, parentChildEdges, unionEdges, 2);
    const ids = new Set(projection.people.map((p) => p.id));
    expect(ids.has('father')).toBe(true);
    expect(ids.has('mother')).toBe(true);
    expect(ids.has('me')).toBe(true);
    expect(ids.has('child')).toBe(false);
  });

  it('projects every available generation when no generation count is supplied', () => {
    const chain = Array.from({ length: 12 }, (_, index): Person => ({
      id: `generation-${index + 1}`,
      fullName: `Thành viên ${index + 1}`,
      gender: 'unknown',
      livingStatus: 'unknown',
      generation: index + 1,
      branch: 'Chi trưởng',
    }));
    const edges: ParentChildEdge[] = chain.slice(1).map((child, index) => ({
      parentId: chain[index].id,
      childId: child.id,
      relationshipType: 'biological',
    }));

    const projection = projectSubgraphByRoot(chain[0].id, chain, edges, []);

    expect(projection.people).toHaveLength(12);
    expect(projection.generations[chain[11].id]).toBe(12);
  });
});

describe('kinship path and Vietnamese labels', () => {
  it('resolves direct relationships', () => {
    expect(describeKinship(findKinshipPath('me', 'me', parentChildEdges, unionEdges), people)).toBe('Tôi');
    expect(describeKinship(findKinshipPath('me', 'father', parentChildEdges, unionEdges), people)).toBe('Cha');
    expect(describeKinship(findKinshipPath('me', 'mother', parentChildEdges, unionEdges), people)).toBe('Mẹ');
    expect(describeKinship(findKinshipPath('me', 'child', parentChildEdges, unionEdges), people)).toBe('Con');
    expect(describeKinship(findKinshipPath('me', 'husband', parentChildEdges, unionEdges), people)).toBe('Chồng');
    expect(describeKinship(findKinshipPath('husband', 'me', parentChildEdges, unionEdges), people)).toBe('Vợ');
  });

  it('resolves grandparents, grandchildren, and siblings', () => {
    expect(describeKinship(findKinshipPath('me', 'grandpa', parentChildEdges, unionEdges), people)).toBe('Ông');
    expect(describeKinship(findKinshipPath('me', 'grandma', parentChildEdges, unionEdges), people)).toBe('Bà');
    expect(describeKinship(findKinshipPath('me', 'grandchild', parentChildEdges, unionEdges), people)).toBe('Cháu');
    expect(describeKinship(findKinshipPath('me', 'older_brother', parentChildEdges, unionEdges), people)).toBe('Anh');
    expect(describeKinship(findKinshipPath('me', 'older_sister', parentChildEdges, unionEdges), people)).toBe('Chị');
    expect(describeKinship(findKinshipPath('me', 'younger_sibling', parentChildEdges, unionEdges), people)).toBe('Em');
  });

  it('resolves bác, chú, cô, dì, cậu', () => {
    expect(describeKinship(findKinshipPath('me', 'bac', parentChildEdges, unionEdges), people)).toBe('Bác');
    expect(describeKinship(findKinshipPath('me', 'chu', parentChildEdges, unionEdges), people)).toBe('Chú');
    expect(describeKinship(findKinshipPath('me', 'co', parentChildEdges, unionEdges), people)).toBe('Cô');
    expect(describeKinship(findKinshipPath('me', 'di', parentChildEdges, unionEdges), people)).toBe('Dì');
    expect(describeKinship(findKinshipPath('me', 'cau', parentChildEdges, unionEdges), people)).toBe('Cậu');
  });

  it('returns unknown with path for disconnected, depth-limited, or uncertain relationships', () => {
    expect(findKinshipPath('me', 'isolated', parentChildEdges, unionEdges)).toBeNull();
    expect(findKinshipPath('grandpa', 'grandchild', parentChildEdges, unionEdges, 2)).toBeNull();

    const indirect = resolveKinship(findKinshipPath('husband', 'bac', parentChildEdges, unionEdges), people);
    expect(indirect.status).toBe('unknown');
    expect(indirect.label).toBe('Chưa xác định');
    expect(indirect.path).not.toBeNull();
    expect(indirect.steps.length).toBeGreaterThan(0);
  });
});

describe('privacy rules', () => {
  const admin: Membership = { id: 'm1', clanId: 'c1', userId: 'u1', role: 'admin', status: 'active', createdAt: '', updatedAt: '' };
  const member: Membership = { id: 'm2', clanId: 'c1', userId: 'u2', role: 'member', status: 'active', createdAt: '', updatedAt: '' };
  const pending: Membership = { id: 'm3', clanId: 'c1', userId: 'u3', role: 'member', status: 'pending', createdAt: '', updatedAt: '' };

  it('protects living people by default while showing deceased public records to active members', () => {
    const living = people.get('me')!;
    const deceased = people.get('grandpa')!;

    expect(canViewPersonFull(living, admin)).toBe(true);
    expect(canViewPersonFull(living, member)).toBe(false);
    expect(canViewPersonFull(deceased, member)).toBe(true);
    expect(canViewPersonFull(deceased, pending)).toBe(false);

    const redacted = redactPersonForMembership(living, member);
    expect(redacted.isRedacted).toBe(true);
    expect(redacted.birthYear).toBeUndefined();
    expect(redacted.fullName).toBe(living.fullName);
  });

  it('filters private events and media', () => {
    const privateEvent: FamilyEvent = { id: 'e1', clanId: 'c1', personId: 'me', type: 'milestone', title: 'Riêng tư', privacyLevel: 'private', createdAt: '' };
    const publicEvent: FamilyEvent = { id: 'e2', clanId: 'c1', personId: 'grandpa', type: 'death', title: 'Ngày mất', privacyLevel: 'members_only', createdAt: '' };
    const privateMedia: MediaAsset = { id: 'md1', clanId: 'c1', type: 'image', url: 'https://example.com/a.jpg', privacyLevel: 'private', createdAt: '' };

    expect(canViewEvent(privateEvent, member)).toBe(false);
    expect(canViewEvent(privateEvent, admin)).toBe(true);
    expect(canViewEvent(publicEvent, member)).toBe(true);
    expect(canViewMedia(privateMedia, member)).toBe(false);
    expect(canViewMedia(privateMedia, admin)).toBe(true);
  });
});

describe('data health and export/import validation', () => {
  it('detects isolated person, invalid dates, duplicates, and cycles', () => {
    const issues = checkDataHealth(
      [
        ...samplePeopleList,
        { id: 'dup', fullName: 'Nguyễn Văn Bình', gender: 'male', livingStatus: 'living', birthYear: 1950, deathYear: 1940, generation: 2, branch: 'Chi trưởng' },
      ],
      [
        ...parentChildEdges,
        { parentId: 'father', childId: 'me', relationshipType: 'biological' },
        { parentId: 'child', childId: 'grandpa', relationshipType: 'biological' },
      ],
      unionEdges,
    );

    const codes = new Set(issues.map((i) => i.code));
    expect(codes.has('isolated_person')).toBe(true);
    expect(codes.has('invalid_date_range')).toBe(true);
    expect(codes.has('potential_duplicate_person')).toBe(true);
    expect(codes.has('duplicate_relationship')).toBe(true);
    expect(codes.has('cycle_detected')).toBe(true);
  });

  it('validates exported bundles on dry-run import', () => {
    const bundle = createClanExportBundle({
      clan: { id: 'c1', name: 'Dòng họ Nguyễn', slug: 'nguyen', createdAt: '', updatedAt: '' },
      people: samplePeopleList,
      parentChildEdges,
      unionEdges,
    });

    const summary = validateImportBundle(bundle);
    expect(summary.valid).toBe(true);
    expect(summary.counts.people).toBe(samplePeopleList.length);
    expect(summary.counts.anonymousGraves).toBe(0);

    const badSummary = validateImportBundle({ schemaVersion: 99 });
    expect(badSummary.valid).toBe(false);
    expect(badSummary.errors.length).toBeGreaterThan(0);
  });

  it('accepts legacy bundles without anonymous graves and validates grave identities', () => {
    const bundle = createClanExportBundle({
      clan: { id: 'c1', name: 'Dòng họ Nguyễn', slug: 'nguyen', createdAt: '', updatedAt: '' },
      people: samplePeopleList,
      parentChildEdges,
      unionEdges,
      anonymousGraves: [{
        id: 'grave-original',
        number: 7,
        clanId: 'c1',
        burialAddress: 'Nghĩa trang phía đông',
        createdAt: '',
      }],
    });

    expect(validateImportBundle(bundle).counts.anonymousGraves).toBe(1);
    const { anonymousGraves: _removed, ...legacyBundle } = bundle;
    expect(validateImportBundle(legacyBundle).valid).toBe(true);
    expect(validateImportBundle({
      ...bundle,
      anonymousGraves: [{ ...bundle.anonymousGraves?.[0], id: '', number: 0 }],
    }).valid).toBe(false);
  });
});
