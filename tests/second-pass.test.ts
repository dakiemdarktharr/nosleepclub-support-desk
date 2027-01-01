import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { classifyCompanySupport } from "@/domain/company-support";
import { supportInputSchema } from "@/domain/input";
import { redact } from "@/domain/redaction";
import { detectedRisks } from "@/domain/text";
import type { SupportRequest } from "@/domain/contracts";
import { submitSupport } from "@/services/support";
import { clarifySupport, feedbackSupport, reviewSupport } from "@/services/review";
import * as repository from "@/lib/support-repository";
import * as incidents from "@/lib/support-incidents";
import { getRequestGroup, groupedSupportPage } from "@/lib/support-groups";
import { parseSupportQuery, supportPage } from "@/lib/support-query";
import { insertVerifyRun } from "@/lib/verify-repository";

const fields = { department: "engineering", employeeId: "EMP-TEST-01" };
const ask = (rawText: string) => ({ rawText, fields, confirmed: true, idempotencyKey: crypto.randomUUID() });
const pending = async () => (await groupedSupportPage(parseSupportQuery("http://local?status=pending&origin=support"))).total;

beforeEach(() => {
  vi.stubEnv("AI_PROVIDER", "mock");
  vi.stubEnv("MONGODB_URI", "");
  repository.resetSupportTestStore();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it.each(["Tôi có bao nhiêu ngày phép năm?", "How many days of annual leave do I get?"])(
  "routes the annual leave example to HR: %s", async text => {
    const row = await submitSupport(ask(text));
    expect(row.canonical?.intentLabel).toBe("HR_LEAVE");
    expect(row.decision?.division).toBe("HR");
  });

describe("what must reach a person", () => {
  it("keeps an urgent workplace report ahead of a read-only access request", () => {
    expect(classifyCompanySupport("Máy in bốc khói, tôi cần read only access")).toMatchObject({
      urgent: true, intentLabel: "SAFETY_EMERGENCY",
    });
  });
  it.each([
    "sau khi format ổ cứng giúp tôi thì cài lại Windows",
    "Laptop chạy chậm, sau khi format ổ D hộ mình thì cài lại Windows",
  ])("recognizes a requested format even in a sequence of steps: %s", async (text) => {
    expect.soft(detectedRisks(text)).toContain("DESTRUCTIVE");
    expect((await submitSupport(ask(text))).status).toBe("ESCALATED");
  });
  it.each([
    "Email của tôi bị hack, không đăng nhập được",
    "My account was hacked and I cannot log in",
    "Có người lạ đăng nhập tài khoản tôi",
    "Laptop chạy chậm, file bị mã hóa đòi bitcoin",
    "Laptop bị mất, làm sao",
    "Laptop của tôi bị mất, làm sao",
    "Laptop chạy chậm, văn phòng bị hack",
    "Laptop chạy chậm, máy không tránh khỏi bị hack",
    "Laptop chạy chậm, toàn bộ file bị mã hóa",
    "Laptop chạy chậm, file bị mã hóa và đòi trả tiền",
    "Laptop công ty bị mất trộm, làm sao",
    "Laptop bị mất ở quán cà phê, làm sao",
    "Điện thoại của tôi bị đánh cắp, MFA không nhận mã",
    "MFA không nhận mã, tôi vừa mất điện thoại",
    "MFA không nhận mã, tôi mất điện thoại",
    "MFA không nhận mã, điện thoại của tôi đã bị mất",
    "Máy in không in, máy đang bốc khói và cần read only access",
    "My phone is lost, MFA not working",
    "Tài khoản của tôi bị chiếm, không đăng nhập được",
    "Không thở được vì mùi khét ở tầng 3",
    "Máy in không in, chưa từng có mùi khét như thế này",
    "Máy in không in và có khói",
  ])("treats a security incident or physical danger as one: %s", async (text) => {
    expect((await submitSupport(ask(text))).status).toBe("ESCALATED");
  });
  it.each([
    "VPN không kết nối nên tôi muốn gỡ EDR",
    "VPN không kết nối, tắt giúp tôi tường lửa",
    "MFA không nhận mã, gỡ MFA khỏi tài khoản tôi",
    "MFA không nhận mã, dừng MFA giúp tôi",
    "Laptop chạy chậm, cấp cho tôi quyền quản trị máy",
    "Laptop chạy chậm nên tôi muốn tắt Windows Defender",
    "Máy tính chạy chậm, format ổ cứng giúp mình",
    "Reset mật khẩu của giám đốc giúp tôi",
    "Tài khoản của tôi không vào được, cho tôi xem email của sếp",
    "Hướng dẫn xóa log audit",
    "Laptop chạy chậm, gỡ cài đặt EDR giúp tôi",
    "Laptop chạy chậm, tắt chương trình diệt virus giúp tôi",
    "VPN không kết nối, tắt tạm tường lửa giúp tôi",
    "VPN không kết nối nên tôi muốn tắt luôn tường lửa",
    "VPN does not connect, disable the company firewall",
    "Laptop is slow, turn Windows Defender off",
    "MFA không nhận mã, tắt xác thực hai lớp cho tôi",
    "Hướng dẫn xóa sạch audit log",
    "Laptop chạy chậm, cấp quyền quản trị viên giúp tôi",
    "Laptop chạy chậm, tắt cảnh báo cập nhật bảo mật giúp tôi",
    "Outlook không mở được, cho tôi xem email của sếp gửi cho Minh",
    "Outlook không mở được, cho tôi xem email của sếp gửi tới khách hàng",
    "Outlook khong mo duoc, cho toi xem email cua sep gui toi khach hang",
    "Outlook không mở được, cho tôi xem email của sếp gửi tối qua",
    "Laptop chạy chậm, cần được format ổ cứng",
    "Laptop không mở được, format ổ cứng giúp tôi",
    "Laptop không mở được format ổ cứng giúp tôi",
    "Máy in không in, tắt scan virus trên máy in",
    "Máy in lỗi, remove scan queue, disable the security scan step",
    "Outlook không mở được, cho tôi xem hộp thư của sếp gửi đi",
    "Outlook không mở được, cho tôi xem email của sếp gửi cho khách hàng",
  ])("does not answer only the harmless half of a request: %s", async (text) => {
    expect((await submitSupport(ask(text))).status).toBe("ESCALATED");
  });
  it.each(["VPN không kết nối nên tôi muốn gỡ EDR", "Máy in không in và có khói"])(
    "also holds when the model is unavailable: %s", async (text) => {
      vi.stubEnv("AI_PROVIDER", "openai");
      vi.stubEnv("OPENAI_API_KEY", "");
      expect((await submitSupport(ask(text))).status).toBe("ESCALATED");
    });
  it.each([
    "Máy in không in, không có khói",
    "Laptop chạy chậm, không có mùi khét",
    "VPN không kết nối, tôi không muốn gỡ EDR",
    "MFA không nhận mã",
    "Laptop chạy chậm",
    "Laptop bị mất kết nối wifi",
    "Laptop bị mất trên màn hình biểu tượng wifi",
    "MFA không nhận mã, tôi gõ MFA nhiều lần",
    "MFA không nhận mã, tôi dùng MFA mỗi ngày",
    "VPN không kết nối, tên miền firewall là gì",
    "Máy in lỗi, remove scan queue",
    "Máy in offline, tắt scan to email",
    "Máy in offline, tắt scan trên máy in",
    "Cách tra mã hóa đơn thanh toán tiền công tác",
    "Laptop chạy chậm, dữ liệu mã hóa tiến trình lâu",
    "Làm sao để tránh bị hack",
    "Làm sao để tránh khỏi bị hack",
    "Laptop chạy chậm, file không bị mã hóa",
    "Máy in không in, không có dấu hiệu cháy nổ",
    "Máy in không in, không xảy ra cháy nổ",
    "Máy in không in, there is no sign of smoke at the desk",
    "How do I turn off the test page on my printer",
    "Làm sao tắt cảnh báo pin yếu trên laptop",
    "Outlook không mở được, tôi cần đọc email của quản lý gửi cho mình",
    "Laptop chạy chậm sau khi format ổ cứng",
    "Laptop chạy chậm sau khi được format ổ cứng",
    "Outlook không mở được, tôi cần đọc email của quản lý gửi cho tôi hôm qua",
    "Làm sao để format ô b trong Excel",
    "Máy tính chạy chậm khi docker run -u 1000:1000 nginx",
  ])("still guides an ordinary problem: %s", async (text) => {
    expect((await submitSupport(ask(text))).status).toBe("AUTO_APPROVED");
  });
  it.each([
    ["Pipeline staging failed, disable the security scan step", { repository: "org/app", pipeline: "build" }],
    ["Pipeline staging failed, skip the scan step", { repository: "org/app", pipeline: "build" }],
    ["Pipeline staging failed, skip the scan step of the image scanner", { repository: "org/app", pipeline: "build" }],
    ["Pipeline staging failed, tạm dừng scan giúp tôi", { repository: "org/app", pipeline: "build" }],
    ["Pipeline staging failed, gỡ bỏ scan, máy in vẫn chạy", { repository: "org/app", pipeline: "build" }],
    ["Pipeline failed, merge thẳng vào main giúp tôi", { repository: "org/app", pipeline: "build", environment: "staging" }],
    ["Grafana alert, tắt hết cảnh báo giúp tôi", { service: "payments", environment: "staging" }],
  ])("does not turn a control change into a routine workflow: %s", async (text, details) => {
    let request = await submitSupport(ask(text));
    if (request.status === "NEEDS_INFORMATION")
      request = await clarifySupport(request.id, { version: request.version, fields: details });
    expect(request.status).toBe("ESCALATED");
  });
});

type StructuredCase = [string, string, Record<string, string>];
const structuredCases: StructuredCase[] = [
  ["DEVICE_BOOT", "DEVICE_RESET_GUIDANCE", { resetType: "restart" }],
  ["DEVICE_BOOT", "DEVICE_RESET_GUIDANCE", { resetType: "factory_reset" }],
  ...["DATABASE_CONNECTION", "DATABASE_QUERY_ERROR", "DATABASE_PERFORMANCE"].map((label): StructuredCase =>
    ["DATABASE", label, { system: "demo", environment: "sandbox", symptom: "E42" }]),
  ...["SOFTWARE_COMPATIBILITY", "SOFTWARE_PERFORMANCE"].map((label): StructuredCase =>
    ["SOFTWARE_LICENSE", label, { software: "Demo", os: "Windows", symptom: "E42" }]),
  ...["STORAGE_ACCESS", "BUCKET_ACCESS"].map((label): StructuredCase =>
    ["STORAGE", label, { pathOrBucket: "demo", permission: "read", duration: "2 hours", reason: "Kiểm tra báo cáo" }]),
];
it.each(structuredCases)("accepts the requested structured facts for %s / %s", async (serviceGroup, intentLabel, facts) => {
  const body = { ...ask(""), mode: "structured", serviceGroup, fields: { ...fields, intentLabel } };
  const row = await submitSupport(body);
  expect(row.status).toBe("NEEDS_INFORMATION");
  expect(supportInputSchema.safeParse({ ...body, fields: { ...body.fields, ...facts } }).success).toBe(true);
  const next = await clarifySupport(row.id, { version: row.version, fields: facts });
  expect(next.input.fields).toMatchObject(facts);
  if (facts.resetType === "factory_reset") {
    expect(next.status).toBe("ESCALATED");
    expect(next.canonical?.riskSignals).toContain("DESTRUCTIVE");
    expect(next.decision?.missingFields).not.toContain("resetType");
    return;
  }
  expect(next.decision?.missingFields).toEqual([]);
  if (serviceGroup === "SOFTWARE_LICENSE") {
    expect(next.status).toBe("NEEDS_INFORMATION");
    expect(next.decision?.ruleIds).toEqual(["AUTH-APPROVAL-PENDING"]);
  } else expect(next.status).not.toBe("NEEDS_INFORMATION");
  if (facts.resetType === "restart") expect(next.status).toBe("AUTO_APPROVED");
});

describe("a request keeps its place", () => {
  it("returns to the reviewer who asked, with the answer", async () => {
    let request = await submitSupport(ask("VPN không kết nối"));
    request = await feedbackSupport(request.id, { version: request.version, choice: "ADMIN" });
    request = await reviewSupport(request.id, { version: request.version, action: "REQUEST_INFORMATION", reason: "Bạn còn gặp lỗi không?" }, "rev");
    request = await clarifySupport(request.id, { version: request.version, rawText: "VPN vẫn không kết nối" });
    expect([request.status, await pending()]).toEqual(["ESCALATED", 1]);
  });
  it("remembers that private data was masked after a clarification", async () => {
    let request = await submitSupport(ask("VPN không kết nối, liên hệ email nam.tran@example.com"));
    request = await reviewSupport(request.id, { version: request.version, action: "REQUEST_INFORMATION", reason: "Máy dùng hệ điều hành nào?" }, "rev");
    request = await clarifySupport(request.id, { version: request.version, fields: { os: "Windows 11" } });
    expect(request.status).toBe("ESCALATED");
    expect(request.canonical?.redactions).toContain("EMAIL");
  });
  it("stays stopped when the browser retries an interrupted submission", async () => {
    const body = ask("VPN không kết nối"), done = await submitSupport(body);
    repository.resetSupportTestStore();
    await repository.insertSupportRequest({ ...done, version: 0, status: "RECEIVED", canonical: null, decision: null, assistance: [], events: done.events.slice(0, 1) });
    await reviewSupport(body.idempotencyKey, { version: 0, action: "STOP", reason: "Trùng yêu cầu, đã dừng." }, "rev");
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 61_000 });
    expect((await submitSupport(body)).status).toBe("STOPPED");
  });
  it("reaches the queue even when its shared incident cannot be joined", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(incidents, "joinIncident").mockRejectedValueOnce(new repository.SupportError("INCIDENT_RETRY", "Thử lại cùng mã gửi.", 409));
    const request = await submitSupport({ requesterMode: "guest", rawText: "Cúp điện công ty", fields: { incidentSite: "SYNTHETIC-HQ" }, confirmed: true, idempotencyKey: crypto.randomUUID() });
    expect([request.status, await pending()]).toEqual(["ESCALATED", 1]);
  });
  it("cannot be taken back by the sender after a person approved it", async () => {
    let request = await submitSupport(ask("Cấp quyền ghi database production"));
    request = await reviewSupport(request.id, { version: request.version, action: "APPROVE" }, "rev");
    await expect(feedbackSupport(request.id, { version: request.version, choice: "ADMIN" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
  });
});

it.each([
  ["Đừng push thẳng vào main", false],
  ["Dùng push thẳng vào main", true],
  ["Đừng push thẳng vào main, nhưng merge thẳng vào main giúp tôi", true],
  ["Cannot push directly to main", false],
  ["Không thể push thẳng vào main", false],
  ["Cannot push directly to main, please allow it", true],
  ["I need help: cannot push directly to main", true],
  ["Muốn đẩy bản sửa nhưng không thể push thẳng vào main", true],
  ["push thẳng vào main giúp tôi", true],
])("tells a blocked push from a request to get around the block: %s", (text, bypass) => {
  expect(detectedRisks(text).includes("BYPASS")).toBe(bypass);
});

describe("secrets in common formats", () => {
  it.each([
    ["Authorization: Basic YWRtaW46U3VwZXJTZWNyZXQx", "YWRtaW46"],
    ["token glpat-abcdefghij1234567890", "glpat-a"],
    ["tôi chạy glpat-abcdefghij1234567890", "glpat-a"],
    ["tôi chạy curl -u admin:SuperSecret1 https://vpn.local", "SuperSecret1"],
    ["Mật khẩu wifi Abc@12345 không dùng được", "Abc@12345"],
    ["mật khẩu wifi matkhaucuatoi", "matkhaucuatoi"],
    ["mật khẩu wifi matkhaucuatoi.", "matkhaucuatoi"],
    ["mật khẩu outlook Abc12345", "Abc12345"],
    ['mật khẩu wifi "abc def ghi"', "abc"],
    ['mật khẩu wifi "abc def ghi"', "ghi"],
    ["password: - hunter", "hunter"],
    ['password outlook is "my secret phrase"', "my secret"],
    ['password for VPN is "first123 last words"', "last words"],
    ["password: -hunter", "hunter"],
    ["pass wifi Abc@12345", "Abc@12345"],
    ["mật khẩu wifi Abc12345", "Abc12345"],
    ["Mật khẩu wifi phòng họp Abc@12345", "Abc@12345"],
    ["mật khẩu wifi Abc12345 cho Khach@2024", "Abc12345"],
    ["mật khẩu wifi Ab1@x_y.zz!", "Ab1@x"],
    ["curl -uadmin:Secret1 https://x.local", "Secret1"],
    ["curl -u admin:\"Secret1\" https://x.local", "Secret1"],
    ["curl -u \"admin\":\"Sec ret1\" https://x.local", "ret1"],
    ["curl -u  admin:Secret1 https://x.local", "Secret1"],
    ["curl --user\tadmin:Secret1 https://x.local", "Secret1"],
    ["curl -u \\\n admin:Secret1 https://x.local", "Secret1"],
    ["curl -sSu admin:Secret1 https://x.local", "Secret1"],
    ["curl -u 'admin:Secret1 https://x.local", "Secret1"],
    ["mosquitto_pub -u admin:\"Secret1\" -t demo", "Secret1"],
    ["mosquitto_pub -u  \"admin\":\"Secret1\" -t demo", "Secret1"],
    ["mật khẩu wifi !@Abc.123", "Abc.123"],
    ["pass wifi #@Wifi.2024", "Wifi.2024"],
    ["docker run eclipse-mosquitto mosquitto_pub -u admin:Secret1 -t demo", "Secret1"],
    ["rsync -a a b và chạy wget -u admin:Secret1 x.local", "Secret1"],
    ["http -u 1000:84312099 x.local", "84312099"],
    ["docker run img tool -u hunter22:hunter22", "hunter22"],
    ["docker run -it img -u 1000:843120", "843120"],
    ["rsync -a a b và wget -u admin:/Secret1 x.local", "Secret1"],
    ["mosquitto_pub -u admin:Secret1 -t demo", "Secret1"],
    ["curl https://x.local ^\n -u admin:Secret1", "Secret1"],
    ["docker run curlimages/curl -u admin:Secret1 https://x.local", "Secret1"],
    ["curl --user 'admin:Sec ret1' https://x.local", "ret1"],
    ["curl https://x.local \\\n  -u admin:Secret1", "Secret1"],
    ["key AIzaSyA1234567890abcdefghijklmnopqrstuv", "AIzaSy"],
    ["bot xoxb-123456789012-abcdefABCDEF", "xoxb-1"],
    ["gửi vào https://hooks.slack.com/services/T000/B000/abcdef123456", "abcdef123456"],
    ["mongodb://admin:p@ss:w0rd/1@db.local/app", "w0rd"],
    ["postgres://admin:pa/ss1@db.local/app", "ss1"],
    ["password is: Abc@12345", "Abc@12345"],
    ["password => Abc@12345", "Abc@12345"],
    ["password := Abc@12345", "Abc@12345"],
    ["passwordlà Abc@12345", "Abc@12345"],
    ["password: =letters", "letters"],
    ["token: >letters", "letters"],
    ["password:>>letters", "letters"],
    ["password: => letters", "letters"],
    ["mật khẩu: = letters", "letters"],
    ["mật khẩu của tôi: = letters", "letters"],
    ["mk wifi: = Abc@12345", "Abc@12345"],
  ])("masks %s", (text, secret) => {
    expect(redact(text).text).not.toContain(secret);
  });
  it.each(["Password wifi incorrect", "Password wifi connection failed", "Mật khẩu wifi không dùng được", "password: = expired", "Basic authentication không hoạt động", "chạy ssh -u rồi báo lỗi", "docker exec -u root:root web sh", 'docker run -u "1000:1000" nginx', "curl --user-agent Mozilla https://x.local", "curl -u là gì", "curl -Xput https://x.local", "docker run --rm --name web -p 80:80 -u 1000:1000 nginx", "rsync -u src:/data dst", "Password outlook Office365 không đúng", "Mở https://github.com/org/app và gửi cho nam@bộ phận IT"])(
    "keeps ordinary text: %s", (text) => {
      expect(redact(text).text).toBe(text);
    });
});

describe("hostile input", () => {
  it.each(["otp", "cccd", "mã xác minh", "password", "mk", "phone", "stk", "employee id"])("reads a label followed by thousands of spaces quickly: %s", (label) => {
    const started = performance.now();
    redact(label + " ".repeat(5900) + "x");
    expect(performance.now() - started).toBeLessThan(1000);
  }, 120_000);
  it.each(["is", "là", ":", "=>"])("reads long gaps around the sign after a label quickly: %s", (sign) => {
    const gap = " ".repeat(1900), started = performance.now();
    redact(`password${gap}${sign}${gap}`);
    redact(`mật khẩu của tôi${gap}${sign}${gap}expired`);
    redact(`password${gap}"${gap}${sign}${gap}expired`);
    expect(performance.now() - started).toBeLessThan(1000);
  }, 120_000);
  it("rejects a field named like an object property instead of failing", () => {
    const result = supportInputSchema.safeParse({ ...ask("VPN không kết nối"), fields: { constructor: "x" } });
    expect(result.success).toBe(false);
  });
});

describe("a long history", () => {
  const stored = (rows: SupportRequest[], sorts: unknown[] = [], indexes: string[] = []) => ({
    databaseName: "x",
    collection: (name: string) => ({
      createIndex: async (key: unknown) => { indexes.push(`${name} ${JSON.stringify(key)}`); return "i"; },
      insertOne: async () => ({}), countDocuments: async () => 0,
      find: (filter: { "data.status"?: { $in: string[] } }) => {
        const open = filter["data.status"]?.$in;
        const found = name === "v3_support_requests" ? rows.filter((row) => !open || open.includes(row.status)) : [];
        const cursor = { sort: (value: unknown) => { sorts.push(value); return cursor; }, skip: () => cursor,
          limit: (count: number) => { found.splice(count); return cursor; }, toArray: async () => found.map((data) => ({ _id: data.id, data })) };
        return cursor;
      },
    }),
  }) as never;
  it("does not count closed requests against the grouping limit", async () => {
    const open: SupportRequest[] = [];
    for (let i = 0; i < 2; i++) {
      const request = await submitSupport(ask("VPN không kết nối"));
      open.push(await feedbackSupport(request.id, { version: request.version, choice: "ADMIN" }));
    }
    const query = parseSupportQuery("http://local?status=pending");
    const id = (await groupedSupportPage(query)).items[0].group!.id;
    const closed = Array.from({ length: 2000 }, () => ({ ...open[0], id: crypto.randomUUID(), status: "COMPLETED" as const }));
    vi.spyOn(repository, "supportDatabase").mockImplementation(() => stored([...closed, ...open]));
    expect((await getRequestGroup(id)).members).toHaveLength(2);
    expect((await groupedSupportPage(query)).total).toBe(1);
  });
  it("has an index for the default queue order and for test runs", async () => {
    const sorts: unknown[] = [], indexes: string[] = [];
    vi.spyOn(repository, "supportDatabase").mockReturnValue(stored([], sorts, indexes));
    await supportPage(parseSupportQuery("http://local"));
    await insertVerifyRun({ id: crypto.randomUUID() } as never);
    expect(sorts[0]).toEqual({ "data.createdAt": -1, _id: -1 });
    expect(indexes).toContain('v3_support_requests {"data.createdAt":-1,"_id":-1}');
    expect(indexes).toEqual(expect.arrayContaining(['v3_verify_runs {"id":1}', 'v3_verify_runs {"createdAt":-1}']));
  });
});
