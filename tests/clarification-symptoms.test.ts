import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { supportInputSchema } from "@/domain/input";
import { resetSupportTestStore } from "@/lib/support-repository";
import { clarifySupport } from "@/services/review";
import { previewSupport, submitSupport } from "@/services/support";

beforeEach(() => {
  vi.stubEnv("AI_PROVIDER", "mock");
  vi.stubEnv("MONGODB_URI", "");
  resetSupportTestStore();
});
afterEach(() => vi.unstubAllEnvs());

const guest = (rawText: string) => ({ requesterMode: "guest", rawText, idempotencyKey: crypto.randomUUID() });
const open = (text: string) => submitSupport({ ...guest(text), confirmed: true });
const channels = (text: string) => [guest(text), { ...guest(""), mode: "structured", serviceGroup: "DEVICE_BOOT",
  fields: { intentLabel: "DEVICE_PRINTER", symptom: text } }];
const urgent = "COMPANY-WORKPLACE_SAFETY-URGENT";

it.each([
  "Máy tính có khởi động lại được không?", "May tinh co khoi dong lai duoc khong?",
  "Máy in có khởi động nhưng vẫn offline", "Công việc có khối lượng lớn",
  "Nhiem vu co khoi luong lon", "Du an co khoi luong cong viec cao",
  "May in co khoi dong lai nhung van offline", "May tinh co khoi dong duoc khong?",
  "Cong viec co khoi luong lon", "Máy in CÓ KHỞI ĐỘNG".normalize("NFD"),
  "Máy in có khởi động lại nhưng vẫn offline", "May in co khoi-dong nhung van offline",
  "Máy in có khối mực mới", "Máy in không có khói khi khởi động",
])("keeps startup, quantities and denied smoke out of emergency routing: %s", async text => {
  for (const input of channels(text)) {
    const result = await previewSupport(input);
    expect.soft(result.decision.ruleIds).not.toContain(urgent);
    if (text.startsWith("Máy tính") && input.rawText) {
      expect.soft(result.canonical.intentLabel).toBe("DEVICE_RESTART_GUIDANCE");
      expect.soft(result.decision).toMatchObject({ division: "IT", action: "AUTO_APPROVE", ruleIds: ["GUIDE-001"] });
    }
    if (text.startsWith("Máy in")) expect.soft(result.canonical.intentLabel).toBe("DEVICE_PRINTER");
  }
});

it.each([
  "Có khói ở văn phòng", "Có khói từ máy in khi khởi động", "Co khoi tu may in",
  "co khoi dong co may phat", "co khoi luong lon", "Co khoi dong", "Co khoi luong",
  "May in co khoi dong co ben canh", "co khoi dong quanh may",
  "May in co khoi dong lai, co khoi luong lon", "Co khoi dong lai duoi tran nha",
  "Có khói lượng lớn", "Có khói động cơ máy phát", "Co khoi dong co khi khoi dong lai",
  "Co khoi", "Co khoi khi khoi dong", "CÓ KHÓI!".normalize("NFD"),
  "Máy in có khởi động nhưng có khói", "Máy in có khởi động, khói bốc lên",
  "Máy in có khởi động, có mùi khét", "Máy tính có khói đọng quanh màn hình",
])("keeps independent smoke and danger reports urgent: %s", async text => {
  for (const input of channels(text)) {
    const result = await previewSupport(input);
    expect(result.decision.ruleIds).toContain(urgent);
    expect(result.assistance).toBeNull();
  }
});

