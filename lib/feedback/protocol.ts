import * as z from "zod/mini";

/*
 * User feedback (user request 2026-12-22): plain text, no sign-in needed. Signed-in users send it with their
 * WCA account (user request 2026-12-29: a way to get back to them); others stay anonymous. Never with a device id.
 */

export const N_FEEDBACK_MAX = 1000;
/** Per UTC day: messages per device, and per IP address (a competition shares one Wi-Fi). */
export const N_FEEDBACK_DEVICE_MAX = 5;
export const N_FEEDBACK_IP_MAX = 20;

const A_FEEDBACK_DEVICES = ["iPhone", "iPad", "Android", "Computer"] as const;
export type FeedbackDevice = (typeof A_FEEDBACK_DEVICES)[number];

export const feedbackRequestSchema = z.object({
  text: z.string().check(z.trim(), z.minLength(1), z.maxLength(N_FEEDBACK_MAX)),
  device: z.enum(A_FEEDBACK_DEVICES),
  bInstalled: z.boolean(),
  /** The form said that the WCA account is sent along (signed in); the server takes the account from the session. */
  bWithAccount: z._default(z.boolean(), false),
  /** Random id of the device, only for the daily limit (kept as a rate limit key, never with the text). */
  sDeviceId: z.string().check(z.regex(/^[\w-]{8,64}$/)),
});
export type FeedbackRequest = z.infer<typeof feedbackRequestSchema>;

/** The admin page's inbox (GET /api/admin/feedback) or archive (?archive=1), newest first; the counts cover both. */
export const feedbackListSchema = z.object({
  nOpen: z.number(),
  nArchived: z.number(),
  aItems: z.array(z.object({ id: z.number(), at: z.number(), text: z.string(), device: z.string(), bInstalled: z.boolean(), sName: z.nullable(z.string()), sWcaId: z.nullable(z.string()) })),
});
export type FeedbackList = z.infer<typeof feedbackListSchema>;

/** The only action on a feedback: archive it (POST /api/admin/feedback). */
export const feedbackArchiveSchema = z.object({ id: z.number().check(z.int(), z.positive()) });
