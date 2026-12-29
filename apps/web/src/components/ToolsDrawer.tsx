import { useState } from 'react';
import {
  checkDataHealth,
  createClanExportBundle,
  validateImportBundle,
  type Clan,
  type ClanExportBundle,
  type AnonymousGrave,
  type FamilyEvent,
  type ImportDryRunSummary,
  type ParentChildEdge,
  type Person,
  type Revision,
  type UnionEdge,
} from '@giapha/domain';
import { formatDateTime } from '../utils';

export type ToolsTab = 'audit' | 'health' | 'export';

interface ToolsDrawerProps {
  initialTab: ToolsTab;
  clan: Clan;
  people: Person[];
  parentChildEdges: ParentChildEdge[];
  unionEdges: UnionEdge[];
  events: FamilyEvent[];
  anonymousGraves: AnonymousGrave[];
  revisions: Revision[];
  canUndo: boolean;
  onUndoLatest: () => void;
  onImportApply: (bundle: ClanExportBundle) => void | Promise<void>;
  onFocusPerson: (id: string) => void;
  onClose: () => void;
}

export function ToolsDrawer({
  initialTab,
  clan,
  people,
  parentChildEdges,
  unionEdges,
  events,
  anonymousGraves,
  revisions,
  canUndo,
  onUndoLatest,
  onImportApply,
  onFocusPerson,
  onClose,
}: ToolsDrawerProps) {
  const [tab, setTab] = useState<ToolsTab>(initialTab);
  const [expandedRevId, setExpandedRevId] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [dryRun, setDryRun] = useState<ImportDryRunSummary | null>(null);
  const [importMessage, setImportMessage] = useState('');
  const [importError, setImportError] = useState('');

  const healthIssues = checkDataHealth(people, parentChildEdges, unionEdges);

  const handleDownloadExport = () => {
    const bundle = createClanExportBundle({
      clan,
      people,
      parentChildEdges,
      unionEdges,
      events,
      anonymousGraves,
    });
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `giapha-${clan.slug}-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDryRun = () => {
    setImportMessage('');
    try {
      const parsed: unknown = JSON.parse(importText);
      setDryRun(validateImportBundle(parsed));
    } catch {
      setDryRun({
        valid: false,
        errors: ['JSON không hợp lệ. Vui lòng kiểm tra cú pháp file.'],
        counts: {
          people: 0,
          parentChildEdges: 0,
          unionEdges: 0,
          events: 0,
          media: 0,
          anonymousGraves: 0,
        },
        healthIssues: [],
      });
    }
  };

  const handleApplyImport = async () => {
    try {
      const parsed = JSON.parse(importText) as ClanExportBundle;
      const summary = validateImportBundle(parsed);
      setDryRun(summary);
      if (!summary.valid) {
        setImportError('');
        return;
      }
      await onImportApply(parsed);
      setImportError('');
      setImportMessage(
        `Đã import thành công ${summary.counts.people} thành viên và ${summary.counts.anonymousGraves} mộ vô danh.`,
      );
    } catch (error) {
      setImportMessage('');
      setImportError(error instanceof Error ? error.message : 'Không thể import dữ liệu JSON.');
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportText(reader.result);
        setDryRun(null);
        setImportMessage('');
        setImportError('');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="drawer-backdrop" role="dialog" aria-modal="true" aria-label="Quản trị và sao lưu dữ liệu">
      <div className="drawer-card drawer-card--wide">
        <div className="modal-header">
          <div>
            <p className="eyebrow">QUẢN TRỊ & BẢO TOÀN</p>
            <h3>Kiểm tra dữ liệu & Sao lưu</h3>
          </div>
          <button className="icon-button" type="button" aria-label="Đóng" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="tabs" role="tablist">
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'audit'}
            className={tab === 'audit' ? 'is-active' : ''}
            onClick={() => setTab('audit')}
          >
            Lịch sử ({revisions.length})
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'health'}
            className={tab === 'health' ? 'is-active' : ''}
            onClick={() => setTab('health')}
          >
            Sức khỏe dữ liệu ({healthIssues.length})
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'export'}
            className={tab === 'export' ? 'is-active' : ''}
            onClick={() => setTab('export')}
          >
            Xuất / Nhập JSON
          </button>
        </div>

        {tab === 'audit' && (
          <div className="audit-list">
            <div className="audit-toolbar">
              <p className="muted-copy">
                Ghi nhận người thao tác, thời gian và dữ liệu trước/sau mỗi lần chỉnh sửa.
              </p>
              <button
                type="button"
                className="button button--secondary button--sm"
                disabled={!canUndo}
                onClick={onUndoLatest}
              >
                ↶ Hoàn tác thay đổi gần nhất
              </button>
            </div>
            {revisions.map((rev) => {
              const isExpanded = expandedRevId === rev.id;
              return (
                <div className="audit-item" key={rev.id}>
                  <div className="audit-item__head">
                    <strong>{rev.summary ?? `${rev.action} ${rev.entityType}`}</strong>
                    <span className="sample-badge">{rev.action}</span>
                  </div>
                  <div className="audit-item__meta">
                    <small>
                      {rev.actorName ?? rev.actorUserId} · {formatDateTime(rev.createdAt)}
                    </small>
                    {(rev.before || rev.after) && (
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => setExpandedRevId(isExpanded ? null : rev.id)}
                      >
                        {isExpanded ? 'Ẩn chi tiết' : 'Xem trước / sau'}
                      </button>
                    )}
                  </div>
                  {isExpanded && (
                    <div className="audit-diff">
                      <div>
                        <small>Trước</small>
                        <pre>{rev.before ? JSON.stringify(rev.before, null, 2) : 'null'}</pre>
                      </div>
                      <div>
                        <small>Sau</small>
                        <pre>{rev.after ? JSON.stringify(rev.after, null, 2) : 'null'}</pre>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {tab === 'health' && (
          <div className="health-list">
            {healthIssues.length === 0 ? (
              <div className="health-ok">
                <strong>Không phát hiện lỗi dữ liệu.</strong>
                <p>Không có vòng lặp, quan hệ trùng, ngày vô lý hay thành viên cô lập.</p>
              </div>
            ) : (
              healthIssues.map((issue, idx) => (
                <div className={`health-item health-item--${issue.severity}`} key={`${issue.code}-${idx}`}>
                  <strong>{issue.severity === 'error' ? 'Lỗi nghiêm trọng' : 'Cảnh báo'}</strong>
                  <p>{issue.message}</p>
                  {issue.entityIds[0] && people.some((p) => p.id === issue.entityIds[0]) && (
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => {
                        onFocusPerson(issue.entityIds[0]!);
                        onClose();
                      }}
                    >
                      Mở thành viên liên quan →
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'export' && (
          <div className="export-pane">
            <div className="export-box">
              <h4>Xuất bản sao lưu JSON</h4>
              <p className="muted-copy">
                Bao gồm {people.length} thành viên, {parentChildEdges.length} quan hệ cha/mẹ – con và{' '}
                {unionEdges.length} quan hệ hôn phối.
              </p>
              <button className="button button--primary" type="button" onClick={handleDownloadExport}>
                ⌄ Tải xuống JSON
              </button>
            </div>

            <div className="export-box">
              <h4>Nhập JSON (Dry-run trước khi ghi)</h4>
              <input type="file" accept="application/json" onChange={handleFileChange} />
              <textarea
                rows={6}
                placeholder="Hoặc dán nội dung file JSON gia phả vào đây..."
                value={importText}
                onChange={(e) => {
                  setImportText(e.target.value);
                  setDryRun(null);
                  setImportError('');
                }}
              />
              <div className="export-actions">
                <button className="button button--secondary" type="button" onClick={handleDryRun}>
                  Kiểm tra (Dry-run)
                </button>
                <button
                  className="button button--primary"
                  type="button"
                  disabled={!dryRun?.valid}
                  onClick={handleApplyImport}
                >
                  Áp dụng import
                </button>
              </div>
              {dryRun && (
                <div className={`dry-run-box ${dryRun.valid ? 'is-valid' : 'is-invalid'}`}>
                  <strong>{dryRun.valid ? 'Hợp lệ, sẵn sàng import.' : 'Phát hiện lỗi:'}</strong>
                  <p>
                    Thành viên: {dryRun.counts.people} · Cha/mẹ – con: {dryRun.counts.parentChildEdges} ·
                    Hôn phối: {dryRun.counts.unionEdges} · Mộ vô danh: {dryRun.counts.anonymousGraves}
                  </p>
                  {dryRun.errors.length > 0 && (
                    <ul>
                      {dryRun.errors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {importMessage && <p className="success-copy">{importMessage}</p>}
              {importError && <p className="form-error" role="alert">{importError}</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
