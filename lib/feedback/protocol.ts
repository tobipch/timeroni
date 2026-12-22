import * as z from "zod/mini";

/*
 * User feedback (user request 2026-12-22): plain text, no sign-in, stored without name, account or device id.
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
  /** Random id of the device, only for the daily limit (kept as a rate limit key, never with the text). */
  sDeviceId: z.string().check(z.regex(/^[\w-]{8,64}$/)),
});
export type FeedbackRequest = z.infer<typeof feedbackRequestSchema>;

/** The admin page's list (GET /api/admin/feedback), newest first. */
export const feedbackListSchema = z.object({
  nTotal: z.number(),
  nOpen: z.number(),
  aItems: z.array(z.object({ id: z.number(), at: z.number(), text: z.string(), device: z.string(), bInstalled: z.boolean(), bDone: z.boolean() })),
});
export type FeedbackList = z.infer<typeof feedbackListSchema>;
export type FeedbackItem = FeedbackList["aItems"][number];

export const feedbackActionSchema = z.object({ id: z.number().check(z.int(), z.positive()), action: z.enum(["done", "reopen", "delete"]) });
export type FeedbackAction = z.infer<typeof feedbackActionSchema>["action"];
