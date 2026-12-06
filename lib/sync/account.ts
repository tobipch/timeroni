import { z } from "zod";

export const accountResponseSchema = z.object({
  bConfigured: z.boolean(),
  user: z
    .object({
      id: z.string(),
      name: z.string(),
      image: z.string().nullable(),
      wcaId: z.string().nullable(),
      /** May open the admin page (WCA ID in ADMIN_WCA_IDS). */
      bAdmin: z.boolean().optional(),
    })
    .nullable(),
});
export type AccountResponse = z.infer<typeof accountResponseSchema>;
