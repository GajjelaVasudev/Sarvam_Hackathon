export type ChatRole = 'system' | 'user' | 'assistant';

export interface SarvamChatMessage {
  role: ChatRole;
  content: string;
}

export type SarvamResponseFormat =
  | { type: 'json_object' }
  | {
      type: 'json_schema';
      json_schema: {
        name: string;
        strict?: boolean;
        schema: Record<string, unknown>;
      };
    };

export type SarvamReasoningEffort = 'none' | 'low' | 'medium' | 'high';

export interface SarvamChatCompletionRequest {
  model?: string;
  messages: SarvamChatMessage[];
  temperature?: number;
  max_tokens?: number;
  reasoning_effort?: SarvamReasoningEffort;
  response_format?: SarvamResponseFormat;
  stream?: false;
}

export interface SarvamUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  prompt_tokens_details?: {
    cached_tokens?: number;
  };
  completion_tokens_details?: {
    reasoning_tokens?: number;
  };
}

export interface SarvamNormalizedCompletion {
  id: string;
  model: string;
  content: string;
  reasoningContent: string | null;
  finishReason: string | null;
  usage: SarvamUsage | null;
  latencyMs: number;
}

export interface SarvamClientOptions {
  apiKey: string;
  baseUrl?: string;
  defaultModel?: string;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  fetchImpl?: typeof fetch;
}

export interface SarvamConnectivityResult {
  ok: boolean;
  model: string;
  endpoint: string;
  latencyMs: number;
  usage?: SarvamUsage | null;
  error?: {
    code: string;
    message: string;
  };
}
