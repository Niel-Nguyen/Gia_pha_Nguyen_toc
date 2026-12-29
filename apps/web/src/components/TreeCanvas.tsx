import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ParentChildEdge, Person, UnionEdge } from '@giapha/domain';
import { formatLifeSpan, getInitials } from '../utils';

interface LineSegment {
  key: string;
  d: string;
  kind: 'parent-child' | 'union';
  highlighted: boolean;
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

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const [lines, setLines] = useState<LineSegment[]>([]);
  const [svgSize, setSvgSize] = useState({ width: 0, height: 0 });

  const generationNumbers = Array.from(
    new Set(people.map((p) => generations[p.id] ?? p.generation)),
  ).sort((a, b) => a - b);

  const registerNodeRef = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) {
      nodeRefs.current.set(id, el);
    } else {
      nodeRefs.current.delete(id);
    }
  }, []);

  const recomputeLines = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const canvasRect = canvas.getBoundingClientRect();
    const scale = zoom || 1;
    const nextLines: LineSegment[] = [];

    const getBox = (id: string) => {
      const el = nodeRefs.current.get(id);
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

    for (const union of unionEdges) {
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

    for (const edge of parentChildEdges) {
      const parent = getBox(edge.parentId);
      const child = getBox(edge.childId);
      if (!parent || !child) continue;
      const midY = parent.bottom + (child.top - parent.bottom) * 0.5;
      const d = `M ${parent.cx} ${parent.bottom} L ${parent.cx} ${midY} L ${child.cx} ${midY} L ${child.cx} ${child.top}`;
      const highlighted =
        highlightedPathIds.has(edge.parentId) && highlightedPathIds.has(edge.childId);
      nextLines.push({
        key: `pc-${edge.parentId}-${edge.childId}`,
        d,
        kind: 'parent-child',
        highlighted,
      });
    }

    setSvgSize({
      width: canvas.scrollWidth,
      height: canvas.scrollHeight,
    });
    setLines(nextLines);
  }, [highlightedPathIds, parentChildEdges, unionEdges, zoom]);

  useLayoutEffect(() => {
    recomputeLines();
  }, [recomputeLines, people, generations]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => recomputeLines());
    observer.observe(canvas);
    window.addEventListener('resize', recomputeLines);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', recomputeLines);
    };
  }, [recomputeLines]);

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
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  // Group spouses side-by-side inside each generation row for clearer reading
  const orderGenerationPeople = (rowPeople: Person[]): Person[] => {
    const rowSet = new Set(rowPeople.map((p) => p.id));
    const placed = new Set<string>();
    const ordered: Person[] = [];

    for (const person of rowPeople) {
      if (placed.has(person.id)) continue;
      ordered.push(person);
      placed.add(person.id);
      for (const union of unionEdges) {
        const partnerId =
          union.partnerAId === person.id
            ? union.partnerBId
            : union.partnerBId === person.id
              ? union.partnerAId
              : null;
        if (partnerId && rowSet.has(partnerId) && !placed.has(partnerId)) {
          const partner = rowPeople.find((p) => p.id === partnerId);
          if (partner) {
            ordered.push(partner);
            placed.add(partner.id);
          }
        }
      }
    }
    return ordered;
  };

  if (people.length === 0) {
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
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: 'top left',
        }}
      >
        <svg
          className="tree-connectors"
          width={svgSize.width}
          height={svgSize.height}
          aria-hidden="true"
        >
          {lines.map((line) => (
            <path
              key={line.key}
              d={line.d}
              className={`connector-line connector-line--${line.kind} ${
                line.highlighted ? 'is-highlighted' : ''
              }`}
            />
          ))}
        </svg>

        {generationNumbers.map((gen) => {
          const rowPeople = orderGenerationPeople(
            people.filter((p) => (generations[p.id] ?? p.generation) === gen),
          );
          return (
            <div className="generation-row" key={gen}>
              <div className="generation-seal" title={`Thế hệ thứ ${gen}`}>
                <span>ĐỜI</span>
                <strong>{gen}</strong>
              </div>
              <div className="generation-cards">
                {rowPeople.map((person) => {
                  const isSelected = person.id === selectedPersonId;
                  const isRoot = person.id === rootPersonId;
                  const isInPath = highlightedPathIds.has(person.id);
                  const isDimmed = hasActiveFilter && !matchingFilterIds.has(person.id);

                  return (
                    <div
                      key={person.id}
                      ref={(el) => registerNodeRef(person.id, el)}
                      className={`person-node ${isSelected ? 'is-selected' : ''} ${
                        isRoot ? 'is-root' : ''
                      } ${isInPath ? 'is-in-path' : ''} ${isDimmed ? 'is-dimmed' : ''}`}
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
                        <span className="avatar">{getInitials(person.fullName)}</span>
                        <span className="person-card__copy">
                          <strong>{person.fullName}</strong>
                          <small>
                            {formatLifeSpan(person)} · {person.branch}
                          </small>
                        </span>
                      </button>
                      <div className="person-node__actions">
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
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="tree-hint">Kéo để di chuyển · {Math.round(zoom * 100)}%</div>
      <div className="tree-controls" aria-label="Điều khiển phóng to thu nhỏ">
        <button
          type="button"
          title="Phóng to"
          aria-label="Phóng to"
          onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
        >
          ＋
        </button>
        <button
          type="button"
          title="Thu nhỏ"
          aria-label="Thu nhỏ"
          onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
        >
          −
        </button>
        <button
          type="button"
          title="Đưa về mặc định"
          aria-label="Đưa cây về mặc định"
          onClick={handleResetView}
        >
          ⌖
        </button>
      </div>
    </div>
  );
}