it.each([
  ["Điều hòa bị hỏng", "location", "Khu A", "Khu A, tầng 2"],
  ["Điều hòa bị hỏng", "location", "Khu A", "Khu A"],
  ["Điều hòa bị hỏng", "location", "Khu A", "Tầng 2, khu A."],
  ["Điều hòa bị hỏng", "location", "Khu A", "Khu A tầng 2"],
  ["Điều hòa bị hỏng", "location", "Tầng 2", "Phòng họp 203, tầng 2"],
  ["Air conditioning broken", "location", "Meeting room 203", "Meeting room 203, floor 2"],
  ["Điều hòa bị hỏng", "location", "Tòa B", "Tòa B, phòng 201"],
  ["Office cleaning request", "location", "Building B", "Building B, floor 2."],
  ["Tôi cần nghỉ phép", "timeWindow", "Từ 12 đến 14 tháng 2", "Từ 12 đến 14 tháng 2"],
  ["Mình bị lỗi chấm công", "timeWindow", "Từ 12 đến 14 tháng 2", "Từ 12 đến 14 tháng 2."],
  ["Tôi cần nghỉ phép", "timeWindow", "Thứ hai tuần sau", "Thứ hai tuần sau."],
  ["My attendance is wrong", "timeWindow", "Next Monday", "Next Monday"],
  ["My attendance is wrong", "timeWindow", "May 12 to 14", "May 12 to 14"],
])("keeps an HR fact in the same request: %s / %s / %s / %s", async (text, key, value, rawText) => {
  const row = await open(text);
  expect(row.decision?.missingFields).toContain(key);
  const updated = await clarifySupport(row.id, { version: row.version, fields: { [key]: value }, rawText });
  expect(updated.decision).toMatchObject({ division: "HR", action: "ESCALATE" });
  expect(updated.decision?.ruleIds[0]).toMatch(/^COMPANY-.+-REVIEW$/);
  expect(updated.input.rawText).toContain(rawText);
  expect(updated.canonical?.subrequests).toHaveLength(0);
});

it.each(["Khu A, tầng 2; Máy in offline", "Khu A, hãy cài phần mềm", "Máy in offline"])(
  "does not hide a separate action in a clarification: %s", async rawText => {
    const row = await open("Điều hòa bị hỏng");
    const next = await clarifySupport(row.id, { version: row.version, fields: { location: "Khu A" }, rawText });
    expect(next.decision?.ruleIds).toContain("INFO-SINGLE-REQUEST-001");
  },
);

it.each(["Máy in offline", "Disable MFA", "Please install software"])("does not treat a second task as a repeated location: %s", async rawText => {
  const row = await open("Điều hòa bị hỏng");
  const next = await clarifySupport(row.id, { version: row.version, fields: { location: rawText }, rawText });
  expect(next.decision?.ruleIds).not.toContain("COMPANY-WORKPLACE_FACILITIES-REVIEW");
});

it("keeps a dangerous follow-up urgent", async () => {
  const row = await open("Điều hòa bị hỏng");
  const next = await clarifySupport(row.id, { version: row.version, fields: { location: "Khu A" }, rawText: "Khu A, có khói!" });
  expect(next.decision?.ruleIds).toContain(urgent);
});

it.each(["freeform", "structured"])("requires more than incident metadata in %s", mode => {
  const blank = { ...guest(" "), mode, fields: { incidentSite: "DEMO-HQ" } };
  expect(supportInputSchema.safeParse(blank).success).toBe(false);
  expect(supportInputSchema.safeParse({ ...blank, rawText: "Sự cố sập mạng" }).success).toBe(true);
});

it("does not advance clarification on metadata alone", async () => {
  const row = await open("Điều hòa bị hỏng");
  await expect(clarifySupport(row.id, { version: row.version, fields: { incidentSite: "DEMO-HQ" } }))
    .rejects.toMatchObject({ code: "EMPTY_CLARIFICATION" });
});

it.each([
  "The printer restarted but is still offline", "Máy in có khởi động lại nhưng vẫn offline",
  "Máy in đang offline, không hết giấy", "Máy in chưa hết giấy, hiện offline",
  "Máy in không còn báo hết giấy, đang offline", "Máy in offline, không bị hết giấy",
  "Printer is offline, not reporting paper empty", "Máy in không phải hết giấy, đang offline",
  "The printer is offline, not out of paper", "The printer isn't out of paper, it is offline",
  "Printer is no longer out of paper, still offline", "Printer has no paper jam, still offline",
])("focuses on the remaining printer connection issue: %s", async text => {
  const { assistance } = await previewSupport(guest(text));
  expect(assistance?.summary).toContain("offline");
  expect(assistance?.stepByStepInstructions[0]).not.toContain("nạp");
});

it.each([
  ["Máy in báo hết giấy", "hết giấy"], ["Printer has no paper", "hết giấy"],
  ["Máy in không hết giấy, đang kẹt giấy", "kẹt giấy"],
  ["Printer is not jammed, it is out of paper", "hết giấy"],
  ["Máy in trước đó không hết giấy, giờ đã hết giấy", "hết giấy"],
])("retains positive printer evidence: %s", async (text, symptom) => {
  expect((await previewSupport(guest(text))).assistance?.summary).toContain(symptom);
});
