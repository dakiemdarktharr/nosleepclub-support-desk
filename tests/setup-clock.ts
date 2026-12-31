import { beforeEach, vi } from "vitest";
import { pinnedDate } from "./helpers/pinned-clock.mjs";

const pinned = pinnedDate();
if (pinned) {
  const pin = () => { if (!vi.isFakeTimers()) globalThis.Date = pinned; };
  pin();
  // vi.useRealTimers() in a test puts the machine's clock back.
  beforeEach(pin);
}
