import type {
  Bootstrap,
  DialogueMessage,
  LlmStatus,
  MorningLetter,
  PlayerChoiceOutcome,
  PlayerDialogueSession,
  PlayerDialogueReplyResult,
  PlayerTask,
  Snapshot,
  WorldEvent,
} from '../shared/types';
import type { CropId } from '../shared/types';

export interface GardenActionResult {
  ok: boolean;
  snapshot: Snapshot;
  message?: string;
}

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
  playerInteract: (residentId: string) =>
    post<{ ok: boolean; session: PlayerDialogueSession; transcript?: DialogueMessage[] }>('/api/player/interact', { residentId }),
  playerChoose: (sessionId: string, choiceId: string) =>
    post<{ ok: boolean; outcome: PlayerChoiceOutcome; transcript?: DialogueMessage[] }>('/api/player/choose', { sessionId, choiceId }),
  playerSay: (sessionId: string, text: string) =>
    post<PlayerDialogueReplyResult>('/api/player/dialogue/say', { sessionId, text }),
  playerSleep: () =>
    post<{ ok: boolean; snapshot: Snapshot; day: number; task: PlayerTask; letter: MorningLetter }>('/api/player/sleep', { confirm: true }),
  gardenPlant: (plotId: string, cropId: CropId) =>
    post<GardenActionResult>('/api/player/garden/plant', { plotId, cropId }),
  gardenWater: (plotId?: string) =>
    post<GardenActionResult>('/api/player/garden/water', plotId ? { plotId } : {}),
  gardenHarvest: (plotId: string) => post<GardenActionResult>('/api/player/garden/harvest', { plotId }),
  gardenBuy: (cropId: CropId) => post<GardenActionResult>('/api/player/garden/buy', { cropId }),
  gardenSell: (cropId: CropId, all = false) =>
    post<GardenActionResult>('/api/player/garden/sell', { cropId, all }),
  gardenSellAll: () => post<GardenActionResult>('/api/player/garden/sell-all', {}),
  gardenUnlock: (plotId: string) => post<GardenActionResult>('/api/player/garden/unlock', { plotId }),
  gardenFulfill: () => post<GardenActionResult>('/api/player/garden/fulfill', {}),
  resetWorld: () => post<{ ok: boolean; snapshot: Snapshot }>('/api/reset', { confirm: true }),
  configureLlm: (payload: { baseUrl: string; model: string; apiKey?: string }) =>
    post<{ ok: boolean; status: LlmStatus }>('/api/llm', payload),
  probeLlm: () => post<{ ok: boolean; status: LlmStatus }>('/api/llm/probe', {}),
};
