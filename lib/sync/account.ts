import { z } from "zod";

export const accountResponseSchema = z.object({
  bConfigured: z.boolean(),
  user: z
    .object({
      id: z.string(),
      name: z.string(),
      image: z.string().nullable(),
      wcaId: z.string().nullable(),
    })
    .nullable(),
});
export type AccountResponse = z.infer<typeof accountResponseSchema>;
