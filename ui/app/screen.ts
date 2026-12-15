

/** What a view gives back: its HTML, and optionally what to do once that is on the page. */
export type Screen = string | { html: string; mounted?: () => void };
