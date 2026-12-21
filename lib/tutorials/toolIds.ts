/** The tools that have a tutorial, in the order of the Tools list (no content here, so routes stay small). */
export const A_TOOL_KEYS = ["algs", "solver", "goals", "linearfmc", "battle", "versus", "prestige", "timer", "scramble", "generator", "calculator"] as const;
export type ToolKey = (typeof A_TOOL_KEYS)[number];
