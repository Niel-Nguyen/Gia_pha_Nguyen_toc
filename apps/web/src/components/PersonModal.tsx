import { useEffect, useState } from 'react';
import {
  canAddParentChildEdge,
  canAddUnionEdge,
  formatGenealogyDate,
  parseGenealogyDate,
  validatePersonDates,
  type Gender,
  type LivingStatus,
  type ParentChildEdge,
  type Person,
  type UnionEdge,
} from '@giapha/domain';
import { generateClientId, getInitials, isGoogleMapsUrl } from '../utils';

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
  const [birthDateInput, setBirthDateInput] = useState(
    formatGenealogyDate(editing?.birthDate, editing?.birthYear),
  );
  const [deathDateInput, setDeathDateInput] = useState(
    formatGenealogyDate(editing?.deathDate, editing?.deathYear),
  );
  const [birthPlace, setBirthPlace] = useState(editing?.birthPlace ?? '');
  const [deathPlace, setDeathPlace] = useState(editing?.deathPlace ?? '');
  const [burialAddress, setBurialAddress] = useState(editing?.burialAddress ?? '');
  const [burialMapUrl, setBurialMapUrl] = useState(editing?.burialMapUrl ?? '');
  const [branch, setBranch] = useState(editing?.branch ?? anchor?.branch ?? 'Chi trưởng');
  const [avatarUrl, setAvatarUrl] = useState(editing?.avatarUrl ?? '');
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

  const handleAvatarChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Ảnh đại diện cần là tệp JPG, PNG hoặc WebP.');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setError('Ảnh tải lên không được vượt quá 12 MB.');
      return;
    }

    try {
      const source = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') resolve(reader.result);
          else reject(new Error('Không đọc được ảnh đã chọn.'));
        };
        reader.onerror = () => reject(reader.error ?? new Error('Không đọc được ảnh đã chọn.'));
        reader.readAsDataURL(file);
      });

      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('Tệp ảnh không hợp lệ hoặc bị hỏng.'));
        image.src = source;
      });

      const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Trình duyệt không thể xử lý ảnh này.');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      let compressed = canvas.toDataURL('image/webp', 0.78);
      if (!compressed.startsWith('data:image/webp,')) {
        compressed = canvas.toDataURL('image/jpeg', 0.72);
      }
      if (compressed.length > 150_000) {
        compressed = canvas.toDataURL('image/jpeg', 0.5);
      }
      if (compressed.length > 150_000) {
        throw new Error('Ảnh sau khi nén vẫn quá lớn. Vui lòng chọn ảnh khác.');
      }

      setAvatarUrl(compressed);
      setError('');
    } catch (avatarError) {
      setError(
        avatarError instanceof Error ? avatarError.message : 'Không thể cập nhật ảnh đại diện.',
      );
    }
  };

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

    if (
      livingStatus === 'deceased' &&
      burialMapUrl.trim() &&
      !isGoogleMapsUrl(burialMapUrl.trim())
    ) {
      setError('Liên kết mộ phần phải là địa chỉ Google Maps hợp lệ.');
      return;
    }

    const parsedBirth = birthDateInput.trim() ? parseGenealogyDate(birthDateInput) : null;
    const parsedDeath = deathDateInput.trim() ? parseGenealogyDate(deathDateInput) : null;
    const parsedGen = Number(generation) || 1;

    if (birthDateInput.trim() && !parsedBirth) {
      setError('Ngày sinh hãy nhập theo ngày/tháng/năm, tháng/năm hoặc năm.');
      return;
    }
    if (deathDateInput.trim() && !parsedDeath) {
      setError('Ngày mất hãy nhập theo ngày/tháng/năm, tháng/năm hoặc năm.');
      return;
    }

    const dateError = validatePersonDates({
      birthYear: parsedBirth?.year,
      deathYear: parsedDeath?.year,
      birthDate: parsedBirth?.value,
      deathDate: parsedDeath?.value,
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
      birthYear: parsedBirth?.year,
      deathYear: parsedDeath?.year,
      birthDate: parsedBirth?.value ?? '',
      deathDate: parsedDeath?.value ?? '',
      birthPlace: birthPlace.trim() || undefined,
      deathPlace: deathPlace.trim() || undefined,
      avatarUrl,
      burialAddress:
        livingStatus === 'deceased' ? burialAddress.trim() || undefined : undefined,
      burialMapUrl: livingStatus === 'deceased' ? burialMapUrl.trim() || undefined : undefined,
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
              <div className="avatar-editor">
                <div className="avatar-editor__preview">
                  {avatarUrl ? (
                    <img src={avatarUrl} alt={`Ảnh đại diện ${fullName || 'thành viên'}`} />
                  ) : (
                    getInitials(fullName || 'TV')
                  )}
                </div>
                <div className="avatar-editor__controls">
                  <label>
                    <span>Ảnh đại diện</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(event) => void handleAvatarChange(event)}
                    />
                  </label>
                  <small>Ảnh được tự động thu nhỏ và lưu cùng hồ sơ.</small>
                  {avatarUrl && (
                    <button
                      className="link-button"
                      type="button"
                      onClick={() => setAvatarUrl('')}
                    >
                      Xóa ảnh
                    </button>
                  )}
                </div>
              </div>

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

              {livingStatus === 'deceased' && (
                <div className="burial-fields">
                  <p className="eyebrow">MỘ PHẦN</p>
                  <div className="form-grid">
                    <label>
                      <span>Địa chỉ mộ phần</span>
                      <input
                        value={burialAddress}
                        onChange={(event) => setBurialAddress(event.target.value)}
                        placeholder="Địa chỉ nghĩa trang, khu, hàng, số mộ"
                      />
                    </label>
                    <label>
                      <span>Liên kết Google Maps</span>
                      <input
                        type="url"
                        value={burialMapUrl}
                        onChange={(event) => setBurialMapUrl(event.target.value)}
                        placeholder="https://maps.app.goo.gl/..."
                      />
                    </label>
                  </div>
                  <small>
                    Nếu chỉ nhập địa chỉ, hồ sơ sẽ tạo liên kết tìm kiếm vị trí trên Google Maps.
                  </small>
                </div>
              )}

              <div className="form-grid">
                <label>
                  <span>Ngày sinh</span>
                  <input
                    value={birthDateInput}
                    onChange={(e) => setBirthDateInput(e.target.value)}
                    placeholder="dd/mm/yyyy, mm/yyyy hoặc yyyy"
                    inputMode="numeric"
                  />
                </label>
                <label>
                  <span>Ngày mất</span>
                  <input
                    value={deathDateInput}
                    onChange={(e) => setDeathDateInput(e.target.value)}
                    placeholder="dd/mm/yyyy, mm/yyyy hoặc yyyy"
                    inputMode="numeric"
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
