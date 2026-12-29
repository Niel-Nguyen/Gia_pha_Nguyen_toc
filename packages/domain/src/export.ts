import type {
  Clan,
  AnonymousGrave,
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
  anonymousGraves?: AnonymousGrave[];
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
    anonymousGraves: number;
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
  anonymousGraves?: AnonymousGrave[];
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
    anonymousGraves: input.anonymousGraves ?? [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSafeGoogleMapsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      (hostname === 'google.com' ||
        hostname.endsWith('.google.com') ||
        hostname === 'goo.gl' ||
        hostname === 'maps.app.goo.gl')
    );
  } catch {
    return false;
  }
}

export function validateImportBundle(raw: unknown): ImportDryRunSummary {
  const errors: string[] = [];

  if (!isRecord(raw)) {
    return {
      valid: false,
      errors: ['Dữ liệu import phải là một đối tượng JSON hợp lệ.'],
      counts: {
        people: 0,
        parentChildEdges: 0,
        unionEdges: 0,
        events: 0,
        media: 0,
        anonymousGraves: 0,
      },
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
  const anonymousGraves = raw.anonymousGraves === undefined
    ? []
    : Array.isArray(raw.anonymousGraves)
      ? (raw.anonymousGraves as AnonymousGrave[])
      : null;

  if (!people) errors.push('Thiếu danh sách thành viên (people).');
  if (!parentChildEdges) errors.push('Thiếu danh sách quan hệ cha/mẹ – con (parentChildEdges).');
  if (!unionEdges) errors.push('Thiếu danh sách quan hệ hôn phối (unionEdges).');
  if (!anonymousGraves) errors.push('Danh sách mộ vô danh (anonymousGraves) không hợp lệ.');

  if (!people || !parentChildEdges || !unionEdges || !anonymousGraves) {
    return {
      valid: false,
      errors,
      counts: {
        people: people?.length ?? 0,
        parentChildEdges: parentChildEdges?.length ?? 0,
        unionEdges: unionEdges?.length ?? 0,
        events: events.length,
        media: media.length,
        anonymousGraves: anonymousGraves?.length ?? 0,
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

  const graveIds = new Set<string>();
  for (const grave of anonymousGraves) {
    if (
      !isRecord(grave) ||
      typeof grave.id !== 'string' ||
      grave.id.length === 0 ||
      grave.id.length > 64 ||
      typeof grave.number !== 'number' ||
      !Number.isInteger(grave.number) ||
      grave.number < 1 ||
      typeof grave.clanId !== 'string' ||
      typeof grave.createdAt !== 'string' ||
      (grave.burialAddress !== undefined && typeof grave.burialAddress !== 'string') ||
      (grave.burialMapUrl !== undefined &&
        (typeof grave.burialMapUrl !== 'string' || !isSafeGoogleMapsUrl(grave.burialMapUrl))) ||
      (!grave.burialAddress && !grave.burialMapUrl)
    ) {
      errors.push('Có bản ghi mộ vô danh thiếu mã, số mộ hoặc địa chỉ/liên kết bản đồ.');
      break;
    }
    if (graveIds.has(grave.id)) {
      errors.push(`Trùng mã mộ vô danh: ${grave.id}.`);
    }
    graveIds.add(grave.id);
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
      anonymousGraves: anonymousGraves.length,
    },
    healthIssues,
  };
}
