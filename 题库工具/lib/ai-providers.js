'use strict';

// 与主项目 main.js 的 AI_PROVIDERS 保持同一套供应商与接口地址。
const KILO_BASE = 'https://api.kilo.ai/api/gateway/';
const KILO_MODELS = [
  { id: 'kilo-auto/free', name: 'Auto Free · 自动路由', ctx: 256000, think: true },
  { id: 'nvidia/nemotron-3.5-lightning:free', name: 'Nemotron 3.5 Lightning · NVIDIA', ctx: 1000000, think: true },
  { id: 'baidu/ernie-5.5-flash-preview:free', name: 'ERNIE 5.5 Flash · 百度', ctx: 1024000, think: true },
  { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', name: 'Nemotron 3 Ultra 550B · NVIDIA', ctx: 1000000, think: true },
  { id: 'nvidia/nemotron-3.5-super-vl:free', name: 'Nemotron 3.5 Super VL · NVIDIA', ctx: 1000000, think: true, vision: true },
  { id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', name: 'Nemotron 3 Nano Omni · NVIDIA', ctx: 256000, think: true, vision: true },
  { id: 'particle-ai/particle-1:free', name: 'Particle 1', ctx: 1048576, think: true },
  { id: 'recursive/flint-v1.1:free', name: 'Flint v1.1', ctx: 262144, think: true },
  { id: 'openrouter/free', name: 'OpenRouter Free', ctx: 200000, think: true },
  { id: 'liquid/lfm-3-1.7b:free', name: 'LFM 3 1.7B · Liquid', ctx: 262144, think: true },
  { id: 'stealth/glyph-cluster', name: 'Glyph Cluster', ctx: 256000, think: true }
];

const AI_PROVIDERS = [
  {
    id: 'kilo',
    name: 'Kilo 免费池',
    baseUrl: KILO_BASE,
    model: 'kilo-auto/free',
    noKey: true,
    hint: '无需密钥，直连 Kilo 免费池；高峰期可能排队',
    presets: KILO_MODELS.map((m) => m.id),
    models: KILO_MODELS
  },
  {
    id: 'pollinations',
    name: 'Pollinations 免费池',
    baseUrl: 'https://text.pollinations.ai/v1',
    model: 'openai-fast',
    noKey: true,
    hint: '无需密钥，匿名额度约每 45 秒 1 次',
    presets: ['openai-fast'],
    models: [{ id: 'openai-fast', name: 'GPT-OSS 20B · 带思考', ctx: 131072, think: true }]
  },
  {
    id: 'ovh',
    name: 'OVH 免费端点',
    baseUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1',
    model: 'Meta-Llama-3_3-70B-Instruct',
    noKey: true,
    hint: '无需密钥，匿名约每分钟 2 次',
    presets: [
      'Meta-Llama-3_3-70B-Instruct', 'gpt-oss-120b', 'DeepSeek-V4.1-Flash-1017',
      'Qwen3.5-397B-A17B', 'Mistral-Small-3.2-24B-Instruct-2506',
      'qwen3-vl-30b-a3b', 'Qwen2.5-VL-72B-Instruct'
    ],
    models: [
      { id: 'Meta-Llama-3_3-70B-Instruct', name: 'Llama 3.3 70B · OVH', ctx: 131072 },
      { id: 'gpt-oss-120b', name: 'GPT-OSS 120B · OVH', ctx: 131072, think: true },
      { id: 'DeepSeek-V4.1-Flash-1017', name: 'DeepSeek V4.1 Flash · OVH', ctx: 131072, think: true },
      { id: 'Qwen3.5-397B-A17B', name: 'Qwen 3.5 397B · OVH', ctx: 262144, think: true },
      { id: 'Mistral-Small-3.2-24B-Instruct-2506', name: 'Mistral Small 3.2 · OVH', ctx: 131072 },
      { id: 'qwen3-vl-30b-a3b', name: 'Qwen3 VL 30B · OVH', ctx: 262144, vision: true },
      { id: 'Qwen2.5-VL-72B-Instruct', name: 'Qwen2.5 VL 72B · OVH', ctx: 131072, vision: true }
    ]
  },
  {
    id: 'llm7',
    name: 'LLM7 免费池',
    baseUrl: 'https://api.llm7.io/v1',
    model: 'gpt-oss:20b',
    noKey: true,
    hint: '无需密钥，匿名可用 gpt-oss:20b',
    presets: ['gpt-oss:20b'],
    models: [{ id: 'gpt-oss:20b', name: 'GPT-OSS 20B · LLM7', ctx: 131072 }]
  },
  {
    id: 'zhipu',
    name: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4/',
    model: 'glm-4.7-flash',
    keyUrl: 'https://bigmodel.cn/usercenter/apikeys',
    hint: 'GLM-4.7-Flash 输入输出全免，调用 API 不强制实名',
    presets: ['glm-4.7-flash', 'glm-4-flash-250414', 'glm-z1-flash']
  },
  {
    id: 'sensenova',
    name: '商汤日日新',
    baseUrl: 'https://token.sensenova.cn/v1/',
    model: 'sensenova-6.8-flash-lite',
    keyUrl: 'https://platform.sensenova.cn/console/api-key',
    hint: '登录后可用免费模型，Token Plan 公测期免费',
    presets: ['sensenova-6.8-flash-lite', 'deepseek-v4-flash', 'kimi-k3', 'glm-5.2']
  },
  {
    id: 'custom',
    name: '自定义',
    baseUrl: '',
    model: '',
    hint: '任意兼容 OpenAI Chat Completions 的地址与模型；本机网关可免密钥',
    presets: []
  }
];

function providerOf(providerId) {
  return AI_PROVIDERS.find((p) => p.id === providerId) || AI_PROVIDERS[0];
}

module.exports = { AI_PROVIDERS, KILO_MODELS, providerOf };
