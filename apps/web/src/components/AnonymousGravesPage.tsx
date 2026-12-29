import { useState } from 'react';
import type { AnonymousGrave } from '@giapha/domain';
import { isGoogleMapsUrl } from '../utils';

type GraveInput = Pick<AnonymousGrave, 'burialAddress' | 'burialMapUrl'>;

interface AnonymousGravesPageProps {
  graves: AnonymousGrave[];
  canEdit: boolean;
  onCreate: (input: GraveInput) => Promise<void>;
  onUpdate: (number: number, input: GraveInput) => Promise<void>;
  onDelete: (number: number) => Promise<void>;
}

export function AnonymousGravesPage({
  graves,
  canEdit,
  onCreate,
  onUpdate,
  onDelete,
}: AnonymousGravesPageProps) {
  const [editingNumber, setEditingNumber] = useState<number | null>(null);
  const [burialAddress, setBurialAddress] = useState('');
  const [burialMapUrl, setBurialMapUrl] = useState('');
  const [pendingDelete, setPendingDelete] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const resetForm = () => {
    setEditingNumber(null);
    setBurialAddress('');
    setBurialMapUrl('');
    setError('');
  };

  const startEditing = (grave: AnonymousGrave) => {
    setEditingNumber(grave.number);
    setBurialAddress(grave.burialAddress ?? '');
    setBurialMapUrl(grave.burialMapUrl ?? '');
    setError('');
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    const address = burialAddress.trim();
    const mapUrl = burialMapUrl.trim();
    if (!address && !mapUrl) {
      setError('Nhập địa chỉ mộ hoặc liên kết Google Maps.');
      return;
    }
    if (mapUrl && !isGoogleMapsUrl(mapUrl)) {
      setError('Liên kết mộ phần phải là địa chỉ Google Maps hợp lệ.');
      return;
    }

    setBusy(true);
    try {
      const input =
        editingNumber === null
          ? {
              burialAddress: address || undefined,
              burialMapUrl: mapUrl || undefined,
            }
          : { burialAddress: address, burialMapUrl: mapUrl };
      if (editingNumber === null) await onCreate(input);
      else await onUpdate(editingNumber, input);
      resetForm();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Không thể lưu mộ vô danh.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (number: number) => {
    setBusy(true);
    setError('');
    try {
      await onDelete(number);
      setPendingDelete(null);
      if (editingNumber === number) resetForm();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Không thể xóa mộ vô danh.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="anonymous-graves-page">
      <header className="anonymous-graves-heading">
        <div>
          <p className="eyebrow">LƯU GIỮ DẤU TÍCH</p>
          <h2>Mộ vô danh</h2>
          <p className="intro-copy">
            Ghi lại những ngôi mộ trong họ chưa xác định được danh tính; các hồ sơ này không xuất
            hiện như thành viên trên cây gia phả.
          </p>
        </div>
        <span className="anonymous-graves-count">{graves.length} ngôi mộ</span>
      </header>

      {canEdit ? (
        <form className="anonymous-grave-form" onSubmit={(event) => void handleSubmit(event)}>
          <div className="section-heading">
            <h3>{editingNumber === null ? 'Thêm mộ vô danh' : `Chỉnh sửa Vô danh ${editingNumber}`}</h3>
          </div>
          <div className="form-grid">
            <label>
              <span>Địa chỉ / vị trí mộ</span>
              <input
                value={burialAddress}
                onChange={(event) => setBurialAddress(event.target.value)}
                maxLength={1000}
                placeholder="Nghĩa trang, khu, hàng, số mộ..."
              />
            </label>
            <label>
              <span>Liên kết Google Maps</span>
              <input
                type="url"
                value={burialMapUrl}
                onChange={(event) => setBurialMapUrl(event.target.value)}
                maxLength={2048}
                placeholder="https://maps.app.goo.gl/..."
              />
            </label>
          </div>
          <p className="muted-copy">Cần có ít nhất địa chỉ hoặc liên kết bản đồ.</p>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="anonymous-grave-form__actions">
            <button className="button button--primary" type="submit" disabled={busy}>
              {busy ? 'Đang lưu…' : editingNumber === null ? '＋ Lưu mộ vô danh' : 'Lưu thay đổi'}
            </button>
            {editingNumber !== null && (
              <button
                className="button button--secondary"
                type="button"
                onClick={resetForm}
                disabled={busy}
              >
                Hủy chỉnh sửa
              </button>
            )}
          </div>
        </form>
      ) : (
        <p className="anonymous-graves-readonly">
          Đăng nhập bằng tài khoản có quyền biên tập để thêm hoặc chỉnh sửa thông tin mộ.
        </p>
      )}

      {graves.length === 0 ? (
        <div className="anonymous-graves-empty">
          <span aria-hidden="true">⌖</span>
          <h3>Chưa có mộ vô danh</h3>
          <p>Thông tin vị trí mộ sẽ được lưu tại đây, tách biệt với cây gia phả.</p>
        </div>
      ) : (
        <div className="anonymous-graves-list">
          {graves.map((grave) => {
            const mapUrl =
              (grave.burialMapUrl && isGoogleMapsUrl(grave.burialMapUrl)
                ? grave.burialMapUrl
                : '') ||
              (grave.burialAddress
                ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(grave.burialAddress)}`
                : '');
            return (
              <article className="anonymous-grave-card" key={grave.number}>
                <div className="anonymous-grave-card__heading">
                  <div>
                    <p className="eyebrow">MỘ CHƯA RÕ DANH TÍNH</p>
                    <h3>Vô danh {grave.number}</h3>
                  </div>
                  <span className="anonymous-grave-mark" aria-hidden="true">⌖</span>
                </div>
                <p className={grave.burialAddress ? '' : 'muted-copy'}>
                  {grave.burialAddress || 'Chưa có địa chỉ mô tả.'}
                </p>
                {mapUrl && (
                  <a href={mapUrl} target="_blank" rel="noreferrer">
                    Mở vị trí trên Google Maps ↗
                  </a>
                )}
                {canEdit && (
                  <div className="anonymous-grave-card__actions">
                    <button
                      className="button button--secondary button--sm"
                      type="button"
                      onClick={() => startEditing(grave)}
                    >
                      Chỉnh sửa
                    </button>
                    {pendingDelete === grave.number ? (
                      <>
                        <span className="muted-copy">Xóa mộ này?</span>
                        <button
                          className="button button--danger button--sm"
                          type="button"
                          onClick={() => void handleDelete(grave.number)}
                          disabled={busy}
                        >
                          Xác nhận xóa
                        </button>
                        <button
                          className="button button--ghost button--sm"
                          type="button"
                          onClick={() => setPendingDelete(null)}
                          disabled={busy}
                        >
                          Hủy
                        </button>
                      </>
                    ) : (
                      <button
                        className="button button--ghost button--sm"
                        type="button"
                        onClick={() => setPendingDelete(grave.number)}
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
