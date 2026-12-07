import * as z from "zod/mini";

export const accountResponseSchema = z.object({
  bConfigured: z.boolean(),
  user: z.nullable(z.object({
      id: z.string(),
      name: z.string(),
      image: z.nullable(z.string()),
      wcaId: z.nullable(z.string()),
      /** May open the admin page (WCA ID in ADMIN_WCA_IDS). */
      bAdmin: z.optional(z.boolean()),
    })),
});
export type AccountResponse = z.infer<typeof accountResponseSchema>;
