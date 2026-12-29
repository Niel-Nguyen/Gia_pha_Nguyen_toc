import type {
  DataHealthIssue,
  EdgeValidationResult,
  GraphProjection,
  ParentChildEdge,
  Person,
  UnionEdge,
} from './types';
import { parseGenealogyDate } from './dates';

function buildChildrenAdjacency(parentChildEdges: ParentChildEdge[]): Map<string, string[]> {
  const adjacency = new Map<string, string[]>();
  for (const edge of parentChildEdges) {
    const children = adjacency.get(edge.parentId) ?? [];
    children.push(edge.childId);
    adjacency.set(edge.parentId, children);
  }
  return adjacency;
}

function buildParentsAdjacency(parentChildEdges: ParentChildEdge[]): Map<string, string[]> {
  const adjacency = new Map<string, string[]>();
  for (const edge of parentChildEdges) {
    const parents = adjacency.get(edge.childId) ?? [];
    parents.push(edge.parentId);
    adjacency.set(edge.childId, parents);
  }
  return adjacency;
}

/**
 * Checks whether adding parentId -> childId creates a directed cycle.
 * A cycle occurs iff childId can already reach parentId via descendant edges.
 */
export function wouldCreateCycle(
  parentId: string,
  childId: string,
  parentChildEdges: ParentChildEdge[],
): boolean {
  if (parentId === childId) return true;

  const childrenMap = buildChildrenAdjacency(parentChildEdges);
  const stack = [childId];
  const visited = new Set<string>();

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || visited.has(current)) continue;
    if (current === parentId) return true;
    visited.add(current);

    for (const next of childrenMap.get(current) ?? []) {
      if (!visited.has(next)) {
        stack.push(next);
      }
    }
  }

  return false;
}

/**
 * Detects whether the existing parent-child graph contains any directed cycle.
 */
export function findCycleNodeIds(parentChildEdges: ParentChildEdge[]): string[] {
  const childrenMap = buildChildrenAdjacency(parentChildEdges);
  const nodes = new Set<string>();
  for (const edge of parentChildEdges) {
    nodes.add(edge.parentId);
    nodes.add(edge.childId);
  }

  // 0 = unvisited, 1 = visiting, 2 = visited
  const state = new Map<string, 0 | 1 | 2>();
  const cycleNodes = new Set<string>();
  const path: string[] = [];

  function dfs(node: string): void {
    state.set(node, 1);
    path.push(node);

    for (const child of childrenMap.get(node) ?? []) {
      const childState = state.get(child) ?? 0;
      if (childState === 1) {
        const startIdx = path.indexOf(child);
        if (startIdx >= 0) {
          for (let i = startIdx; i < path.length; i += 1) {
            cycleNodes.add(path[i]!);
          }
        }
      } else if (childState === 0) {
        dfs(child);
      }
    }

    path.pop();
    state.set(node, 2);
  }

  for (const node of nodes) {
    if ((state.get(node) ?? 0) === 0) {
      dfs(node);
    }
  }

  return Array.from(cycleNodes);
}

export function hasCycle(parentChildEdges: ParentChildEdge[]): boolean {
  return findCycleNodeIds(parentChildEdges).length > 0;
}

export function hasDuplicateParentChildEdge(
  parentId: string,
  childId: string,
  parentChildEdges: ParentChildEdge[],
): boolean {
  return parentChildEdges.some(
    (edge) => edge.parentId === parentId && edge.childId === childId,
  );
}

export function hasDuplicateUnionEdge(
  partnerAId: string,
  partnerBId: string,
  unionEdges: UnionEdge[],
): boolean {
  return unionEdges.some(
    (edge) =>
      (edge.partnerAId === partnerAId && edge.partnerBId === partnerBId) ||
      (edge.partnerAId === partnerBId && edge.partnerBId === partnerAId),
  );
}

export function canAddParentChildEdge(
  parentId: string,
  childId: string,
  parentChildEdges: ParentChildEdge[],
  knownPersonIds?: Set<string>,
): EdgeValidationResult {
  if (!parentId || !childId) {
    return {
      ok: false,
      reason: 'invalid_input',
      message: 'Thiếu thông tin cha/mẹ hoặc con.',
    };
  }

  if (parentId === childId) {
    return {
      ok: false,
      reason: 'self_link',
      message: 'Một người không thể là cha/mẹ của chính mình.',
    };
  }

  if (knownPersonIds && (!knownPersonIds.has(parentId) || !knownPersonIds.has(childId))) {
    return {
      ok: false,
      reason: 'missing_person',
      message: 'Không tìm thấy thành viên trong dòng họ.',
    };
  }

  if (hasDuplicateParentChildEdge(parentId, childId, parentChildEdges)) {
    return {
      ok: false,
      reason: 'duplicate_edge',
      message: 'Quan hệ cha/mẹ – con này đã tồn tại.',
    };
  }

  if (wouldCreateCycle(parentId, childId, parentChildEdges)) {
    return {
      ok: false,
      reason: 'cycle_detected',
      message: 'Không thể thêm quan hệ vì sẽ tạo vòng lặp tổ tiên.',
    };
  }

  return { ok: true };
}

