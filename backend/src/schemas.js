import { z } from 'zod';

const PHOTO_KEY_RE = /^uploads\/[a-f0-9-]{36}\.(jpg|png|webp)$/;

const title = z.string().trim().min(3).max(120);
const description = z.string().max(2000);
const location = z.string().trim().min(2).max(120);
const contact = z.string().trim().min(3).max(120);
const photoKey = z.string().regex(PHOTO_KEY_RE);

export const createSchema = z
  .object({
    type: z.enum(['lost', 'found']),
    title,
    description: description.optional(),
    location,
    contact,
    photoKey: photoKey.nullish(),
  })
  .strict();

export const updateSchema = z
  .object({
    title: title.optional(),
    description: description.optional(),
    location: location.optional(),
    contact: contact.optional(),
    status: z.enum(['open', 'resolved']).optional(),
    photoKey: photoKey.nullable().optional(),
  })
  .strict();

export const listQuerySchema = z
  .object({
    type: z.enum(['lost', 'found']).optional(),
    status: z.enum(['open', 'resolved']).optional(),
    q: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();

export const presignSchema = z.object({ contentType: z.string() }).strict();

export const idSchema = z.string().regex(/^\d{1,9}$/).transform(Number).pipe(z.number().int().min(1));
