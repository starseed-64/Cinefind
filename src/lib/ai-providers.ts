import type { AiPresetId, AiProviderId } from "./types";

export interface AiProviderPreset {
  id: AiPresetId;
  label: string;
  shortLabel: string;
  provider: AiProviderId;
  defaultBaseUrl: string | null;
  allowCustomBaseUrl: boolean;
  keyPlaceholder: string;
  keyOptional?: boolean;
  docsHint: string;
  models: Array<{ id: string; label: string }>;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: "google",
    label: "Google Gemini",
    shortLabel: "Gemini",
    provider: "google",
    defaultBaseUrl: null,
    allowCustomBaseUrl: true,
    keyPlaceholder: "AIza...",
    docsHint: "Google AI Studio API key",
    models: [
      { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (Recommended)" },
      { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash (Balanced)" },
      { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (Most Capable)" },
    ],
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    shortLabel: "Claude",
    provider: "anthropic",
    defaultBaseUrl: null,
    allowCustomBaseUrl: true,
    keyPlaceholder: "sk-ant-...",
    docsHint: "Anthropic Console API key",
    models: [
      { id: "claude-sonnet-4-5", label: "Claude Sonnet 4.5 (Recommended)" },
      { id: "claude-opus-4-5", label: "Claude Opus 4.5 (Flagship)" },
      { id: "claude-haiku-4-5", label: "Claude Haiku 4.5 (Fast)" },
    ],
  },
  {
    id: "openai",
    label: "OpenAI",
    shortLabel: "OpenAI",
    provider: "openai",
    defaultBaseUrl: null,
    allowCustomBaseUrl: true,
    keyPlaceholder: "sk-...",
    docsHint: "OpenAI Platform API key",
    models: [
      { id: "gpt-4.1-mini", label: "GPT-4.1 mini (Recommended)" },
      { id: "gpt-4.1", label: "GPT-4.1" },
      { id: "gpt-4o", label: "GPT-4o" },
      { id: "gpt-4o-mini", label: "GPT-4o mini" },
      { id: "o3-mini", label: "o3-mini" },
    ],
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    shortLabel: "OpenRouter",
    provider: "openai-compatible",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    allowCustomBaseUrl: true,
    keyPlaceholder: "sk-or-...",
    docsHint: "Access 300+ models via one OpenRouter key",
    models: [
      { id: "google/gemini-2.5-flash", label: "Gemini 2.5 Flash (via OpenRouter)" },
      { id: "anthropic/claude-sonnet-4.5", label: "Claude Sonnet 4.5 (via OpenRouter)" },
      { id: "openai/gpt-4.1-mini", label: "GPT-4.1 mini (via OpenRouter)" },
      { id: "deepseek/deepseek-chat-v3-0324", label: "DeepSeek V3" },
      { id: "meta-llama/llama-3.3-70b-instruct", label: "Llama 3.3 70B Instruct" },
    ],
  },
  {
    id: "groq",
    label: "Groq",
    shortLabel: "Groq",
    provider: "openai-compatible",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    allowCustomBaseUrl: true,
    keyPlaceholder: "gsk_...",
    docsHint: "Ultra-fast GroqCloud LPU inference",
    models: [
      { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B Versatile" },
      { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B" },
      { id: "qwen/qwen3-32b", label: "Qwen 3 32B" },
    ],
  },
  {
    id: "xai",
    label: "xAI (Grok)",
    shortLabel: "Grok",
    provider: "openai-compatible",
    defaultBaseUrl: "https://api.x.ai/v1",
    allowCustomBaseUrl: true,
    keyPlaceholder: "xai-...",
    docsHint: "xAI Grok API key",
    models: [
      { id: "grok-3", label: "Grok 3" },
      { id: "grok-3-mini", label: "Grok 3 mini" },
    ],
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    shortLabel: "DeepSeek",
    provider: "openai-compatible",
    defaultBaseUrl: "https://api.deepseek.com/v1",
    allowCustomBaseUrl: true,
    keyPlaceholder: "sk-...",
    docsHint: "DeepSeek Platform API key",
    models: [
      { id: "deepseek-chat", label: "DeepSeek Chat (V3)" },
      { id: "deepseek-reasoner", label: "DeepSeek Reasoner (R1)" },
    ],
  },
  {
    id: "mistral",
    label: "Mistral AI",
    shortLabel: "Mistral",
    provider: "openai-compatible",
    defaultBaseUrl: "https://api.mistral.ai/v1",
    allowCustomBaseUrl: true,
    keyPlaceholder: "api key...",
    docsHint: "Mistral La Plateforme API key",
    models: [
      { id: "mistral-large-latest", label: "Mistral Large" },
      { id: "mistral-medium-latest", label: "Mistral Medium" },
      { id: "mistral-small-latest", label: "Mistral Small" },
    ],
  },
  {
    id: "perplexity",
    label: "Perplexity",
    shortLabel: "Perplexity",
    provider: "openai-compatible",
    defaultBaseUrl: "https://api.perplexity.ai",
    allowCustomBaseUrl: true,
    keyPlaceholder: "pplx-...",
    docsHint: "Perplexity Sonar API key",
    models: [
      { id: "sonar-pro", label: "Sonar Pro" },
      { id: "sonar", label: "Sonar" },
    ],
  },
  {
    id: "together",
    label: "Together AI",
    shortLabel: "Together",
    provider: "openai-compatible",
    defaultBaseUrl: "https://api.together.xyz/v1",
    allowCustomBaseUrl: true,
    keyPlaceholder: "tgp_v1_...",
    docsHint: "Together Inference API key",
    models: [
      { id: "meta-llama/Llama-3.3-70B-Instruct-Turbo", label: "Llama 3.3 70B Turbo" },
      { id: "Qwen/Qwen2.5-72B-Instruct-Turbo", label: "Qwen 2.5 72B Turbo" },
    ],
  },
  {
    id: "fireworks",
    label: "Fireworks AI",
    shortLabel: "Fireworks",
    provider: "openai-compatible",
    defaultBaseUrl: "https://api.fireworks.ai/inference/v1",
    allowCustomBaseUrl: true,
    keyPlaceholder: "fw_...",
    docsHint: "Fireworks Inference API key",
    models: [
      {
        id: "accounts/fireworks/models/llama-v3p3-70b-instruct",
        label: "Llama 3.3 70B Instruct",
      },
      {
        id: "accounts/fireworks/models/deepseek-v3",
        label: "DeepSeek V3",
      },
    ],
  },
  {
    id: "ollama",
    label: "Ollama / Local",
    shortLabel: "Ollama",
    provider: "openai-compatible",
    defaultBaseUrl: "https://your-ollama-tunnel.example.com/v1",
    allowCustomBaseUrl: true,
    keyPlaceholder: "ollama (or bearer token if proxied)",
    keyOptional: true,
    docsHint: "Reachable HTTPS endpoint (Cloudflare Tunnel / ngrok / Tailscale Funnel)",
    models: [
      { id: "qwen2.5:14b", label: "Qwen 2.5 14B" },
      { id: "llama3.1:8b", label: "Llama 3.1 8B" },
      { id: "gemma3:12b", label: "Gemma 3 12B" },
    ],
  },
  {
    id: "custom",
    label: "Any Custom API",
    shortLabel: "Custom",
    provider: "openai-compatible",
    defaultBaseUrl: "",
    allowCustomBaseUrl: true,
    keyPlaceholder: "Paste API key or bearer token…",
    docsHint: "LiteLLM, Azure OpenAI proxy, vLLM, Cerebras, SambaNova, or any OpenAI/Anthropic/Gemini endpoint",
    models: [],
  },
];

export const PRESET_BY_ID: Record<string, AiProviderPreset> = Object.fromEntries(
  AI_PROVIDER_PRESETS.map((p) => [p.id, p])
);

export function getPresetMeta(
  presetId?: string | null,
  fallbackProvider?: AiProviderId | null
): AiProviderPreset {
  if (presetId && PRESET_BY_ID[presetId]) {
    return PRESET_BY_ID[presetId];
  }
  if (fallbackProvider === "google") return PRESET_BY_ID.google;
  if (fallbackProvider === "anthropic") return PRESET_BY_ID.anthropic;
  if (fallbackProvider === "openai") return PRESET_BY_ID.openai;
  return PRESET_BY_ID.custom;
}