export function canAddUnionEdge(
  partnerAId: string,
  partnerBId: string,
  unionEdges: UnionEdge[],
  knownPersonIds?: Set<string>,
): EdgeValidationResult {
  if (!partnerAId || !partnerBId) {
    return {
      ok: false,
      reason: 'invalid_input',
      message: 'Thiếu thông tin hai người trong quan hệ hôn phối.',
    };
  }

  if (partnerAId === partnerBId) {
    return {
      ok: false,
      reason: 'self_link',
      message: 'Một người không thể tự kết hôn với chính mình.',
    };
  }

  if (knownPersonIds && (!knownPersonIds.has(partnerAId) || !knownPersonIds.has(partnerBId))) {
    return {
      ok: false,
      reason: 'missing_person',
      message: 'Không tìm thấy thành viên trong dòng họ.',
    };
  }

  if (hasDuplicateUnionEdge(partnerAId, partnerBId, unionEdges)) {
    return {
      ok: false,
      reason: 'duplicate_edge',
      message: 'Quan hệ vợ/chồng này đã tồn tại.',
    };
  }

  return { ok: true };
}

/**
 * Calculates generation numbers starting from root ancestors (generation 1),
 * aligning spouses into the same generation when one spouse has no parents.
 */
export function calculateGenerations(
  people: Person[],
  parentChildEdges: ParentChildEdge[],
  unionEdges: UnionEdge[] = [],
): Map<string, number> {
  const generations = new Map<string, number>();
  const parentsMap = buildParentsAdjacency(parentChildEdges);
  const childrenMap = buildChildrenAdjacency(parentChildEdges);
  const spouseMap = new Map<string, string[]>();

  for (const union of unionEdges) {
    const listA = spouseMap.get(union.partnerAId) ?? [];
    listA.push(union.partnerBId);
    spouseMap.set(union.partnerAId, listA);

    const listB = spouseMap.get(union.partnerBId) ?? [];
    listB.push(union.partnerAId);
    spouseMap.set(union.partnerBId, listB);
  }

  const allIds = people.map((p) => p.id);
  const inDegree = new Map<string, number>();
  for (const id of allIds) {
    const parents = (parentsMap.get(id) ?? []).filter((pid) => people.some((p) => p.id === pid));
    inDegree.set(id, parents.length);
  }

  const queue: string[] = [];
  for (const id of allIds) {
    if ((inDegree.get(id) ?? 0) === 0) {
      generations.set(id, 1);
      queue.push(id);
    }
  }

  // Guard against cycles by bounding visit counts
  const visitedCount = new Map<string, number>();
  const maxVisits = Math.max(allIds.length + 1, 2);

  while (queue.length > 0) {
    const current = queue.shift()!;
    const count = (visitedCount.get(current) ?? 0) + 1;
    if (count > maxVisits) continue;
    visitedCount.set(current, count);

    const currentGen = generations.get(current) ?? 1;
    for (const childId of childrenMap.get(current) ?? []) {
      const nextGen = currentGen + 1;
      const existingGen = generations.get(childId) ?? 0;
      if (nextGen > existingGen) {
        generations.set(childId, nextGen);
      }
      const nextDeg = (inDegree.get(childId) ?? 1) - 1;
      inDegree.set(childId, nextDeg);
      if (nextDeg <= 0) {
        queue.push(childId);
      }
    }
  }

  // Align spouses who didn't have blood ancestors determining a deeper generation
  let changed = true;
  let iterations = 0;
  while (changed && iterations < 5) {
    changed = false;
    iterations += 1;
    for (const person of people) {
      const hasParents = (parentsMap.get(person.id) ?? []).length > 0;
      if (hasParents) continue;
      const myGen = generations.get(person.id) ?? 1;
      for (const spouseId of spouseMap.get(person.id) ?? []) {
        const spouseGen = generations.get(spouseId);
        if (spouseGen && spouseGen > myGen) {
          generations.set(person.id, spouseGen);
          changed = true;
        }
      }
    }
  }

  // Ensure disconnected or cyclic people still receive a deterministic generation
  for (const person of people) {
    if (!generations.has(person.id)) {
      generations.set(person.id, person.generation > 0 ? person.generation : 1);
    }
  }

  return generations;
}

/**
 * Projects a root-scoped subgraph around rootPersonId covering the requested
 * generation count (including spouses of included people).
 */
