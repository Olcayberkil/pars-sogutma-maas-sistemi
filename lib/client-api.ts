export class ClientApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

function statusMessage(status: number): string {
  if (status === 401) return "Oturumunuz sona ermiş olabilir. Sayfayı yenileyip tekrar giriş yapın.";
  if (status === 403) return "Bu işlem için yetkiniz yok. Site sahibi hesabıyla giriş yaptığınızdan emin olun.";
  if (status === 408 || status === 504) return "Sunucu zamanında yanıt vermedi. Biraz sonra tekrar deneyin.";
  if (status === 429) return "Çok sayıda istek gönderildi. Biraz bekleyip tekrar deneyin.";
  if (status >= 500) return "Sunucuda bir hata oluştu. Biraz sonra tekrar deneyin.";
  return "İşlem tamamlanamadı. Lütfen bilgileri kontrol edip tekrar deneyin.";
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  let response: Response;
  try { response = await fetch(path, { ...init, cache: "no-store", headers }); }
  catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new Error("Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.");
  }
  let body: unknown;
  try { body = await response.json(); }
  catch {
    if (!response.ok) throw new ClientApiError(response.status, statusMessage(response.status));
    throw new Error("Sunucunun yanıtı okunamadı. Sayfayı yenileyip tekrar deneyin.");
  }
  if (!response.ok) throw new ClientApiError(response.status, body && typeof body === "object" && "error" in body && typeof body.error === "string" && body.error.trim() ? body.error : statusMessage(response.status));
  return body as T;
}
