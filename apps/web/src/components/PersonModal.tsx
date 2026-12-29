import { useEffect, useState } from 'react';
import {
  canAddParentChildEdge,
  canAddUnionEdge,
  validatePersonDates,
  type Gender,
  type LivingStatus,
  type ParentChildEdge,
  type Person,
  type UnionEdge,
} from '@giapha/domain';
import { generateClientId } from '../utils';

export type ModalMode =
  | { type: 'create_person' }
  | { type: 'edit_person'; person: Person }
  | { type: 'add_relation'; anchorPersonId: string };

interface PersonModalProps {
  mode: ModalMode;
  people: Person[];
  parentChildEdges: ParentChildEdge[];
  unionEdges: UnionEdge[];
  clanId: string;
  onClose: () => void;
  onSavePerson: (person: Person, isNew: boolean) => void;
  onAddRelation: (payload: {
    relationKind: 'parent' | 'child' | 'spouse';
    anchorPersonId: string;
    targetPersonId: string;
    newPerson?: Person;
  }) => void;
}

export function PersonModal({
  mode,
  people,
  parentChildEdges,
  unionEdges,
  clanId,
  onClose,
  onSavePerson,
  onAddRelation,
}: PersonModalProps) {
  const editing = mode.type === 'edit_person' ? mode.person : null;
  const anchor =
    mode.type === 'add_relation'
      ? people.find((p) => p.id === mode.anchorPersonId) ?? null
      : null;

  const [relationKind, setRelationKind] = useState<'parent' | 'child' | 'spouse'>('child');
  const [linkMode, setLinkMode] = useState<'new' | 'existing'>('new');
  const [existingTargetId, setExistingTargetId] = useState('');

  const [fullName, setFullName] = useState(editing?.fullName ?? '');
  const [nickname, setNickname] = useState(editing?.nickname ?? '');
  const [gender, setGender] = useState<Gender>(editing?.gender ?? 'unknown');
  const [livingStatus, setLivingStatus] = useState<LivingStatus>(editing?.livingStatus ?? 'living');
  const [birthYear, setBirthYear] = useState(editing?.birthYear ? String(editing.birthYear) : '');
  const [deathYear, setDeathYear] = useState(editing?.deathYear ? String(editing.deathYear) : '');
  const [birthPlace, setBirthPlace] = useState(editing?.birthPlace ?? '');
  const [deathPlace, setDeathPlace] = useState(editing?.deathPlace ?? '');
  const [branch, setBranch] = useState(editing?.branch ?? anchor?.branch ?? 'Chi trưởng');
  const [generation, setGeneration] = useState(
    String(
      editing?.generation ??
        (anchor
          ? Math.max(
              1,
              relationKind === 'parent'
                ? anchor.generation - 1
                : relationKind === 'child'
                  ? anchor.generation + 1
                  : anchor.generation,
            )
          : 1),
    ),
  );
  const [bio, setBio] = useState(editing?.bio ?? '');
  const [error, setError] = useState('');

  useEffect(() => {
    if (anchor) {
      const suggested =
        relationKind === 'parent'
          ? Math.max(1, anchor.generation - 1)
          : relationKind === 'child'
            ? anchor.generation + 1
            : anchor.generation;
      setGeneration(String(suggested));
    }
  }, [anchor, relationKind]);

  const title =
    mode.type === 'create_person'
      ? 'Thêm thành viên mới'
      : mode.type === 'edit_person'
        ? `Chỉnh sửa: ${mode.person.fullName}`
        : `Thêm người thân cho ${anchor?.fullName ?? ''}`;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    if (mode.type === 'add_relation' && linkMode === 'existing' && anchor) {
      if (!existingTargetId) {
        setError('Vui lòng chọn thành viên cần liên kết.');
        return;
      }
      const knownIds = new Set(people.map((p) => p.id));
      const check =
        relationKind === 'parent'
          ? canAddParentChildEdge(existingTargetId, anchor.id, parentChildEdges, knownIds)
          : relationKind === 'child'
            ? canAddParentChildEdge(anchor.id, existingTargetId, parentChildEdges, knownIds)
            : canAddUnionEdge(anchor.id, existingTargetId, unionEdges, knownIds);

      if (!check.ok) {
        setError(check.message ?? 'Quan hệ không hợp lệ.');
        return;
      }

      onAddRelation({
        relationKind,
        anchorPersonId: anchor.id,
        targetPersonId: existingTargetId,
      });
      onClose();
      return;
    }

    if (!fullName.trim()) {
      setError('Vui lòng nhập họ tên đầy đủ.');
      return;
    }

    const parsedBirth = birthYear.trim() ? Number(birthYear) : undefined;
    const parsedDeath = deathYear.trim() ? Number(deathYear) : undefined;
    const parsedGen = Number(generation) || 1;

    if (parsedBirth !== undefined && Number.isNaN(parsedBirth)) {
      setError('Năm sinh không hợp lệ.');
      return;
    }
    if (parsedDeath !== undefined && Number.isNaN(parsedDeath)) {
      setError('Năm mất không hợp lệ.');
      return;
    }

    const dateError = validatePersonDates({
      birthYear: parsedBirth,
      deathYear: parsedDeath,
      livingStatus,
    });
    if (dateError) {
      setError(dateError);
      return;
    }

    const savedPerson: Person = {
      id: editing?.id ?? generateClientId('p'),
      clanId,
      fullName: fullName.trim(),
      nickname: nickname.trim() || undefined,
      gender,
      livingStatus,
      privacyLevel: livingStatus === 'living' ? 'private' : 'members_only',
      birthYear: parsedBirth,
      deathYear: parsedDeath,
      birthPlace: birthPlace.trim() || undefined,
      deathPlace: deathPlace.trim() || undefined,
      bio: bio.trim() || undefined,
      branch: branch.trim() || 'Chi trưởng',
      generation: Math.max(1, parsedGen),
    };

    if (mode.type === 'add_relation' && anchor) {
      onAddRelation({
        relationKind,
        anchorPersonId: anchor.id,
        targetPersonId: savedPerson.id,
        newPerson: savedPerson,
      });
    } else {
      onSavePerson(savedPerson, !editing);
    }
    onClose();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <p className="eyebrow">CẬP NHẬT GIA PHẢ</p>
            <h3>{title}</h3>
          </div>
          <button className="icon-button" type="button" aria-label="Đóng" onClick={onClose}>
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-form">
          {mode.type === 'add_relation' && (
            <div className="form-section">
              <div className="form-grid">
                <label>
                  <span>Loại quan hệ</span>
                  <select
                    value={relationKind}
                    onChange={(e) => setRelationKind(e.target.value as 'parent' | 'child' | 'spouse')}
                  >
                    <option value="child">Con cái</option>
                    <option value="parent">Cha / Mẹ</option>
                    <option value="spouse">Vợ / Chồng</option>
                  </select>
                </label>
                <label>
                  <span>Nguồn thành viên</span>
                  <select
                    value={linkMode}
                    onChange={(e) => setLinkMode(e.target.value as 'new' | 'existing')}
                  >
                    <option value="new">Tạo người mới</option>
                    <option value="existing">Liên kết người sẵn có</option>
                  </select>
                </label>
              </div>
            </div>
          )}

          {mode.type === 'add_relation' && linkMode === 'existing' ? (
            <label>
              <span>Chọn thành viên sẵn có</span>
              <select
                value={existingTargetId}
                onChange={(e) => setExistingTargetId(e.target.value)}
              >
                <option value="">-- Chọn một thành viên --</option>
                {people
                  .filter((p) => p.id !== anchor?.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} (Đời {p.generation} · {p.branch})
                    </option>
                  ))}
              </select>
            </label>
          ) : (
            <>
              <div className="form-grid">
                <label>
                  <span>Họ và tên *</span>
                  <input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="VD: Nguyễn Minh Tâm"
                    required
                  />
                </label>
                <label>
                  <span>Tên thường gọi</span>
                  <input
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="VD: Tâm, Bé Bông"
                  />
                </label>
              </div>

              <div className="form-grid">
                <label>
                  <span>Giới tính</span>
                  <select value={gender} onChange={(e) => setGender(e.target.value as Gender)}>
                    <option value="male">Nam</option>
                    <option value="female">Nữ</option>
                    <option value="other">Khác</option>
                    <option value="unknown">Chưa rõ</option>
                  </select>
                </label>
                <label>
                  <span>Trạng thái</span>
                  <select
                    value={livingStatus}
                    onChange={(e) => setLivingStatus(e.target.value as LivingStatus)}
                  >
                    <option value="living">Còn sống (mặc định riêng tư)</option>
                    <option value="deceased">Đã mất</option>
                    <option value="unknown">Chưa rõ</option>
                  </select>
                </label>
              </div>

              <div className="form-grid">
                <label>
                  <span>Năm sinh</span>
                  <input
                    type="number"
                    value={birthYear}
                    onChange={(e) => setBirthYear(e.target.value)}
                    placeholder="VD: 1990"
                  />
                </label>
                <label>
                  <span>Năm mất</span>
                  <input
                    type="number"
                    value={deathYear}
                    onChange={(e) => setDeathYear(e.target.value)}
                    placeholder="Để trống nếu còn sống"
                    disabled={livingStatus === 'living'}
                  />
                </label>
              </div>

              <div className="form-grid">
                <label>
                  <span>Nơi sinh</span>
                  <input
                    value={birthPlace}
                    onChange={(e) => setBirthPlace(e.target.value)}
                    placeholder="VD: Hà Nội"
                  />
                </label>
                <label>
                  <span>Nơi mất</span>
                  <input
                    value={deathPlace}
                    onChange={(e) => setDeathPlace(e.target.value)}
                    placeholder="Tùy chọn"
                    disabled={livingStatus === 'living'}
                  />
                </label>
              </div>

              <div className="form-grid">
                <label>
                  <span>Chi / Nhánh</span>
                  <input
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    placeholder="Chi trưởng"
                  />
                </label>
                <label>
                  <span>Thế hệ (Đời)</span>
                  <input
                    type="number"
                    min={1}
                    value={generation}
                    onChange={(e) => setGeneration(e.target.value)}
                  />
                </label>
              </div>

              <label>
                <span>Tiểu sử / Ghi chú</span>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Ghi lại vài dòng kỷ niệm hoặc thông tin lưu trữ..."
                />
              </label>
            </>
          )}

          {error && <p className="form-error" role="alert">{error}</p>}

          <div className="modal-footer">
            <button className="button button--secondary" type="button" onClick={onClose}>
              Hủy
            </button>
            <button className="button button--primary" type="submit">
              Lưu thay đổi
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
