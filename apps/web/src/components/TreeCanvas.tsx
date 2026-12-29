import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ParentChildEdge, Person, UnionEdge } from '@giapha/domain';
import { formatLifeSpan, getInitials } from '../utils';

interface LineSegment {
  key: string;
  d: string;
  kind: 'parent-child' | 'union';
  highlighted: boolean;
}

interface MiniMapNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TreeCanvasProps {
  people: Person[];
  generations: Record<string, number>;
  parentChildEdges: ParentChildEdge[];
  unionEdges: UnionEdge[];
  rootPersonId: string;
  selectedPersonId: string;
  highlightedPathIds: Set<string>;
  matchingFilterIds: Set<string>;
  hasActiveFilter: boolean;
  onSelectPerson: (personId: string) => void;
  onQuickAddRelation: (personId: string) => void;
  onSetRoot: (personId: string) => void;
}

interface HouseholdLayout {
  key: string;
  generation: number;
  people: Person[];
  primaryPersonId: string;
  childFamilies: FamilyLayout[];
  order: number;
  slotWidth: number;
}

interface FamilyLayout {
  key: string;
  generation: number;
  parentIds: string[];
  households: HouseholdLayout[];
  parentHousehold: HouseholdLayout | null;
  contentWidth: number;
  firstIndex: number;
  leadingSpace: number;
  trailingSpace: number;
}

const PERSON_CARD_WIDTH = 160;
const HOUSEHOLD_CARD_GAP = 8;
const HOUSEHOLD_FRAME_WIDTH = 15;
const FAMILY_SLOT_GAP = 16;

