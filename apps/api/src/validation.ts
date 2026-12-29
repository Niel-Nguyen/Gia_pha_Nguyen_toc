import { z } from 'zod';

export const genderSchema = z.enum(['male', 'female', 'other', 'unknown']);
export const livingStatusSchema = z.enum(['living', 'deceased', 'unknown']);
export const privacyLevelSchema = z.enum(['public_clan', 'members_only', 'private']);
export const relationshipTypeSchema = z.enum(['biological', 'adoptive', 'step']);
export const unionTypeSchema = z.enum(['marriage', 'partnership', 'divorced']);

export const treeQuerySchema = z.object({
  rootPersonId: z.string().min(1).max(64).optional(),
  generations: z.coerce.number().int().min(1).max(10).optional(),
});

export const peopleQuerySchema = z.object({
  query: z.string().max(120).optional(),
  generation: z.coerce.number().int().min(1).max(50).optional(),
  branch: z.string().max(120).optional(),
  livingStatus: livingStatusSchema.optional(),
});

export const createPersonSchema = z.object({
  fullName: z.string().trim().min(1, 'Vui lòng nhập họ tên').max(200),
  nickname: z.string().trim().max(120).optional(),
  gender: genderSchema.default('unknown'),
  livingStatus: livingStatusSchema.default('living'),
  privacyLevel: privacyLevelSchema.optional(),
  birthYear: z.number().int().min(1000).max(2100).optional(),
  deathYear: z.number().int().min(1000).max(2100).optional(),
  birthDate: z.string().max(32).optional(),
  deathDate: z.string().max(32).optional(),
  birthPlace: z.string().trim().max(255).optional(),
  deathPlace: z.string().trim().max(255).optional(),
  avatarUrl: z.string().url().max(500).optional(),
  bio: z.string().trim().max(5000).optional(),
  generation: z.number().int().min(1).max(50).default(1),
  branch: z.string().trim().min(1).max(120).default('Chi trưởng'),
});

export const updatePersonSchema = createPersonSchema.partial();

export const createRelationshipSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('parent_child'),
    parentId: z.string().min(1).max(64),
    childId: z.string().min(1).max(64),
    relationshipType: relationshipTypeSchema.default('biological'),
  }),
  z.object({
    kind: z.literal('union'),
    partnerAId: z.string().min(1).max(64),
    partnerBId: z.string().min(1).max(64),
    type: unionTypeSchema.default('marriage'),
    startYear: z.number().int().min(1000).max(2100).optional(),
    endYear: z.number().int().min(1000).max(2100).optional(),
  }),
]);

export const kinshipQuerySchema = z.object({
  from: z.string().min(1).max(64),
  to: z.string().min(1).max(64),
});

export const importQuerySchema = z.object({
  dryRun: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v !== 'false'),
});

export const eventTypeSchema = z.enum([
  'birth',
  'death',
  'marriage',
  'burial',
  'migration',
  'milestone',
  'other',
]);

export const createEventSchema = z.object({
  personId: z.string().min(1).max(64),
  type: eventTypeSchema.default('milestone'),
  title: z.string().trim().min(1, 'Vui lòng nhập tiêu đề sự kiện').max(200),
  date: z.string().max(32).optional(),
  year: z.number().int().min(1000).max(2100).optional(),
  place: z.string().trim().max(255).optional(),
  description: z.string().trim().max(2000).optional(),
  privacyLevel: privacyLevelSchema.optional(),
});

export const updateMembershipSchema = z.object({
  role: z.enum(['admin', 'editor', 'member']),
  status: z.enum(['active', 'pending', 'revoked']),
  allowedBranches: z.array(z.string().min(1).max(120)).optional(),
});
