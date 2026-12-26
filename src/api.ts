import type { Bootstrap, LlmStatus, Snapshot, WorldEvent } from '../shared/types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // A non-JSON error page is handled by the status check below.
  }
  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : `请求失败 (${response.status})`;
    throw new Error(message);
  }
  return payload as T;
}

function post<T>(url: string, body: unknown): Promise<T> {
  return request<T>(url, { method: 'POST', body: JSON.stringify(body) });
}

export const api = {
  bootstrap: () => request<Bootstrap>('/api/bootstrap'),
  setSpeed: (speed: number) => post<{ ok: boolean; speed: number }>('/api/speed', { speed }),
  injectEvent: (type: 'rain' | 'festival' | 'rumor', targetId?: string) =>
    post<{ ok: boolean; event: WorldEvent }>('/api/inject', { type, targetId }),
  resetWorld: () => post<{ ok: boolean; snapshot: Snapshot }>('/api/reset', { confirm: true }),
  configureLlm: (payload: { baseUrl: string; model: string; apiKey?: string }) =>
    post<{ ok: boolean; status: LlmStatus }>('/api/llm', payload),
  probeLlm: () => post<{ ok: boolean; status: LlmStatus }>('/api/llm/probe', {}),
};
