import type {
  Clan,
  FamilyEvent,
  MediaAsset,
  ParentChildEdge,
  Person,
  UnionEdge,
} from './types';
import { checkDataHealth } from './graph';
import type { DataHealthIssue } from './types';

export interface ClanExportBundle {
  schemaVersion: 1;
  exportedAt: string;
  clan: Clan;
  people: Person[];
  parentChildEdges: ParentChildEdge[];
  unionEdges: UnionEdge[];
  events: FamilyEvent[];
  media: MediaAsset[];
}

export interface ImportDryRunSummary {
  valid: boolean;
  errors: string[];
  counts: {
    people: number;
    parentChildEdges: number;
    unionEdges: number;
    events: number;
    media: number;
  };
  healthIssues: DataHealthIssue[];
}

export function createClanExportBundle(input: {
  clan: Clan;
  people: Person[];
  parentChildEdges: ParentChildEdge[];
  unionEdges: UnionEdge[];
  events?: FamilyEvent[];
  media?: MediaAsset[];
}): ClanExportBundle {
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    clan: input.clan,
    people: input.people,
    parentChildEdges: input.parentChildEdges,
    unionEdges: input.unionEdges,
    events: input.events ?? [],
    media: input.media ?? [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateImportBundle(raw: unknown): ImportDryRunSummary {
  const errors: string[] = [];

  if (!isRecord(raw)) {
    return {
      valid: false,
      errors: ['Dữ liệu import phải là một đối tượng JSON hợp lệ.'],
      counts: { people: 0, parentChildEdges: 0, unionEdges: 0, events: 0, media: 0 },
      healthIssues: [],
    };
  }

  if (raw.schemaVersion !== 1) {
    errors.push('Phiên bản schemaVersion không được hỗ trợ (yêu cầu 1).');
  }

  if (!isRecord(raw.clan) || typeof raw.clan.id !== 'string' || typeof raw.clan.name !== 'string') {
    errors.push('Thiếu thông tin dòng họ (clan.id, clan.name).');
  }

  const people = Array.isArray(raw.people) ? (raw.people as Person[]) : null;
  const parentChildEdges = Array.isArray(raw.parentChildEdges)
    ? (raw.parentChildEdges as ParentChildEdge[])
    : null;
  const unionEdges = Array.isArray(raw.unionEdges) ? (raw.unionEdges as UnionEdge[]) : null;
  const events = Array.isArray(raw.events) ? (raw.events as FamilyEvent[]) : [];
  const media = Array.isArray(raw.media) ? (raw.media as MediaAsset[]) : [];

  if (!people) errors.push('Thiếu danh sách thành viên (people).');
  if (!parentChildEdges) errors.push('Thiếu danh sách quan hệ cha/mẹ – con (parentChildEdges).');
  if (!unionEdges) errors.push('Thiếu danh sách quan hệ hôn phối (unionEdges).');

  if (!people || !parentChildEdges || !unionEdges) {
    return {
      valid: false,
      errors,
      counts: {
        people: people?.length ?? 0,
        parentChildEdges: parentChildEdges?.length ?? 0,
        unionEdges: unionEdges?.length ?? 0,
        events: events.length,
        media: media.length,
      },
      healthIssues: [],
    };
  }

  const personIds = new Set<string>();
  for (const person of people) {
    if (!isRecord(person) || typeof person.id !== 'string' || typeof person.fullName !== 'string') {
      errors.push('Có bản ghi thành viên thiếu id hoặc fullName.');
      break;
    }
    if (personIds.has(person.id)) {
      errors.push(`Trùng mã thành viên: ${person.id}.`);
    }
    personIds.add(person.id);
  }

  for (const edge of parentChildEdges) {
    if (!personIds.has(edge.parentId) || !personIds.has(edge.childId)) {
      errors.push(`Quan hệ cha/mẹ – con tham chiếu thành viên không tồn tại (${edge.parentId} → ${edge.childId}).`);
    }
  }

  for (const union of unionEdges) {
    if (!personIds.has(union.partnerAId) || !personIds.has(union.partnerBId)) {
      errors.push(`Quan hệ hôn phối tham chiếu thành viên không tồn tại (${union.partnerAId} ↔ ${union.partnerBId}).`);
    }
  }

  const healthIssues = checkDataHealth(people, parentChildEdges, unionEdges);
  const fatalHealthErrors = healthIssues.filter((issue) => issue.severity === 'error');
  for (const issue of fatalHealthErrors) {
    errors.push(issue.message);
  }

  return {
    valid: errors.length === 0,
    errors,
    counts: {
      people: people.length,
      parentChildEdges: parentChildEdges.length,
      unionEdges: unionEdges.length,
      events: events.length,
      media: media.length,
    },
    healthIssues,
  };
}
