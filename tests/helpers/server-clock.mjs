// Loaded with `node --import` only by playwright.config.ts. The app itself has no switch for its clock.
import { pinnedDate } from "./pinned-clock.mjs";
globalThis.Date = pinnedDate() ?? globalThis.Date;
