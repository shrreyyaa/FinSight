import type {
  AssistantAskResponse,
  AssistantHistoryResponse,
  CreditHealthAnalysis,
  FinancialProfile,
  OptimizationComparison,
  ProfilePayload,
  RecommendationsResponse,
  SimulationResult,
  StrategyType,
} from '../types/finsight';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const payload = await response.json();
      if (typeof payload.detail === 'string') {
        message = payload.detail;
      } else if (Array.isArray(payload.detail) && payload.detail.length > 0) {
        message = payload.detail
          .map((d: { loc?: string[]; msg?: string }) => {
            const loc = Array.isArray(d.loc) ? d.loc.slice(1).join('.') : '';
            return loc ? `${loc}: ${d.msg}` : d.msg;
          })
          .join(' | ');
      }
    } catch {
      // Keep default error message
    }
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return response.json() as Promise<T>;
}

export const api = {
  listProfiles: () => request<FinancialProfile[]>('/api/profiles'),
  getDemoProfile: () => request<FinancialProfile>('/api/profiles/demo'),
  resetDemoProfile: () =>
    request<FinancialProfile>('/api/profiles/demo/reset', { method: 'POST' }),
  getActiveProfile: () => request<FinancialProfile>('/api/profiles/active'),
  getProfile: (id: number) => request<FinancialProfile>(`/api/profiles/${id}`),
  createProfile: (payload: ProfilePayload) =>
    request<FinancialProfile>('/api/profiles', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateProfile: (id: number, payload: ProfilePayload) =>
    request<FinancialProfile>(`/api/profiles/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteProfile: (id: number) =>
    request<void>(`/api/profiles/${id}`, { method: 'DELETE' }),

  getAnalysis: (profileId: number) =>
    request<CreditHealthAnalysis>(`/api/analysis?profile_id=${profileId}`),

  compareStrategies: (params: {
    profile_id: number;
    monthly_budget?: number;
    lump_sum?: number;
  }) =>
    request<OptimizationComparison>('/api/debt-optimizer/compare', {
      method: 'POST',
      body: JSON.stringify({
        profile_id: params.profile_id,
        monthly_budget: params.monthly_budget ?? null,
        lump_sum: params.lump_sum ?? 0,
        include_full_schedule: true,
      }),
    }),

  runSimulation: (params: {
    profile_id: number;
    strategy: StrategyType;
    monthly_budget?: number | null;
    additional_monthly_payment: number;
    lump_sum_payment: number;
  }) =>
    request<SimulationResult>('/api/simulator/run', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  getRecommendations: (profileId: number) =>
    request<RecommendationsResponse>(`/api/recommendations?profile_id=${profileId}`),

  toggleRecommendation: (
    profileId: number,
    recommendationKey: string,
    isCompleted: boolean
  ) =>
    request<RecommendationsResponse>(
      `/api/recommendations/${encodeURIComponent(recommendationKey)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          profile_id: profileId,
          is_completed: isCompleted,
        }),
      }
    ),

  getAssistantHistory: (profileId: number) =>
    request<AssistantHistoryResponse>(`/api/assistant/history?profile_id=${profileId}`),

  askAssistant: (profileId: number, question: string) =>
    request<AssistantAskResponse>('/api/assistant/ask', {
      method: 'POST',
      body: JSON.stringify({ profile_id: profileId, question }),
    }),

  clearAssistantHistory: (profileId: number) =>
    request<void>(`/api/assistant/history?profile_id=${profileId}`, {
      method: 'DELETE',
    }),
};
