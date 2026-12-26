// Constants: storage key, spaced-repetition schedule, mastery levels, page sizes.


export const STORAGE_KEY = 'learnurdu1';
export const MIN = 60e3;
export const DAY = 864e5;

// Spaced repetition. A card's "box" (0-5) sets how long until it is due again,
// and the box also decides the mastery level shown to the learner.
export const GAPS = [0, 10 * MIN, DAY, 3 * DAY, 5 * DAY, 14 * DAY];
export const LEVELS = ['needs work', 'basic', 'basic', 'proficient', 'proficient', 'mastered'];
export const LEVEL_ORDER = ['new', 'needs work', 'basic', 'proficient', 'mastered'];
export const MAX_BOX = GAPS.length - 1;
export const EXAMPLE_LEVELS = ['proficient', 'mastered']; // example sentences unlock here

export const RETRY_AFTER = 3;  // a missed card comes back after this many other cards
export const MAX_REVIEWS = 20; // due reviews per session
export const AHEAD_SIZE = 10;  // cards per "review ahead" session
export const PAGE_SIZE = 50;   // word bank rows shown at a time
export const MAX_EXAMPLES = 3; // example sentences shown per word
