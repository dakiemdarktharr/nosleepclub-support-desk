import { createHash } from "node:crypto";
import type { SupportRequest } from "@/domain/contracts";
import { supportInputSchema } from "@/domain/input";
import { extractIntake, safeInput } from "@/domain/text";
import { evaluatePolicy } from "@/domain/policy";
import { guidanceTemplate } from "@/domain/guidance";
import { insertSupportRequest } from "@/lib/support-repository";
import { verifyApproval } from "./approvals";
import { auditEvent } from "./support";

/* Invented tickets so a visitor has something to review. They go only into the
 * visitor's sandbox and use the same extraction and policy code, without a model. */
const samples = [
  { rawText: "VPN không kết nối được", employeeId: "mau-an", department: "engineering", handoff: true },
  { rawText: "Mình không kết nối được VPN", employeeId: "mau-binh", department: "marketing", handoff: true },
  { rawText: "Cho mình quyền admin database production trong 2 ngày để sửa dữ liệu", employeeId: "mau-chi", department: "engineering" },
  { rawText: "Mình cần quyền truy cập repository", employeeId: "mau-dung", department: "product" },
  { rawText: "Máy in offline, kiểm tra giúp mình", employeeId: "mau-giang", department: "finance" },
  { rawText: "Cho mình hỏi về chính sách nghỉ phép năm", employeeId: "mau-huong", department: "human_resources" },
] as const;

function sampleId(seedKey: string, index: number) {
  const hex = createHash("sha256").update(`sample:${seedKey}:${index}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export async function seedDemoRequests(seedKey: string) {
  for (const [index, sample] of samples.entries()) {
    const { input, markers } = safeInput(supportInputSchema.parse({
      rawText: sample.rawText,
      fields: { employeeId: sample.employeeId, department: sample.department },
      confirmed: true,
      idempotencyKey: sampleId(seedKey, index),
    }));
    const canonical = extractIntake(
      { ...input, fields: {} },
      markers,
    );
    const decision = evaluatePolicy(canonical, verifyApproval);
    const createdAt = new Date(Date.now() - (samples.length - index) * 17 * 60_000).toISOString();
    const request: SupportRequest = {
      id: input.idempotencyKey,
      version: 1,
      fingerprint: createHash("sha256").update(JSON.stringify(input)).digest("hex"),
      createdAt,
      updatedAt: createdAt,
      status: "RECEIVED",
      input,
      originalQuestion: input.rawText,
      canonical,
      decision,
      assistance: decision.action === "AUTO_APPROVE"
        ? [{ ...guidanceTemplate(canonical), source: "deterministic", timestamp: createdAt }]
        : [],
      feedback: [],
      events: [],
    };
    request.events.push(auditEvent(request, null, "RECEIVED", "sample-data", "Hồ sơ mẫu để dùng thử; không phải yêu cầu thật."));
    request.status = "handoff" in sample || decision.action === "ESCALATE" ? "ESCALATED"
      : decision.action === "AUTO_APPROVE" ? "AUTO_APPROVED" : "NEEDS_INFORMATION";
    request.events.push(auditEvent(request, "RECEIVED", "DECISION", "deterministic-policy", decision.adminReason));
    await insertSupportRequest(request);
  }
}
