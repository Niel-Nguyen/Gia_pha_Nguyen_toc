import type {
  KinshipCode,
  KinshipEdge,
  KinshipPath,
  KinshipResult,
  KinshipStepDescription,
  ParentChildEdge,
  Person,
  UnionEdge,
} from './types';
import { parseYearFromDate } from './graph';

export function buildKinshipEdges(
  parentChildEdges: ParentChildEdge[],
  unionEdges: UnionEdge[],
): KinshipEdge[] {
  const edges: KinshipEdge[] = [];

  for (const edge of parentChildEdges) {
    edges.push({ from: edge.childId, to: edge.parentId, kind: 'parent' });
    edges.push({ from: edge.parentId, to: edge.childId, kind: 'child' });
  }

  for (const edge of unionEdges) {
    edges.push({ from: edge.partnerAId, to: edge.partnerBId, kind: 'spouse' });
    edges.push({ from: edge.partnerBId, to: edge.partnerAId, kind: 'spouse' });
  }

  return edges;
}

export function findKinshipPath(
  fromId: string,
  toId: string,
  parentChildEdges: ParentChildEdge[],
  unionEdges: UnionEdge[],
  maxDepth = 12,
): KinshipPath | null {
  if (fromId === toId) return { personIds: [fromId], edges: [] };

  const edges = buildKinshipEdges(parentChildEdges, unionEdges);
  const adjacency = new Map<string, KinshipEdge[]>();

  for (const edge of edges) {
    const current = adjacency.get(edge.from) ?? [];
    current.push(edge);
    adjacency.set(edge.from, current);
  }

  const queue: Array<{ id: string; path: KinshipPath }> = [
    { id: fromId, path: { personIds: [fromId], edges: [] } },
  ];
  const visited = new Set([fromId]);

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;

    for (const edge of adjacency.get(current.id) ?? []) {
      if (visited.has(edge.to)) continue;
      const nextPath: KinshipPath = {
        personIds: [...current.path.personIds, edge.to],
        edges: [...current.path.edges, edge],
      };
      if (edge.to === toId) return nextPath;
      if (nextPath.edges.length < maxDepth) {
        visited.add(edge.to);
        queue.push({ id: edge.to, path: nextPath });
      }
    }
  }

  return null;
}

function getBirthYear(person?: Person): number | undefined {
  if (!person) return undefined;
  return person.birthYear ?? parseYearFromDate(person.birthDate);
}

function describeSteps(
  path: KinshipPath | null,
  people: Map<string, Person>,
): KinshipStepDescription[] {
  if (!path) return [];
  return path.edges.map((edge) => {
    const target = people.get(edge.to);
    const targetGender = target?.gender;
    let label = 'Người thân';
    if (edge.kind === 'parent') {
      label = targetGender === 'female' ? 'Mẹ' : targetGender === 'male' ? 'Cha' : 'Cha/mẹ';
    } else if (edge.kind === 'child') {
      label = 'Con';
    } else if (edge.kind === 'spouse') {
      label = targetGender === 'female' ? 'Vợ' : targetGender === 'male' ? 'Chồng' : 'Vợ/chồng';
    }
    return {
      fromId: edge.from,
      toId: edge.to,
      kind: edge.kind,
      label,
    };
  });
}

function resolveSibling(
  source: Person | undefined,
  target: Person | undefined,
): { code: KinshipCode; label: string; status: 'known' | 'unknown'; reason?: string } {
  const sourceYear = getBirthYear(source);
  const targetYear = getBirthYear(target);
  const targetGender = target?.gender;

  if (sourceYear !== undefined && targetYear !== undefined && sourceYear !== targetYear) {
    if (targetYear < sourceYear) {
      if (targetGender === 'male') return { code: 'older_brother', label: 'Anh', status: 'known' };
      if (targetGender === 'female') return { code: 'older_sister', label: 'Chị', status: 'known' };
      return { code: 'sibling', label: 'Anh/chị', status: 'unknown', reason: 'Thiếu thông tin giới tính để phân biệt anh/chị.' };
    }
    return { code: 'younger_sibling', label: 'Em', status: 'known' };
  }

  return {
    code: 'sibling',
    label: 'Anh/chị/em',
    status: 'unknown',
    reason: 'Thiếu năm sinh để xác định vai vế anh/chị/em.',
  };
}

