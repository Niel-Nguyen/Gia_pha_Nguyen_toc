import { z } from 'zod';
import { parseGenealogyDate } from '@giapha/domain';

export const genderSchema = z.enum(['male', 'female', 'other', 'unknown']);
export const livingStatusSchema = z.enum(['living', 'deceased', 'unknown']);
export const privacyLevelSchema = z.enum(['public_clan', 'members_only', 'private']);
export const relationshipTypeSchema = z.enum(['biological', 'adoptive', 'step']);
export const unionTypeSchema = z.enum(['marriage', 'partnership', 'divorced']);

const googleMapsUrlSchema = z
  .string()
  .url()
  .max(2048)
  .refine((value) => {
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
  }, 'Vui lòng nhập liên kết Google Maps hợp lệ.');

export const treeQuerySchema = z.object({
  rootPersonId: z.string().min(1).max(64).optional(),
  generations: z.coerce.number().int().min(1).optional(),
});

export const peopleQuerySchema = z.object({
  query: z.string().max(120).optional(),
  generation: z.coerce.number().int().min(1).optional(),
  branch: z.string().max(120).optional(),
  livingStatus: livingStatusSchema.optional(),
});

const partialGenealogyDateSchema = z
  .string()
  .trim()
  .max(32)
  .refine(
    (value) => value === '' || parseGenealogyDate(value) !== null,
    'Ngày cần theo định dạng ngày/tháng/năm, tháng/năm hoặc năm.',
  )
  .transform((value) => (value ? parseGenealogyDate(value)?.value ?? value : ''));

const personSchema = z.object({
  fullName: z.string().trim().min(1, 'Vui lòng nhập họ tên').max(200),
  nickname: z.string().trim().max(120).optional(),
  gender: genderSchema.default('unknown'),
  livingStatus: livingStatusSchema.default('living'),
  privacyLevel: privacyLevelSchema.optional(),
  birthYear: z.number().int().min(1000).max(2100).optional(),
  deathYear: z.number().int().min(1000).max(2100).optional(),
  birthDate: partialGenealogyDateSchema.optional(),
  deathDate: partialGenealogyDateSchema.optional(),
  birthPlace: z.string().trim().max(255).optional(),
  deathPlace: z.string().trim().max(255).optional(),
  avatarUrl: z
    .union([
      z.literal(''),
      z.string().url().max(500),
      z
        .string()
        .max(150_000)
        .regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/),
    ])
    .optional(),
  burialAddress: z.string().trim().max(1000).optional(),
  burialMapUrl: z.union([z.literal(''), googleMapsUrlSchema]).optional(),
  bio: z.string().trim().max(5000).optional(),
  generation: z.number().int().min(1).default(1),
  branch: z.string().trim().min(1).max(120).default('Chi trưởng'),
});

function normalizePersonDates<T extends { birthDate?: string; deathDate?: string }>(person: T) {
  return {
    ...person,
    ...(person.birthDate !== undefined
      ? {
          birthYear: person.birthDate ? parseGenealogyDate(person.birthDate)?.year : undefined,
          birthDate: person.birthDate || undefined,
        }
      : {}),
    ...(person.deathDate !== undefined
      ? {
          deathYear: person.deathDate ? parseGenealogyDate(person.deathDate)?.year : undefined,
          deathDate: person.deathDate || undefined,
        }
      : {}),
  };
}

export const createPersonSchema = personSchema.transform(normalizePersonDates);
export const updatePersonSchema = personSchema.partial().transform(normalizePersonDates);

const anonymousGraveFieldsSchema = z.object({
  burialAddress: z.string().trim().max(1000).optional(),
  burialMapUrl: z.union([z.literal(''), googleMapsUrlSchema]).optional(),
});

export const createAnonymousGraveSchema = anonymousGraveFieldsSchema.refine(
  (value) => Boolean(value.burialAddress || value.burialMapUrl),
  'Cần nhập địa chỉ hoặc liên kết Google Maps.',
);

export const updateAnonymousGraveSchema = anonymousGraveFieldsSchema
  .partial()
  .refine(
    (value) => value.burialAddress !== undefined || value.burialMapUrl !== undefined,
    'Cần cập nhật địa chỉ hoặc liên kết Google Maps.',
  );

export const anonymousGraveNumberSchema = z.coerce.number().int().positive();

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
