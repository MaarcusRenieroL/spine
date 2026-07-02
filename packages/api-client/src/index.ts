import type { ApiResponse } from "@spine/types";

export class SpineApiClient {
  constructor(
    private readonly baseUrl: string,
    private readonly getToken?: () => string | null,
  ) {}

  async request<T>(path: string, init: RequestInit = {}): Promise<ApiResponse<T>> {
    const headers = new Headers(init.headers);
    headers.set("content-type", "application/json");
    const token = this.getToken?.();
    if (token) headers.set("authorization", `Bearer ${token}`);

    const res = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    const data = (await res.json()) as T;
    return res.ok ? { ok: true, data } : { ok: false, error: `HTTP ${res.status}` };
  }
}
