import { useState } from 'react';
import type { EventType, FamilyEvent, Person } from '@giapha/domain';
import {
  formatGender,
  formatLifeSpan,
  formatLivingStatus,
  getInitials,
  isGoogleMapsUrl,
} from '../utils';

export interface LinkedRelative {
  edgeId: string;
  edgeKind: 'parent_child' | 'union';
  person: Person;
  relationHint: string;
}

interface ProfilePanelProps {
  person: Person | null;
  parents: LinkedRelative[];
  spouses: LinkedRelative[];
  childrenList: LinkedRelative[];
  events: FamilyEvent[];
  isRoot: boolean;
  onClose?: () => void;
  onSelectPerson: (personId: string) => void;
  onEdit: (person: Person) => void;
  onAddRelation: (personId: string) => void;
  onRemoveRelation: (rel: LinkedRelative) => void;
  onAddEvent: (input: {
    personId: string;
    type: EventType;
    title: string;
    year?: number;
    place?: string;
    description?: string;
  }) => void;
  onSetRoot: (personId: string) => void;
  onFindKinship: (personId: string) => void;
}

export function ProfilePanel({
  person,
  parents,
  spouses,
  childrenList,
  events,
  isRoot,
  onClose,
  onSelectPerson,
  onEdit,
  onAddRelation,
  onRemoveRelation,
  onAddEvent,
  onSetRoot,
  onFindKinship,
}: ProfilePanelProps) {
  const [confirmRemove, setConfirmRemove] = useState<LinkedRelative | null>(null);
  const [eventFormOpen, setEventFormOpen] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [eventType, setEventType] = useState<EventType>('milestone');
  const [eventYear, setEventYear] = useState('');
  const [eventPlace, setEventPlace] = useState('');
  const [eventDesc, setEventDesc] = useState('');

  if (!person) {
    return (
      <aside className="profile-panel profile-panel--empty" aria-label="Hồ sơ thành viên">
        <p className="eyebrow">HỒ SƠ THÀNH VIÊN</p>
        <p className="muted-copy">Chọn một thành viên trên cây để xem tiểu sử và quan hệ.</p>
      </aside>
    );
  }

  const handleEventSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventTitle.trim()) return;
    onAddEvent({
      personId: person.id,
      type: eventType,
      title: eventTitle.trim(),
      year: eventYear.trim() ? Number(eventYear) : undefined,
      place: eventPlace.trim() || undefined,
      description: eventDesc.trim() || undefined,
    });
    setEventTitle('');
    setEventYear('');
    setEventPlace('');
    setEventDesc('');
    setEventFormOpen(false);
  };

  const savedBurialMapUrl =
    person.burialMapUrl && isGoogleMapsUrl(person.burialMapUrl) ? person.burialMapUrl : '';
  const burialMapUrl =
    savedBurialMapUrl ||
    (person.burialAddress
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(person.burialAddress)}`
      : '');

  const renderGroup = (title: string, list: LinkedRelative[]) => (
    <div className="relation-group">
      <div className="section-heading">
        <h4>{title}</h4>
        <span>{list.length}</span>
      </div>
      {list.length === 0 ? (
        <p className="muted-copy">Chưa có dữ liệu.</p>
      ) : (
        list.map((rel) => (
          <div className="relation-row" key={`${title}-${rel.edgeId}`}>
            <button
              className="relation-item"
              type="button"
              onClick={() => onSelectPerson(rel.person.id)}
            >
              <span className="relation-avatar">
                {rel.person.avatarUrl ? (
                  <img src={rel.person.avatarUrl} alt="" />
                ) : (
                  getInitials(rel.person.fullName)
                )}
              </span>
              <span className="relation-item__copy">
                <strong>{rel.person.fullName}</strong>
                <small>
                  {rel.relationHint} · {formatLifeSpan(rel.person)}
                </small>
              </span>
              <span aria-hidden="true">→</span>
            </button>
            <button
              type="button"
              className="relation-remove-btn"
              title={`Gỡ quan hệ với ${rel.person.fullName}`}
              aria-label={`Gỡ quan hệ với ${rel.person.fullName}`}
              onClick={() => setConfirmRemove(rel)}
            >
              ×
            </button>
          </div>
        ))
      )}
    </div>
  );

  return (
    <aside className="profile-panel" aria-label={`Hồ sơ ${person.fullName}`}>
      <div className="profile-panel__frame">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">HỒ SƠ THÀNH VIÊN</p>
            <p className="panel-heading__hint">
              Đời {person.generation} · {person.branch}
            </p>
          </div>
          {onClose && (
            <button
              className="icon-button"
              type="button"
              aria-label="Đóng hồ sơ"
              onClick={onClose}
            >
              ×
            </button>
          )}
        </div>

        <div className="profile-hero">
          <div className="profile-avatar">
            {person.avatarUrl ? <img src={person.avatarUrl} alt="" /> : getInitials(person.fullName)}
          </div>
          <div>
            <h3>{person.fullName}</h3>
            {person.nickname && <p className="nickname">Tên thường gọi: {person.nickname}</p>}
            <div className="pill-row">
              <span className={`status-pill status-pill--${person.livingStatus}`}>
                {formatLivingStatus(person.livingStatus)}
              </span>
              {person.livingStatus === 'living' && (
                <span className="privacy-pill" title="Dữ liệu người còn sống mặc định riêng tư">
                  Riêng tư
                </span>
              )}
              {isRoot && <span className="root-pill">Nút gốc</span>}
            </div>
          </div>
        </div>

        <div className="profile-actions">
          <button
            className="button button--primary button--full"
            type="button"
            onClick={() => onEdit(person)}
          >
            Chỉnh sửa hồ sơ
          </button>
          <div className="profile-actions__pair">
            <button
              className="button button--secondary"
              type="button"
              onClick={() => onAddRelation(person.id)}
            >
              ＋ Người thân
            </button>
            <button
              className="button button--secondary"
              type="button"
              onClick={() => onFindKinship(person.id)}
            >
              Tìm vai vế
            </button>
          </div>
          {!isRoot && (
            <button
              className="button button--ghost button--full"
              type="button"
              onClick={() => onSetRoot(person.id)}
            >
              ◎ Đặt làm nút gốc của cây
            </button>
          )}
        </div>

        {person.livingStatus === 'deceased' && (
          <section className="burial-card" aria-label="Thông tin mộ phần">
            <div className="section-heading">
              <h4>Mộ phần</h4>
              <span aria-hidden="true">⌖</span>
            </div>
            {person.burialAddress ? (
              <p>{person.burialAddress}</p>
            ) : (
              <p className="muted-copy">Chưa có địa chỉ mộ phần.</p>
            )}
            {burialMapUrl && (
              <a href={burialMapUrl} target="_blank" rel="noreferrer">
                Mở vị trí trên Google Maps ↗
              </a>
            )}
            {!person.burialAddress && !savedBurialMapUrl && (
              <button
                className="link-button"
                type="button"
                onClick={() => onEdit(person)}
              >
                Thêm địa chỉ mộ phần
              </button>
            )}
          </section>
        )}

        {confirmRemove && (
          <div className="confirm-box" role="alertdialog" aria-label="Xác nhận gỡ quan hệ">
            <p>
              Gỡ quan hệ <strong>{confirmRemove.relationHint}</strong> giữa{' '}
              <strong>{person.fullName}</strong> và{' '}
              <strong>{confirmRemove.person.fullName}</strong>? Hồ sơ hai thành viên vẫn được giữ
              nguyên.
            </p>
            <div className="confirm-box__actions">
              <button
                type="button"
                className="button button--secondary button--sm"
                onClick={() => setConfirmRemove(null)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="button button--primary button--sm"
                onClick={() => {
                  onRemoveRelation(confirmRemove);
                  setConfirmRemove(null);
                }}
              >
                Xác nhận gỡ
              </button>
            </div>
          </div>
        )}

        <dl className="detail-list">
          <div>
            <dt>Giới tính</dt>
            <dd>{formatGender(person.gender)}</dd>
          </div>
          <div>
            <dt>Ngày sinh / mất</dt>
            <dd>{formatLifeSpan(person)}</dd>
          </div>
          {person.birthPlace && (
            <div>
              <dt>Nơi sinh</dt>
              <dd>{person.birthPlace}</dd>
            </div>
          )}
          {person.deathPlace && (
            <div>
              <dt>Nơi mất</dt>
              <dd>{person.deathPlace}</dd>
            </div>
          )}
          <div>
            <dt>Tiểu sử</dt>
            <dd>{person.bio || 'Chưa cập nhật tiểu sử.'}</dd>
          </div>
        </dl>

        <div className="relations">
          {renderGroup('Cha / Mẹ', parents)}
          {renderGroup('Vợ / Chồng', spouses)}
          {renderGroup('Con cái', childrenList)}
        </div>

        <div className="events-section">
          <div className="section-heading">
            <h4>Sự kiện ghi nhận</h4>
            <button
              type="button"
              className="link-button"
              onClick={() => setEventFormOpen((open) => !open)}
            >
              {eventFormOpen ? 'Đóng' : '＋ Thêm'}
            </button>
          </div>

          {eventFormOpen && (
            <form className="inline-event-form" onSubmit={handleEventSubmit}>
              <input
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="Tiêu đề sự kiện *"
                required
              />
              <div className="form-grid">
                <select
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value as EventType)}
                >
                  <option value="milestone">Cột mốc</option>
                  <option value="birth">Ngày sinh</option>
                  <option value="death">Ngày mất</option>
                  <option value="marriage">Kết hôn</option>
                  <option value="migration">Di cư</option>
                  <option value="other">Khác</option>
                </select>
                <input
                  type="number"
                  value={eventYear}
                  onChange={(e) => setEventYear(e.target.value)}
                  placeholder="Năm"
                />
              </div>
              <input
                value={eventPlace}
                onChange={(e) => setEventPlace(e.target.value)}
                placeholder="Địa điểm (tùy chọn)"
              />
              <textarea
                rows={2}
                value={eventDesc}
                onChange={(e) => setEventDesc(e.target.value)}
                placeholder="Mô tả ngắn..."
              />
              <button type="submit" className="button button--primary button--sm">
                Lưu sự kiện
              </button>
            </form>
          )}

          {events.length === 0 ? (
            <p className="muted-copy">Chưa có sự kiện ghi nhận.</p>
          ) : (
            events.map((event) => (
              <div className="event-item" key={event.id}>
                <strong>{event.title}</strong>
                <small>
                  {event.year ?? 'Không rõ năm'}
                  {event.place ? ` · ${event.place}` : ''}
                </small>
                {event.description && <p>{event.description}</p>}
              </div>
            ))
          )}
        </div>
      </div>
    </aside>
  );
}