function resolveParentSibling(
  linkingParent: Person | undefined,
  target: Person | undefined,
): { code: KinshipCode; label: string; status: 'known' | 'unknown'; reason?: string } {
  const parentYear = getBirthYear(linkingParent);
  const targetYear = getBirthYear(target);
  const parentGender = linkingParent?.gender;
  const targetGender = target?.gender;

  if (!targetGender || targetGender === 'unknown' || targetGender === 'other') {
    return {
      code: 'uncle_aunt',
      label: 'Bác/chú/cô/dì',
      status: 'unknown',
      reason: 'Thiếu thông tin giới tính của người thân.',
    };
  }

  const isOlderThanParent =
    parentYear !== undefined && targetYear !== undefined && targetYear < parentYear;
  const isYoungerThanParent =
    parentYear !== undefined && targetYear !== undefined && targetYear > parentYear;

  // Maternal side
  if (parentGender === 'female') {
    if (targetGender === 'female') {
      return { code: 'aunt_di', label: 'Dì', status: 'known' };
    }
    if (targetGender === 'male') {
      return { code: 'uncle_cau', label: 'Cậu', status: 'known' };
    }
  }

  // Paternal side
  if (parentGender === 'male') {
    if (targetGender === 'female') {
      return { code: 'aunt_co', label: 'Cô', status: 'known' };
    }
    if (targetGender === 'male') {
      if (isOlderThanParent) return { code: 'uncle_bac', label: 'Bác', status: 'known' };
      if (isYoungerThanParent) return { code: 'uncle_chu', label: 'Chú', status: 'known' };
      return {
        code: 'uncle_aunt',
        label: 'Bác/chú',
        status: 'unknown',
        reason: 'Thiếu năm sinh để phân biệt bác hay chú.',
      };
    }
  }

  // Parent gender unknown
  return {
    code: 'uncle_aunt',
    label: targetGender === 'female' ? 'Cô/dì' : 'Bác/chú/cậu',
    status: 'unknown',
    reason: 'Chưa xác định bên nội hay bên ngoại do thiếu giới tính của cha/mẹ.',
  };
}

/**
 * Pure kinship resolver returning status, canonical code, Vietnamese label,
 * raw path and human-readable step descriptions. Never guesses when metadata
 * is insufficient.
 */
export function resolveKinship(
  path: KinshipPath | null,
  people: Map<string, Person>,
): KinshipResult {
  if (!path) {
    return {
      status: 'unknown',
      code: 'unknown',
      label: 'Chưa xác định',
      path: null,
      steps: [],
      reason: 'Không tìm thấy đường quan hệ trong phạm vi tìm kiếm.',
    };
  }

  if (path.personIds.length === 1) {
    return {
      status: 'self',
      code: 'self',
      label: 'Tôi',
      path,
      steps: [],
    };
  }

  const source = people.get(path.personIds[0] ?? '');
  const target = people.get(path.personIds.at(-1) ?? '');
  const kinds = path.edges.map((edge) => edge.kind);
  const steps = describeSteps(path, people);
  const targetGender = target?.gender;

  // Direct 1-hop relationships
  if (kinds.length === 1) {
    if (kinds[0] === 'parent') {
      if (targetGender === 'male') return { status: 'known', code: 'father', label: 'Cha', path, steps };
      if (targetGender === 'female') return { status: 'known', code: 'mother', label: 'Mẹ', path, steps };
      return {
        status: 'unknown',
        code: 'parent',
        label: 'Cha/mẹ',
        path,
        steps,
        reason: 'Thiếu thông tin giới tính để phân biệt cha/mẹ.',
      };
    }
    if (kinds[0] === 'child') {
      return { status: 'known', code: 'child', label: 'Con', path, steps };
    }
    if (kinds[0] === 'spouse') {
      if (targetGender === 'male') return { status: 'known', code: 'husband', label: 'Chồng', path, steps };
      if (targetGender === 'female') return { status: 'known', code: 'wife', label: 'Vợ', path, steps };
      return {
        status: 'unknown',
        code: 'spouse',
        label: 'Vợ/chồng',
        path,
        steps,
        reason: 'Thiếu thông tin giới tính để phân biệt vợ/chồng.',
      };
    }
  }

  // Ancestors (parent -> parent -> ...)
  if (kinds.every((kind) => kind === 'parent')) {
    if (kinds.length === 2) {
      if (targetGender === 'male') return { status: 'known', code: 'grandfather', label: 'Ông', path, steps };
      if (targetGender === 'female') return { status: 'known', code: 'grandmother', label: 'Bà', path, steps };
      return {
        status: 'unknown',
        code: 'grandparent',
        label: 'Ông/bà',
        path,
        steps,
        reason: 'Thiếu thông tin giới tính để phân biệt ông/bà.',
      };
    }
    return { status: 'known', code: 'great_grandparent', label: 'Tổ tiên', path, steps };
  }

  // Descendants (child -> child -> ...)
  if (kinds.every((kind) => kind === 'child')) {
    if (kinds.length === 2) {
      return { status: 'known', code: 'grandchild', label: 'Cháu', path, steps };
    }
    return { status: 'known', code: 'descendant', label: 'Hậu duệ', path, steps };
  }

  // Siblings: parent -> child
  if (kinds.length === 2 && kinds[0] === 'parent' && kinds[1] === 'child') {
    const sibling = resolveSibling(source, target);
    return { ...sibling, path, steps };
  }

  // Uncle/Aunt (parent's sibling): parent -> parent -> child
  if (
    kinds.length === 3 &&
    kinds[0] === 'parent' &&
    kinds[1] === 'parent' &&
    kinds[2] === 'child'
  ) {
    const linkingParent = people.get(path.personIds[1] ?? '');
    const result = resolveParentSibling(linkingParent, target);
    return { ...result, path, steps };
  }

  // Extended / uncertain paths return unknown with full path instead of guessing
  return {
    status: 'unknown',
    code: 'unknown',
    label: 'Chưa xác định',
    path,
    steps,
    reason: 'Quan hệ gián tiếp; xem đường đi từng bước để đối chiếu vai vế.',
  };
}

/**
 * Convenience string label helper retained for backward compatibility.
 */
export function describeKinship(
  path: KinshipPath | null,
  people: Map<string, Person>,
): string {
  return resolveKinship(path, people).label;
}