export function projectSubgraphByRoot(
  rootPersonId: string,
  people: Person[],
  parentChildEdges: ParentChildEdge[],
  unionEdges: UnionEdge[],
  maxGenerations = Number.MAX_SAFE_INTEGER,
): GraphProjection {
  const peopleById = new Map(people.map((p) => [p.id, p]));
  const calculated = calculateGenerations(people, parentChildEdges, unionEdges);

  if (!peopleById.has(rootPersonId)) {
    return {
      rootPersonId,
      maxGenerations,
      people: [],
      parentChildEdges: [],
      unionEdges: [],
      generations: {},
    };
  }

  const childrenMap = buildChildrenAdjacency(parentChildEdges);
  const includedIds = new Set<string>([rootPersonId]);
  const queue: Array<{ id: string; depth: number }> = [{ id: rootPersonId, depth: 0 }];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.depth >= maxGenerations - 1) continue;

    for (const childId of childrenMap.get(current.id) ?? []) {
      if (!peopleById.has(childId) || includedIds.has(childId)) continue;
      includedIds.add(childId);
      queue.push({ id: childId, depth: current.depth + 1 });
    }
  }

  // Include spouses attached to anyone in the projected tree
  const spouseAdditions: string[] = [];
  for (const union of unionEdges) {
    if (includedIds.has(union.partnerAId) && peopleById.has(union.partnerBId)) {
      spouseAdditions.push(union.partnerBId);
    }
    if (includedIds.has(union.partnerBId) && peopleById.has(union.partnerAId)) {
      spouseAdditions.push(union.partnerAId);
    }
  }
  for (const spouseId of spouseAdditions) {
    includedIds.add(spouseId);
  }

  const projectedPeople = people.filter((p) => includedIds.has(p.id));
  const projectedParentChild = parentChildEdges.filter(
    (e) => includedIds.has(e.parentId) && includedIds.has(e.childId),
  );
  const projectedUnions = unionEdges.filter(
    (u) => includedIds.has(u.partnerAId) && includedIds.has(u.partnerBId),
  );

  const generationsObj: Record<string, number> = {};
  const rootGen = calculated.get(rootPersonId) ?? 1;
  for (const person of projectedPeople) {
    const rawGen = calculated.get(person.id) ?? person.generation;
    generationsObj[person.id] = Math.max(1, rawGen - rootGen + 1);
  }

  return {
    rootPersonId,
    maxGenerations,
    people: projectedPeople,
    parentChildEdges: projectedParentChild,
    unionEdges: projectedUnions,
    generations: generationsObj,
  };
}

export function findIsolatedPersonIds(
  people: Person[],
  parentChildEdges: ParentChildEdge[],
  unionEdges: UnionEdge[],
): string[] {
  const connected = new Set<string>();
  for (const edge of parentChildEdges) {
    connected.add(edge.parentId);
    connected.add(edge.childId);
  }
  for (const union of unionEdges) {
    connected.add(union.partnerAId);
    connected.add(union.partnerBId);
  }
  return people.filter((p) => !connected.has(p.id)).map((p) => p.id);
}

export function parseYearFromDate(value?: string): number | undefined {
  if (!value) return undefined;
  return parseGenealogyDate(value)?.year;
}

export function validatePersonDates(person: {
  birthYear?: number;
  deathYear?: number;
  birthDate?: string;
  deathDate?: string;
  livingStatus: Person['livingStatus'];
}): string | null {
  const birthYear = person.birthYear ?? parseYearFromDate(person.birthDate);
  const deathYear = person.deathYear ?? parseYearFromDate(person.deathDate);
  const currentYear = new Date().getFullYear();

  if (person.birthDate?.trim() && !parseGenealogyDate(person.birthDate)) {
    return 'Ngày sinh cần theo định dạng ngày/tháng/năm, tháng/năm hoặc năm.';
  }
  if (person.deathDate?.trim() && !parseGenealogyDate(person.deathDate)) {
    return 'Ngày mất cần theo định dạng ngày/tháng/năm, tháng/năm hoặc năm.';
  }
  if (birthYear !== undefined && (birthYear < 1000 || birthYear > currentYear + 1)) {
    return `Năm sinh (${birthYear}) không hợp lệ.`;
  }
  if (deathYear !== undefined && (deathYear < 1000 || deathYear > currentYear + 1)) {
    return `Năm mất (${deathYear}) không hợp lệ.`;
  }
  if (birthYear !== undefined && deathYear !== undefined && deathYear < birthYear) {
    return 'Năm mất không được nhỏ hơn năm sinh.';
  }
  if (birthYear !== undefined && deathYear !== undefined && deathYear - birthYear > 130) {
    return 'Khoảng cách năm sinh và năm mất vượt quá 130 năm.';
  }
  if (person.livingStatus === 'living' && deathYear !== undefined) {
    return 'Thành viên còn sống không thể có năm mất.';
  }
  return null;
}

