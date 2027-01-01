export class BrowserApiError extends Error {
  constructor(message: string, public code?: string) { super(message); }
}

/** Sent by a page that shows a signed-in ID, so the server can tell "session ended" from "never signed in". */
export const accountHeader = "x-support-account";
// Ad hoc Verify submissions use the same scope as the review queue.
export const judgeHeader = "x-support-judge";

export async function browserApi<T>(path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
  // Bound both headers and response-body reads. A timeout is an unknown outcome,
  // not proof that the server failed to save; callers retain their draft/key.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  try {
    return await readResponse<T>(path, body, controller.signal, headers);
  } finally {
    clearTimeout(timer);
  }
}

async function readResponse<T>(path: string, body: unknown, signal: AbortSignal, headers?: Record<string, string>): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      signal,
      method: body === undefined ? "GET" : "POST",
      cache: "no-store",
      headers:
        body === undefined ? headers : { "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    if (signal.aborted) throw new Error("Hết thời gian chờ xác nhận. Nội dung vẫn được giữ; hãy kiểm tra trạng thái yêu cầu hoặc thử lại.");
    throw new Error(
      "Mất kết nối. Kiểm tra mạng và thử lại; nội dung bạn nhập vẫn được giữ lại.",
    );
  }
  let result;
  try {
    result = await response.json();
  } catch {
    if (signal.aborted) throw new Error("Hết thời gian chờ xác nhận. Nội dung vẫn được giữ; hãy kiểm tra trạng thái yêu cầu hoặc thử lại.");
    throw new Error("Máy chủ chưa phản hồi đúng. Vui lòng thử lại.");
  }
  if (!response.ok || result.success !== true)
    throw new BrowserApiError(result.error?.message || "Không thể hoàn tất yêu cầu.", result.error?.code);
  return result.data as T;
}
