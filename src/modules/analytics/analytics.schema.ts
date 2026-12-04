import { z } from "zod";

export const workspaceAnalyticsParamsSchema = z.object({
  workspaceId: z.string().uuid("Invalid workspace ID format"),
});

export type WorkspaceAnalyticsParams = z.infer<
  typeof workspaceAnalyticsParamsSchema
>;

