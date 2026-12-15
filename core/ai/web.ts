// Small helpers for addresses the AI reports from the web.

/** The host name of an address, or "" when it is not one. */
export const host = (u: string): string => { try { return new URL(u).hostname; } catch { return ""; } };