export function TreeCanvas({
  people,
  generations,
  parentChildEdges,
  unionEdges,
  rootPersonId,
  selectedPersonId,
  highlightedPathIds,
  matchingFilterIds,
  hasActiveFilter,
  onSelectPerson,
  onQuickAddRelation,
  onSetRoot,
}: TreeCanvasProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const layoutZoomRef = useRef(1);
  const fitViewRef = useRef(false);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const [lines, setLines] = useState<LineSegment[]>([]);
  const [svgSize, setSvgSize] = useState({ width: 0, height: 0 });
  const [collapsedPersonIds, setCollapsedPersonIds] = useState<Set<string>>(() => new Set());
  const [miniMapNodes, setMiniMapNodes] = useState<MiniMapNode[]>([]);

  const hiddenPersonIds = useMemo(() => {
    const childrenByParent = new Map<string, string[]>();
    for (const edge of parentChildEdges) {
      const children = childrenByParent.get(edge.parentId) ?? [];
      children.push(edge.childId);
      childrenByParent.set(edge.parentId, children);
    }

    const hidden = new Set<string>();
    const hideSubtrees = (starts: string[]) => {
      const pending = starts.slice();
      while (pending.length > 0) {
        const personId = pending.pop();
        if (!personId || personId === rootPersonId || hidden.has(personId)) continue;
        hidden.add(personId);
        pending.push(...(childrenByParent.get(personId) ?? []));
      }
    };
    hideSubtrees(
      Array.from(collapsedPersonIds).flatMap(
        (personId) => childrenByParent.get(personId) ?? [],
      ),
    );

    let addedSpouseBranch = true;
    while (addedSpouseBranch) {
      addedSpouseBranch = false;
      for (const union of unionEdges) {
        const aIsHidden = hidden.has(union.partnerAId);
        const bIsHidden = hidden.has(union.partnerBId);
        if (aIsHidden === bIsHidden) continue;
        const partnerId = aIsHidden ? union.partnerBId : union.partnerAId;
        if (partnerId === rootPersonId || hidden.has(partnerId)) continue;
        const hasVisibleParents = parentChildEdges.some(
          (edge) => edge.childId === partnerId && !hidden.has(edge.parentId),
        );
        if (hasVisibleParents) continue;
        const previousSize = hidden.size;
        hideSubtrees([partnerId]);
        addedSpouseBranch = hidden.size > previousSize || addedSpouseBranch;
      }
    }
    return hidden;
  }, [collapsedPersonIds, parentChildEdges, rootPersonId, unionEdges]);

  const visiblePeople = useMemo(
    () => people.filter((person) => !hiddenPersonIds.has(person.id)),
    [hiddenPersonIds, people],
  );
  const visibleParentChildEdges = useMemo(
    () =>
      parentChildEdges.filter(
        (edge) => !hiddenPersonIds.has(edge.parentId) && !hiddenPersonIds.has(edge.childId),
      ),
    [hiddenPersonIds, parentChildEdges],
  );
  const visibleUnionEdges = useMemo(
    () =>
      unionEdges.filter(
        (union) =>
          !hiddenPersonIds.has(union.partnerAId) && !hiddenPersonIds.has(union.partnerBId),
      ),
    [hiddenPersonIds, unionEdges],
  );
  const generationNumbers = Array.from(
    new Set(visiblePeople.map((p) => generations[p.id] ?? p.generation)),
  ).sort((a, b) => a - b);
  const bloodlineIds = useMemo(() => {
    const childrenByParent = new Map<string, string[]>();
    for (const edge of parentChildEdges) {
      if (edge.relationshipType !== 'biological') continue;
      const children = childrenByParent.get(edge.parentId) ?? [];
      children.push(edge.childId);
      childrenByParent.set(edge.parentId, children);
    }

    const bloodline = new Set<string>([rootPersonId]);
    const pending = [rootPersonId];
    while (pending.length > 0) {
      const parentId = pending.pop();
      if (!parentId) continue;
      for (const childId of childrenByParent.get(parentId) ?? []) {
        if (bloodline.has(childId)) continue;
        bloodline.add(childId);
        pending.push(childId);
      }
    }
    return bloodline;
  }, [parentChildEdges, rootPersonId]);
  const inLawIds = useMemo(() => {
    const inLaws = new Set<string>();
    for (const union of unionEdges) {
      if (bloodlineIds.has(union.partnerAId) && !bloodlineIds.has(union.partnerBId)) {
        inLaws.add(union.partnerBId);
      }
      if (bloodlineIds.has(union.partnerBId) && !bloodlineIds.has(union.partnerAId)) {
        inLaws.add(union.partnerAId);
      }
    }
    return inLaws;
  }, [bloodlineIds, unionEdges]);

  const registerNodeRef = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) {
      nodeRefs.current.set(id, el);
    } else {
      nodeRefs.current.delete(id);
    }
  }, []);

  const centerTreeAtZoom = useCallback((nextZoom: number) => {
    const viewport = viewportRef.current;
    const canvas = canvasRef.current;
    if (!viewport || !canvas) return;

    viewport.scrollTo({ left: 0, top: 0 });
    setPan({
      x: (viewport.clientWidth - canvas.offsetWidth * nextZoom) / 2,
      y: (viewport.clientHeight - canvas.offsetHeight * nextZoom) / 2,
    });
  }, []);

  const centerPersonAtZoom = useCallback(
    (personId: string, nextZoom: number) => {
      layoutZoomRef.current = nextZoom;
      fitViewRef.current = false;
      const viewport = viewportRef.current;
      const canvas = canvasRef.current;
      const node = nodeRefs.current.get(personId);
      if (!viewport || !canvas || !node) {
        centerTreeAtZoom(nextZoom);
        setZoom(nextZoom);
        return;
      }

      const canvasRect = canvas.getBoundingClientRect();
      const nodeRect = node.getBoundingClientRect();
      const localX = (nodeRect.left + nodeRect.width / 2 - canvasRect.left) / zoom;
      const localY = (nodeRect.top + nodeRect.height / 2 - canvasRect.top) / zoom;
      setZoom(nextZoom);
      setPan({
        x: viewport.clientWidth / 2 - localX * nextZoom,
        y: viewport.clientHeight / 2 - localY * nextZoom,
      });
    },
    [centerTreeAtZoom, zoom],
  );

  const handleFitTree = useCallback(() => {
    const viewport = viewportRef.current;
    const canvas = canvasRef.current;
    if (!viewport || !canvas) return;
    const nextZoom = Math.min(
      1,
      Math.max(1, viewport.clientWidth - 48) / canvas.offsetWidth,
      Math.max(1, viewport.clientHeight - 48) / canvas.offsetHeight,
    );
    fitViewRef.current = true;
    layoutZoomRef.current = nextZoom;
    setZoom(nextZoom);
    centerTreeAtZoom(nextZoom);
  }, [centerTreeAtZoom]);

  const recomputeLines = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const canvasRect = canvas.getBoundingClientRect();
    const scale = zoom || 1;
    const nextLines: LineSegment[] = [];

    const getBox = (id: string, centerOnHousehold = false) => {
      const node = nodeRefs.current.get(id);
      const el = centerOnHousehold
        ? node?.closest<HTMLElement>('.generation-household__cards') ?? node
        : node;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        left: (r.left - canvasRect.left) / scale,
        right: (r.right - canvasRect.left) / scale,
        top: (r.top - canvasRect.top) / scale,
        bottom: (r.bottom - canvasRect.top) / scale,
        cx: (r.left + r.width / 2 - canvasRect.left) / scale,
        cy: (r.top + r.height / 2 - canvasRect.top) / scale,
      };
    };

    for (const union of visibleUnionEdges) {
      const a = getBox(union.partnerAId);
      const b = getBox(union.partnerBId);
      if (!a || !b) continue;
      const leftBox = a.cx <= b.cx ? a : b;
      const rightBox = a.cx <= b.cx ? b : a;
      const sameRow = Math.abs(leftBox.cy - rightBox.cy) < 40;
      const d = sameRow
        ? `M ${leftBox.right} ${leftBox.cy} L ${rightBox.left} ${rightBox.cy}`
        : `M ${leftBox.cx} ${leftBox.bottom} L ${leftBox.cx} ${(leftBox.bottom + rightBox.top) / 2} L ${rightBox.cx} ${(leftBox.bottom + rightBox.top) / 2} L ${rightBox.cx} ${rightBox.top}`;
      const highlighted =
        highlightedPathIds.has(union.partnerAId) && highlightedPathIds.has(union.partnerBId);
      nextLines.push({ key: `u-${union.id}`, d, kind: 'union', highlighted });
    }

    const parentsByChild = new Map<string, string[]>();
    for (const edge of visibleParentChildEdges) {
      const parents = parentsByChild.get(edge.childId) ?? [];
      if (!parents.includes(edge.parentId)) parents.push(edge.parentId);
      parentsByChild.set(edge.childId, parents);
    }

    const childrenByFamily = new Map<string, string[]>();
    for (const [childId, parents] of parentsByChild) {
      const familyKey = parents.slice().sort().join('|');
      const children = childrenByFamily.get(familyKey) ?? [];
      children.push(childId);
      childrenByFamily.set(familyKey, children);
    }

    const familyRoutes: {
      familyKey: string;
      parentIds: string[];
      children: { id: string; x: number; top: number }[];
      anchorX: number;
      anchorY: number;
      childTop: number;
    }[] = [];

    for (const [familyKey, familyChildren] of childrenByFamily) {
      const familyParentIds = parentsByChild.get(familyChildren[0] ?? '') ?? [];
      const familyParents = familyParentIds
        .map((id) => getBox(id))
        .filter((box): box is NonNullable<typeof box> => box !== null);
      if (familyParents.length === 0) continue;

      const anchorX = familyParents.reduce((total, parent) => total + parent.cx, 0) / familyParents.length;
      const anchorY = Math.max(...familyParents.map((parent) => parent.bottom));
      const orderedChildren = familyChildren.slice().sort((a, b) => {
        return (getBox(a)?.cx ?? 0) - (getBox(b)?.cx ?? 0);
      });
      const children = orderedChildren.flatMap((childId) => {
        const child = getBox(childId);
        const childHousehold = getBox(childId, true);
        return child && childHousehold
          ? [{ id: childId, x: childHousehold.cx, top: child.top }]
          : [];
      });
      if (children.length === 0) continue;

      familyRoutes.push({
        familyKey,
        parentIds: familyParentIds,
        children,
        anchorX,
        anchorY,
        childTop: children[0].top,
      });
    }

    const routesByLayer = new Map<string, typeof familyRoutes>();
    for (const route of familyRoutes) {
      const layerKey = `${Math.round(route.anchorY)}-${Math.round(route.childTop)}`;
      const routes = routesByLayer.get(layerKey) ?? [];
      routes.push(route);
      routesByLayer.set(layerKey, routes);
    }

    for (const routes of routesByLayer.values()) {
      routes.sort((a, b) => a.anchorX - b.anchorX);
      routes.forEach((route, routeIndex) => {
        const laneY =
          route.anchorY +
          ((route.childTop - route.anchorY) * (routeIndex + 1)) / (routes.length + 1);
        const minChildX = route.children[0].x;
        const maxChildX = route.children[route.children.length - 1].x;
        const trunkD =
          route.children.length === 1
            ? `M ${route.anchorX} ${route.anchorY} L ${route.anchorX} ${route.children[0].top}`
            : `M ${route.anchorX} ${route.anchorY} L ${route.anchorX} ${laneY} L ${minChildX} ${laneY} L ${maxChildX} ${laneY}`;
        const highlightedParent = route.parentIds.some((parentId) =>
          highlightedPathIds.has(parentId),
        );
        nextLines.push({
          key: `pc-${route.familyKey}`,
          d: trunkD,
          kind: 'parent-child',
          highlighted:
            highlightedParent &&
            route.children.some((child) => highlightedPathIds.has(child.id)),
        });

        for (const child of route.children) {
          if (route.children.length === 1) continue;
          nextLines.push({
            key: `pc-${route.familyKey}-${child.id}`,
            d: `M ${child.x} ${laneY} L ${child.x} ${child.top}`,
            kind: 'parent-child',
            highlighted: highlightedParent && highlightedPathIds.has(child.id),
          });
        }
      });
    }

    setSvgSize({
      width: canvas.scrollWidth,
      height: canvas.scrollHeight,
    });
    setMiniMapNodes(
      Array.from(nodeRefs.current.entries()).flatMap(([id, node]) => {
        const rect = node.getBoundingClientRect();
        return [{
          id,
          x: (rect.left - canvasRect.left) / scale,
          y: (rect.top - canvasRect.top) / scale,
          width: rect.width / scale,
          height: rect.height / scale,
        }];
      }),
    );
    setLines(nextLines);
  }, [highlightedPathIds, visibleParentChildEdges, visibleUnionEdges, zoom]);

  useLayoutEffect(() => {
    centerTreeAtZoom(layoutZoomRef.current);
  }, [
    centerTreeAtZoom,
    generations,
    parentChildEdges,
    people,
    unionEdges,
    visiblePeople,
    visibleParentChildEdges,
    visibleUnionEdges,
  ]);

  useLayoutEffect(() => {
    recomputeLines();
  }, [recomputeLines, visiblePeople, generations]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => recomputeLines());
    observer.observe(canvas);
    const handleWindowResize = () => {
      if (fitViewRef.current) handleFitTree();
      else centerTreeAtZoom(layoutZoomRef.current);
      recomputeLines();
    };
    window.addEventListener('resize', handleWindowResize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', handleWindowResize);
    };
  }, [centerTreeAtZoom, handleFitTree, recomputeLines]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('button')) return;
    setIsDragging(true);
    dragStartRef.current = {
      x: event.clientX,
      y: event.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current) return;
    setPan({
      x: dragStartRef.current.panX + (event.clientX - dragStartRef.current.x),
      y: dragStartRef.current.panY + (event.clientY - dragStartRef.current.y),
    });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleResetView = () => {
    centerPersonAtZoom(selectedPersonId, 1);
  };

  const handleZoom = (nextZoom: number) => {
    const boundedZoom = Math.max(0.04, Math.min(1.6, nextZoom));
    fitViewRef.current = false;
    layoutZoomRef.current = boundedZoom;
    setZoom(boundedZoom);
    centerTreeAtZoom(boundedZoom);
  };

  const miniMapWidth = 190;
  const miniMapHeight = 120;
  const miniMapScale = Math.min(
    (miniMapWidth - 12) / Math.max(svgSize.width, 1),
    (miniMapHeight - 12) / Math.max(svgSize.height, 1),
  );
  const miniMapOffsetX = (miniMapWidth - svgSize.width * miniMapScale) / 2;
  const miniMapOffsetY = (miniMapHeight - svgSize.height * miniMapScale) / 2;
  const miniMapViewport = {
    x: miniMapOffsetX + ((-pan.x) / zoom) * miniMapScale,
    y: miniMapOffsetY + ((-pan.y) / zoom) * miniMapScale,
    width: ((viewportRef.current?.clientWidth ?? 0) / zoom) * miniMapScale,
    height: ((viewportRef.current?.clientHeight ?? 0) / zoom) * miniMapScale,
  };

  const handleMiniMapClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    const viewport = viewportRef.current;
    if (!viewport || miniMapScale <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const localX = (event.clientX - rect.left - miniMapOffsetX) / miniMapScale;
    const localY = (event.clientY - rect.top - miniMapOffsetY) / miniMapScale;
    setPan({
      x: viewport.clientWidth / 2 - localX * zoom,
      y: viewport.clientHeight / 2 - localY * zoom,
    });
  };

  const buildGenerationLayout = () => {
    const familiesByGeneration = new Map<number, FamilyLayout[]>();
    const householdByPersonId = new Map<string, HouseholdLayout>();
    const peopleById = new Map(visiblePeople.map((person) => [person.id, person]));

    for (const generation of generationNumbers) {
      const rowPeople = visiblePeople.filter(
        (person) => (generations[person.id] ?? person.generation) === generation,
      );
      const rowSet = new Set(rowPeople.map((person) => person.id));
      const parentsByChild = new Map<string, string[]>();
      for (const edge of visibleParentChildEdges) {
        if (!rowSet.has(edge.childId)) continue;
        const parents = parentsByChild.get(edge.childId) ?? [];
        if (!parents.includes(edge.parentId)) parents.push(edge.parentId);
        parentsByChild.set(edge.childId, parents);
      }

      const peopleByFamily = new Map<string, Person[]>();
      for (const person of rowPeople) {
        const parents = (parentsByChild.get(person.id) ?? []).slice().sort();
        const familyKey = parents.length > 0 ? parents.join('|') : `person-${person.id}`;
        const familyPeople = peopleByFamily.get(familyKey) ?? [];
        familyPeople.push(person);
        peopleByFamily.set(familyKey, familyPeople);
      }

      const placed = new Set<string>();
      const families: FamilyLayout[] = [];
      const orderedFamilyPeople = Array.from(peopleByFamily.entries()).sort(
        ([keyA, peopleA], [keyB, peopleB]) => {
          const hasParentsA = !keyA.startsWith('person-');
          const hasParentsB = !keyB.startsWith('person-');
          if (hasParentsA !== hasParentsB) return hasParentsA ? -1 : 1;
          const aIndex = rowPeople.indexOf(peopleA[0]);
          const bIndex = rowPeople.indexOf(peopleB[0]);
          return aIndex - bIndex;
        },
      );

      for (const [familyKey, familyPeople] of orderedFamilyPeople) {
        const parentIds = parentsByChild.get(familyPeople[0]?.id ?? '')?.slice().sort() ?? [];
        const family: FamilyLayout = {
          key: familyKey,
          generation,
          parentIds,
          households: [],
          parentHousehold: null,
          contentWidth: 0,
          firstIndex: rowPeople.indexOf(familyPeople[0]),
          leadingSpace: 0,
          trailingSpace: 0,
        };
        const orderedPeople = familyPeople.slice().sort((a, b) => {
          const birthA = a.birthYear ?? Number.MAX_SAFE_INTEGER;
          const birthB = b.birthYear ?? Number.MAX_SAFE_INTEGER;
          return birthA - birthB || a.fullName.localeCompare(b.fullName);
        });

        for (const person of orderedPeople) {
          if (placed.has(person.id)) continue;
          const household: HouseholdLayout = {
            key: `${familyKey}-${person.id}`,
            generation,
            people: [person],
            primaryPersonId: person.id,
            childFamilies: [],
            order: 0,
            slotWidth: 0,
          };
          placed.add(person.id);

          for (const union of visibleUnionEdges) {
            const partnerId =
              union.partnerAId === person.id
                ? union.partnerBId
                : union.partnerBId === person.id
                  ? union.partnerAId
                  : null;
            const partner = partnerId ? peopleById.get(partnerId) : null;
            if (partner && rowSet.has(partner.id) && !placed.has(partner.id)) {
              household.people.push(partner);
              placed.add(partner.id);
            }
          }

          family.households.push(household);
          for (const member of household.people) {
            householdByPersonId.set(member.id, household);
          }
        }

        if (family.households.length > 0) families.push(family);
      }
      familiesByGeneration.set(generation, families);
    }

    const allFamilies = Array.from(familiesByGeneration.values()).flat();
    for (const family of allFamilies) {
      if (family.parentIds.length === 0) continue;
      const parentHouseholds = family.parentIds
        .map((parentId) => householdByPersonId.get(parentId))
        .filter((household): household is HouseholdLayout => Boolean(household));
      const parentHousehold = parentHouseholds.find((household) =>
        family.parentIds.every((parentId) =>
          household.people.some((person) => person.id === parentId),
        ),
      );
      if (parentHousehold && parentHousehold.generation < family.generation) {
        family.parentHousehold = parentHousehold;
        parentHousehold.childFamilies.push(family);
      }
    }

    let order = 0;
    for (const generation of generationNumbers) {
      const families = familiesByGeneration.get(generation) ?? [];
      families.sort((a, b) => {
        const parentOrderA = a.parentHousehold?.order ?? Number.MAX_SAFE_INTEGER;
        const parentOrderB = b.parentHousehold?.order ?? Number.MAX_SAFE_INTEGER;
        if (parentOrderA !== parentOrderB) return parentOrderA - parentOrderB;
        const rootA = a.households.some((household) =>
          household.people.some((person) => person.id === rootPersonId),
        );
        const rootB = b.households.some((household) =>
          household.people.some((person) => person.id === rootPersonId),
        );
        if (rootA !== rootB) return rootA ? -1 : 1;
        return a.firstIndex - b.firstIndex;
      });

      for (const family of families) {
        family.households.sort((a, b) => {
          const personA = peopleById.get(a.primaryPersonId);
          const personB = peopleById.get(b.primaryPersonId);
          const birthA = personA?.birthYear ?? Number.MAX_SAFE_INTEGER;
          const birthB = personB?.birthYear ?? Number.MAX_SAFE_INTEGER;
          return birthA - birthB || a.primaryPersonId.localeCompare(b.primaryPersonId);
        });
        for (const household of family.households) household.order = order++;
      }
    }

    for (const household of householdByPersonId.values()) {
      household.childFamilies.sort(
        (a, b) =>
          (a.households[0]?.order ?? Number.MAX_SAFE_INTEGER) -
          (b.households[0]?.order ?? Number.MAX_SAFE_INTEGER),
      );
    }

    for (const generation of generationNumbers.slice().reverse()) {
      for (const family of familiesByGeneration.get(generation) ?? []) {
        for (const household of family.households) {
          const childWidth =
            household.childFamilies.reduce((total, childFamily) => total + childFamily.contentWidth, 0) +
            Math.max(0, household.childFamilies.length - 1) * FAMILY_SLOT_GAP;
          const ownWidth =
            household.people.length * PERSON_CARD_WIDTH +
            Math.max(0, household.people.length - 1) * HOUSEHOLD_CARD_GAP +
            HOUSEHOLD_FRAME_WIDTH;
          household.slotWidth = Math.max(ownWidth, childWidth);
        }
        family.contentWidth =
          family.households.reduce((total, household) => total + household.slotWidth, 0) +
          Math.max(0, family.households.length - 1) * FAMILY_SLOT_GAP;
      }
    }

    for (const family of allFamilies) {
      const parentHousehold = family.parentHousehold;
      if (!parentHousehold) continue;
      const siblingFamilies = parentHousehold.childFamilies.slice().sort((a, b) => {
        const orderA = a.households[0]?.order ?? Number.MAX_SAFE_INTEGER;
        const orderB = b.households[0]?.order ?? Number.MAX_SAFE_INTEGER;
        return orderA - orderB;
      });
      const totalWidth =
        siblingFamilies.reduce((total, siblingFamily) => total + siblingFamily.contentWidth, 0) +
        Math.max(0, siblingFamilies.length - 1) * FAMILY_SLOT_GAP;
      const offset = Math.max(0, (parentHousehold.slotWidth - totalWidth) / 2);
      if (siblingFamilies[0] === family) family.leadingSpace = offset;
      if (siblingFamilies[siblingFamilies.length - 1] === family) family.trailingSpace = offset;
    }

    return familiesByGeneration;
  };

  const generationLayout = buildGenerationLayout();

  const renderPerson = (person: Person) => {
    const isSelected = person.id === selectedPersonId;
    const isRoot = person.id === rootPersonId;
    const isInPath = highlightedPathIds.has(person.id);
    const isDimmed = hasActiveFilter && !matchingFilterIds.has(person.id);
    const hasChildren = parentChildEdges.some((edge) => edge.parentId === person.id);
    const isCollapsed = collapsedPersonIds.has(person.id);
    const lineageClass = bloodlineIds.has(person.id)
      ? 'is-blood-relative'
      : inLawIds.has(person.id)
        ? 'is-in-law'
        : '';

    return (
      <div
        key={person.id}
        ref={(el) => registerNodeRef(person.id, el)}
        className={`person-node ${isSelected ? 'is-selected' : ''} ${
          isRoot ? 'is-root' : ''
        } ${isInPath ? 'is-in-path' : ''} ${isDimmed ? 'is-dimmed' : ''} ${lineageClass}`}
      >
        <button
          type="button"
          className="person-card"
          onClick={() => onSelectPerson(person.id)}
          aria-pressed={isSelected}
        >
          <span
            className={`status-dot ${person.livingStatus}`}
            title={person.livingStatus === 'living' ? 'Còn sống' : 'Đã mất'}
          />
          <span className="avatar">
            {person.avatarUrl ? (
              <img src={person.avatarUrl} alt="" />
            ) : (
              getInitials(person.fullName)
            )}
          </span>
          <span className="person-card__copy">
            <strong>{person.fullName}</strong>
            <small>
              {formatLifeSpan(person)} · {person.branch}
            </small>
          </span>
        </button>
        <div className="person-node__actions">
          {hasChildren && (
            <button
              type="button"
              title={isCollapsed ? 'Mở rộng nhánh con cháu' : 'Thu gọn nhánh con cháu'}
              aria-label={`${isCollapsed ? 'Mở rộng' : 'Thu gọn'} nhánh của ${person.fullName}`}
              aria-expanded={!isCollapsed}
              onClick={() =>
                setCollapsedPersonIds((previous) => {
                  const next = new Set(previous);
                  if (next.has(person.id)) next.delete(person.id);
                  else next.add(person.id);
                  return next;
                })
              }
            >
              {isCollapsed ? '+' : '−'}
            </button>
          )}
          <button
            type="button"
            title="Thêm người thân vào nhánh này"
            aria-label={`Thêm người thân cho ${person.fullName}`}
            onClick={() => onQuickAddRelation(person.id)}
          >
            ＋
          </button>
          {!isRoot && (
            <button
              type="button"
              title="Chọn làm nút gốc"
              aria-label={`Đặt ${person.fullName} làm nút gốc`}
              onClick={() => onSetRoot(person.id)}
            >
              ◎
            </button>
          )}
        </div>
      </div>
    );
  };

  if (visiblePeople.length === 0) {
    return (
      <div className="tree-stage tree-stage--empty">
        <p>Chưa có thành viên nào trong nhánh gốc hiện tại.</p>
      </div>
    );
  }

  return (
    <div
      ref={viewportRef}
      className={`tree-stage ${isDragging ? 'is-dragging' : ''}`}
      aria-label="Cây gia phả tương tác"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <div
        ref={canvasRef}
        className="tree-canvas"
        onTransitionEnd={(event) => {
          if (event.propertyName === 'transform') centerTreeAtZoom(zoom);
        }}
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: 'top left',
        }}
      >
        {/* <div className="tree-poster-heading">
          <span aria-hidden="true">❖ · ✦ · ❖</span>
          <strong>PHẢ ĐỒ DÒNG HỌ NGUYỄN</strong>
          <small>GIA PHẢ · CỘI NGUỒN · CON CHÁU</small>
        </div> */}
        <svg
          className="tree-connectors"
          width={svgSize.width}
          height={svgSize.height}
          aria-hidden="true"
        >
          {lines.map((line) => (
            <path
              key={line.key}
              data-line-key={line.key}
              d={line.d}
              className={`connector-line connector-line--${line.kind} ${
                line.highlighted ? 'is-highlighted' : ''
              }`}
            />
          ))}
        </svg>

        {generationNumbers.map((gen, generationIndex) => {
          const familyGroups = generationLayout.get(gen) ?? [];
          const previousGeneration = generationNumbers[generationIndex - 1];
          const previousFamilies = previousGeneration
            ? generationLayout.get(previousGeneration) ?? []
            : [];
          const rowItems: Array<
            | {
                kind: 'family';
                family: FamilyLayout;
                marginLeft: number;
                marginRight: number;
              }
            | {
                kind: 'spacer';
                key: string;
                width: number;
                marginLeft: number;
                marginRight: number;
              }
          > = [];
          const attachedFamilies = new Set<FamilyLayout>();

          for (const parentFamily of previousFamilies) {
            const firstItemIndex = rowItems.length;
            for (const household of parentFamily.households) {
              const childFamilies = household.childFamilies.filter(
                (family) => family.generation === gen,
              );
              if (childFamilies.length === 0) {
                rowItems.push({
                  kind: 'spacer',
                  key: `spacer-${household.key}-${gen}`,
                  width: household.slotWidth,
                  marginLeft: 0,
                  marginRight: 0,
                });
                continue;
              }
              for (const family of childFamilies) {
                rowItems.push({
                  kind: 'family',
                  family,
                  marginLeft: family.leadingSpace,
                  marginRight: family.trailingSpace,
                });
                attachedFamilies.add(family);
              }
            }

            const lastItemIndex = rowItems.length - 1;
            if (lastItemIndex >= firstItemIndex) {
              rowItems[firstItemIndex].marginLeft += parentFamily.leadingSpace;
              rowItems[lastItemIndex].marginRight += parentFamily.trailingSpace;
            }
          }

          for (const family of familyGroups) {
            if (!attachedFamilies.has(family)) {
              rowItems.push({
                kind: 'family',
                family,
                marginLeft: family.leadingSpace,
                marginRight: family.trailingSpace,
              });
            }
          }

          return (
            <div className="generation-row" key={gen}>
              <div className="generation-seal" title={`Thế hệ thứ ${gen}`}>
                <span>ĐỜI</span>
                <strong>{gen}</strong>
              </div>
              <div className="generation-cards">
                {rowItems.map((item) =>
                  item.kind === 'spacer' ? (
                    <div
                      className="generation-family generation-family--spacer"
                      key={item.key}
                      style={{
                        width: item.width,
                        marginLeft: item.marginLeft,
                        marginRight: item.marginRight,
                      }}
                      aria-hidden="true"
                    />
                  ) : (
                    <div
                      className="generation-family"
                      key={item.family.key}
                      style={{
                        width: item.family.contentWidth,
                        marginLeft: item.marginLeft,
                        marginRight: item.marginRight,
                      }}
                    >
                      {item.family.households.map((household) => (
                        <div
                          className="generation-household"
                          key={household.key}
                          style={{ width: household.slotWidth }}
                        >
                          <div className="generation-household__cards">
                            {household.people.map(renderPerson)}
                          </div>
                        </div>
                      ))}
                    </div>
                  ),
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="tree-hint">Kéo để di chuyển · {Math.round(zoom * 100)}%</div>
      {miniMapNodes.length > 0 && (
        <button
          type="button"
          className="tree-minimap"
          aria-label="Bản đồ thu nhỏ cây gia phả; nhấn để di chuyển khung nhìn"
          title="Nhấn vào bản đồ để di chuyển khung nhìn"
          onClick={handleMiniMapClick}
        >
          <svg width={miniMapWidth} height={miniMapHeight} aria-hidden="true">
            <rect x="0" y="0" width={miniMapWidth} height={miniMapHeight} rx="4" className="tree-minimap__paper" />
            {miniMapNodes.map((node) => (
              <rect
                key={node.id}
                x={miniMapOffsetX + node.x * miniMapScale}
                y={miniMapOffsetY + node.y * miniMapScale}
                width={Math.max(2, node.width * miniMapScale)}
                height={Math.max(2, node.height * miniMapScale)}
                rx="1"
                className="tree-minimap__node"
              />
            ))}
            <rect
              x={miniMapViewport.x}
              y={miniMapViewport.y}
              width={Math.max(3, miniMapViewport.width)}
              height={Math.max(3, miniMapViewport.height)}
              className="tree-minimap__viewport"
            />
          </svg>
        </button>
      )}
      <div className="tree-controls" aria-label="Điều khiển phóng to thu nhỏ">
        <button
          type="button"
          title="Phóng to"
          aria-label="Phóng to"
          onClick={() => handleZoom(Math.min(1.6, Number((zoom + 0.15).toFixed(2))))}
        >
          ＋
        </button>
        <button
          type="button"
          title="Thu nhỏ"
          aria-label="Thu nhỏ"
          onClick={() => handleZoom(Math.max(0.04, Number((zoom - 0.15).toFixed(2))))}
        >
          −
        </button>
        <button
          type="button"
          title="Vừa khít toàn bộ cây trong khung"
          aria-label="Vừa khít toàn bộ cây trong khung"
          onClick={handleFitTree}
        >
          ▣
        </button>
        <button
          type="button"
          title="Tập trung vào người đang chọn"
          aria-label="Tập trung vào người đang chọn"
          onClick={handleResetView}
        >
          ⌖
        </button>
        <button
          type="button"
          title="Tập trung vào người gốc"
          aria-label="Tập trung vào người gốc"
          onClick={() => centerPersonAtZoom(rootPersonId, zoom)}
        >
          ◎
        </button>
      </div>
    </div>
  );
}