/**
 * Inspects a family dataset and returns non-destructive data health warnings/errors.
 */
export function checkDataHealth(
  people: Person[],
  parentChildEdges: ParentChildEdge[],
  unionEdges: UnionEdge[],
): DataHealthIssue[] {
  const issues: DataHealthIssue[] = [];
  const peopleById = new Map(people.map((p) => [p.id, p]));

  // 1. Cycle detection
  const cycleNodes = findCycleNodeIds(parentChildEdges);
  if (cycleNodes.length > 0) {
    issues.push({
      code: 'cycle_detected',
      severity: 'error',
      message: `Phát hiện vòng lặp quan hệ cha/mẹ – con liên quan đến ${cycleNodes.length} thành viên.`,
      entityIds: cycleNodes,
    });
  }

  // 2. Self & duplicate parent-child edges
  const seenPC = new Set<string>();
  for (const edge of parentChildEdges) {
    if (edge.parentId === edge.childId) {
      issues.push({
        code: 'self_relationship',
        severity: 'error',
        message: 'Có thành viên tự gắn làm cha/mẹ của chính mình.',
        entityIds: [edge.parentId],
      });
      continue;
    }
    const key = `${edge.parentId}->${edge.childId}`;
    if (seenPC.has(key)) {
      issues.push({
        code: 'duplicate_relationship',
        severity: 'warning',
        message: 'Phát hiện quan hệ cha/mẹ – con bị trùng lặp.',
        entityIds: [edge.parentId, edge.childId],
      });
    } else {
      seenPC.add(key);
    }

    const parent = peopleById.get(edge.parentId);
    const child = peopleById.get(edge.childId);
    const parentBirth = parent?.birthYear ?? parseYearFromDate(parent?.birthDate);
    const childBirth = child?.birthYear ?? parseYearFromDate(child?.birthDate);
    if (parentBirth !== undefined && childBirth !== undefined && childBirth <= parentBirth) {
      issues.push({
        code: 'child_older_than_parent',
        severity: 'warning',
        message: `${child?.fullName ?? edge.childId} có năm sinh (${childBirth}) nhỏ hơn hoặc bằng cha/mẹ ${parent?.fullName ?? edge.parentId} (${parentBirth}).`,
        entityIds: [edge.parentId, edge.childId],
      });
    }
  }

  // 3. Self & duplicate union edges
  const seenUnions = new Set<string>();
  for (const union of unionEdges) {
    if (union.partnerAId === union.partnerBId) {
      issues.push({
        code: 'self_relationship',
        severity: 'error',
        message: 'Có thành viên tự gắn quan hệ hôn phối với chính mình.',
        entityIds: [union.partnerAId],
      });
      continue;
    }
    const [a, b] = [union.partnerAId, union.partnerBId].sort();
    const key = `${a}<->${b}`;
    if (seenUnions.has(key)) {
      issues.push({
        code: 'duplicate_relationship',
        severity: 'warning',
        message: 'Phát hiện quan hệ hôn phối bị trùng lặp.',
        entityIds: [union.partnerAId, union.partnerBId],
      });
    } else {
      seenUnions.add(key);
    }
  }

  // 4. Invalid person dates
  for (const person of people) {
    const dateError = validatePersonDates(person);
    if (dateError) {
      issues.push({
        code: 'invalid_date_range',
        severity: 'warning',
        message: `${person.fullName}: ${dateError}`,
        entityIds: [person.id],
      });
    }
  }

  // 5. Isolated people (only warn when clan has >= 2 people)
  if (people.length >= 2) {
    const isolatedIds = findIsolatedPersonIds(people, parentChildEdges, unionEdges);
    for (const id of isolatedIds) {
      const person = peopleById.get(id);
      issues.push({
        code: 'isolated_person',
        severity: 'warning',
        message: `${person?.fullName ?? id} chưa có liên kết với thành viên nào trong cây.`,
        entityIds: [id],
      });
    }
  }

  // 6. Potential duplicate names + birthYear
  const nameYearMap = new Map<string, string[]>();
  for (const person of people) {
    const birthYear = person.birthYear ?? parseYearFromDate(person.birthDate);
    if (birthYear === undefined) continue;
    const key = `${person.fullName.trim().toLowerCase()}::${birthYear}`;
    const list = nameYearMap.get(key) ?? [];
    list.push(person.id);
    nameYearMap.set(key, list);
  }
  for (const ids of nameYearMap.values()) {
    if (ids.length > 1) {
      const sample = peopleById.get(ids[0]!);
      issues.push({
        code: 'potential_duplicate_person',
        severity: 'warning',
        message: `Phát hiện ${ids.length} hồ sơ trùng tên "${sample?.fullName}" và năm sinh (${sample?.birthYear ?? parseYearFromDate(sample?.birthDate)}).`,
        entityIds: ids,
      });
    }
  }

  return issues;
}
