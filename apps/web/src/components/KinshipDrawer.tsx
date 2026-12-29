import { findKinshipPath, resolveKinship, type ParentChildEdge, type Person, type UnionEdge } from '@giapha/domain';
import { getInitials } from '../utils';

interface KinshipDrawerProps {
  people: Person[];
  parentChildEdges: ParentChildEdge[];
  unionEdges: UnionEdge[];
  fromId: string;
  toId: string;
  onChangeFrom: (id: string) => void;
  onChangeTo: (id: string) => void;
  onFocusPerson: (id: string) => void;
  onClose: () => void;
}

export function KinshipDrawer({
  people,
  parentChildEdges,
  unionEdges,
  fromId,
  toId,
  onChangeFrom,
  onChangeTo,
  onFocusPerson,
  onClose,
}: KinshipDrawerProps) {
  const peopleMap = new Map(people.map((p) => [p.id, p]));
  const path =
    fromId && toId ? findKinshipPath(fromId, toId, parentChildEdges, unionEdges) : null;
  const result = resolveKinship(path, peopleMap);
  const fromPerson = peopleMap.get(fromId);
  const toPerson = peopleMap.get(toId);

  return (
    <div className="drawer-backdrop" role="dialog" aria-modal="true" aria-label="Tìm vai vế giữa hai thành viên">
      <div className="drawer-card">
        <div className="modal-header">
          <div>
            <p className="eyebrow">XƯNG HÔ & ĐƯỜNG QUAN HỆ</p>
            <h3>Tìm vai vế trong dòng họ</h3>
          </div>
          <button className="icon-button" type="button" aria-label="Đóng" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="kinship-pickers">
          <label>
            <span>Người tham chiếu ("Tôi")</span>
            <select value={fromId} onChange={(e) => onChangeFrom(e.target.value)}>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} (Đời {p.generation})
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="icon-button swap-button"
            title="Đổi chiều"
            aria-label="Đổi chiều hai người"
            onClick={() => {
              onChangeFrom(toId);
              onChangeTo(fromId);
            }}
          >
            ⇄
          </button>
          <label>
            <span>Người cần xem</span>
            <select value={toId} onChange={(e) => onChangeTo(e.target.value)}>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} (Đời {p.generation})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className={`kinship-result kinship-result--${result.status}`}>
          <p className="eyebrow">KẾT QUẢ</p>
          <h4>{result.label}</h4>
          {fromPerson && toPerson && (
            <p>
              <strong>{fromPerson.fullName}</strong> gọi <strong>{toPerson.fullName}</strong> là{' '}
              <strong>{result.label}</strong>
              {result.status === 'unknown' ? ' (chưa đủ dữ liệu kết luận chắc chắn)' : '.'}
            </p>
          )}
          {result.reason && <p className="muted-copy">{result.reason}</p>}
        </div>

        {result.steps.length > 0 && (
          <div className="kinship-steps">
            <p className="eyebrow">ĐƯỜNG QUAN HỆ ({result.steps.length} BƯỚC)</p>
            <ol>
              {result.steps.map((step, index) => {
                const target = peopleMap.get(step.toId);
                return (
                  <li key={`${step.fromId}-${step.toId}-${index}`}>
                    <button type="button" onClick={() => onFocusPerson(step.toId)}>
                      <span className="relation-avatar">
                        {target?.avatarUrl ? (
                          <img src={target.avatarUrl} alt="" />
                        ) : (
                          getInitials(target?.fullName ?? '?')
                        )}
                      </span>
                      <span>
                        <strong>{target?.fullName ?? step.toId}</strong>
                        <small>Bước {index + 1}: {step.label}</small>
                      </span>
                      <span aria-hidden="true">↗</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}
