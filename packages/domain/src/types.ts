export type Gender = 'male' | 'female' | 'other' | 'unknown';
export type LivingStatus = 'living' | 'deceased' | 'unknown';
export type RelationshipType = 'biological' | 'adoptive' | 'step';
export type UnionType = 'marriage' | 'partnership' | 'divorced';
export type Role = 'admin' | 'editor' | 'member';
export type MembershipStatus = 'active' | 'pending' | 'revoked';
export type PrivacyLevel = 'public_clan' | 'members_only' | 'private';

export interface Clan {
  id: string;
  name: string;
  slug: string;
  description?: string;
  rootPersonId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Membership {
  id: string;
  clanId: string;
  userId: string;
  role: Role;
  status: MembershipStatus;
  allowedBranches?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Person {
  id: string;
  clanId?: string;
  fullName: string;
  nickname?: string;
  gender: Gender;
  livingStatus: LivingStatus;
  privacyLevel?: PrivacyLevel;
  birthYear?: number;
  deathYear?: number;
  birthDate?: string;
  deathDate?: string;
  birthPlace?: string;
  deathPlace?: string;
  avatarUrl?: string;
  burialAddress?: string;
  burialMapUrl?: string;
  bio?: string;
  generation: number;
  branch: string;
  isRedacted?: boolean;
}

export interface AnonymousGrave {
  id: string;
  number: number;
  clanId: string;
  burialAddress?: string;
  burialMapUrl?: string;
  createdAt: string;
}

export interface ParentChildEdge {
  id?: string;
  clanId?: string;
  parentId: string;
  childId: string;
  relationshipType: RelationshipType;
}

export interface UnionEdge {
  id: string;
  clanId?: string;
  partnerAId: string;
  partnerBId: string;
  type: UnionType;
  startYear?: number;
  endYear?: number;
}

export type EventType =
  | 'birth'
  | 'death'
  | 'marriage'
  | 'burial'
  | 'migration'
  | 'milestone'
  | 'other';

export interface FamilyEvent {
  id: string;
  clanId: string;
  personId: string;
  type: EventType;
  title: string;
  date?: string;
  year?: number;
  place?: string;
  description?: string;
  privacyLevel: PrivacyLevel;
  createdAt: string;
}

export type MediaType = 'image' | 'document';

export interface MediaAsset {
  id: string;
  clanId: string;
  personId?: string;
  eventId?: string;
  type: MediaType;
  url: string;
  caption?: string;
  privacyLevel: PrivacyLevel;
  createdAt: string;
}

export type RevisionEntityType =
  | 'clan'
  | 'person'
  | 'parent_child'
  | 'union'
  | 'event'
  | 'media'
  | 'anonymous_grave';
export type RevisionAction = 'create' | 'update' | 'delete' | 'import' | 'undo';

export interface Revision {
  id: string;
  clanId: string;
  entityType: RevisionEntityType;
  entityId: string;
  action: RevisionAction;
  actorUserId: string;
  actorName?: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  summary?: string;
  createdAt: string;
}

export type KinshipEdgeKind = 'parent' | 'child' | 'spouse';

export interface KinshipEdge {
  from: string;
  to: string;
  kind: KinshipEdgeKind;
}

export interface KinshipPath {
  personIds: string[];
  edges: KinshipEdge[];
}

export type KinshipStatus = 'self' | 'known' | 'unknown';

export type KinshipCode =
  | 'self'
  | 'father'
  | 'mother'
  | 'parent'
  | 'child'
  | 'husband'
  | 'wife'
  | 'spouse'
  | 'grandfather'
  | 'grandmother'
  | 'grandparent'
  | 'great_grandparent'
  | 'grandchild'
  | 'descendant'
  | 'older_brother'
  | 'older_sister'
  | 'younger_sibling'
  | 'sibling'
  | 'uncle_bac'
  | 'uncle_chu'
  | 'aunt_co'
  | 'aunt_di'
  | 'uncle_cau'
  | 'uncle_aunt'
  | 'unknown';

export interface KinshipStepDescription {
  fromId: string;
  toId: string;
  kind: KinshipEdgeKind;
  label: string;
}

export interface KinshipResult {
  status: KinshipStatus;
  code: KinshipCode;
  label: string;
  path: KinshipPath | null;
  steps: KinshipStepDescription[];
  reason?: string;
}

export interface EdgeValidationResult {
  ok: boolean;
  reason?:
    | 'self_link'
    | 'missing_person'
    | 'duplicate_edge'
    | 'cycle_detected'
    | 'invalid_input';
  message?: string;
}

export interface GraphProjection {
  rootPersonId: string;
  maxGenerations: number;
  people: Person[];
  parentChildEdges: ParentChildEdge[];
  unionEdges: UnionEdge[];
  generations: Record<string, number>;
}

export type DataHealthIssueCode =
  | 'cycle_detected'
  | 'duplicate_relationship'
  | 'self_relationship'
  | 'invalid_date_range'
  | 'child_older_than_parent'
  | 'isolated_person'
  | 'potential_duplicate_person';

export type DataHealthSeverity = 'error' | 'warning';

export interface DataHealthIssue {
  code: DataHealthIssueCode;
  severity: DataHealthSeverity;
  message: string;
  entityIds: string[];
}
