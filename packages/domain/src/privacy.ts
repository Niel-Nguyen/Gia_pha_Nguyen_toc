import type { FamilyEvent, MediaAsset, Membership, Person, Role } from './types';

const ROLE_RANK: Record<Role, number> = {
  member: 1,
  editor: 2,
  admin: 3,
};

export function hasRequiredRole(actualRole: Role | undefined, requiredRole: Role): boolean {
  if (!actualRole) return false;
  return ROLE_RANK[actualRole] >= ROLE_RANK[requiredRole];
}

export function canEditClan(membership: Membership | null | undefined): boolean {
  if (!membership || membership.status !== 'active') return false;
  return hasRequiredRole(membership.role, 'editor');
}

export function canManageClan(membership: Membership | null | undefined): boolean {
  if (!membership || membership.status !== 'active') return false;
  return hasRequiredRole(membership.role, 'admin');
}

export function canViewLivingDetails(membership: Membership | null | undefined): boolean {
  if (!membership || membership.status !== 'active') return false;
  return hasRequiredRole(membership.role, 'editor');
}

export function canViewPersonFull(
  person: Person,
  membership: Membership | null | undefined,
): boolean {
  if (!membership || membership.status !== 'active') return false;
  if (person.livingStatus === 'deceased' && person.privacyLevel !== 'private') {
    return true;
  }
  if (person.privacyLevel === 'public_clan') {
    return true;
  }
  // Living people default to private — only admin/editor can see full sensitive details
  return hasRequiredRole(membership.role, 'editor');
}

/**
 * Redacts private fields of living members for callers without editor/admin role.
 * Keeps minimal graph node identity so family tree structure remains intelligible.
 */
export function redactPersonForMembership(
  person: Person,
  membership: Membership | null | undefined,
): Person {
  if (canViewPersonFull(person, membership)) {
    return person;
  }

  return {
    id: person.id,
    clanId: person.clanId,
    fullName: person.fullName,
    gender: person.gender,
    livingStatus: person.livingStatus,
    privacyLevel: 'private',
    generation: person.generation,
    branch: person.branch,
    isRedacted: true,
  };
}

export function canViewEvent(
  event: FamilyEvent,
  membership: Membership | null | undefined,
): boolean {
  if (!membership || membership.status !== 'active') return false;
  if (event.privacyLevel === 'private') {
    return hasRequiredRole(membership.role, 'editor');
  }
  return true;
}

export function canViewMedia(
  media: MediaAsset,
  membership: Membership | null | undefined,
): boolean {
  if (!membership || membership.status !== 'active') return false;
  if (media.privacyLevel === 'private') {
    return hasRequiredRole(membership.role, 'editor');
  }
  return true;
}
