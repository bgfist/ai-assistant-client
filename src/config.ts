// 获取环境变量，保留已设置的值
const NODE_ENV = process.env.NODE_ENV || 'development';
console.log(`Environment: ${NODE_ENV}`);

export interface Config {
  mcp: {
    serverUrl: string;
  };
  ai: {
    openaiApiKey: string;
    openaiApiUrl: string;
    groqApiKey: string;
    groqApiUrl: string;
    anthropicApiKey: string;
    anthropicApiUrl: string;
    defaultModel: string;
    deepseekApiKey: string;
    deepseekApiUrl: string;
    qwenApiKey: string;
    qwenApiUrl: string;
  };
}

export const config: Config = {
  mcp: {
    serverUrl: process.env.MCP_SERVER_URL || (NODE_ENV === 'production' ? 'http://ai-work-assistance-mcp.default:8080/sse' : 'https://mcp-server.mucang.cn/sse'), //
  },
  ai: {
    // API密钥优先级: OpenAI > Groq > Anthropic
    openaiApiKey: process.env.OPENAI_API_KEY || '',
    openaiApiUrl: process.env.OPENAI_API_URL || 'https://api.openai.com/v1',
    groqApiKey: process.env.GROQ_API_KEY || '',
    groqApiUrl: process.env.GROQ_API_URL || 'https://api.groq.com/openai/v1',
    anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
    anthropicApiUrl: process.env.ANTHROPIC_API_URL || 'https://api.anthropic.com/v1',
    defaultModel: process.env.DEFAULT_MODEL || 'qwen3-235b-a22b', // 'deepseek-chat', // 'claude-3-5-sonnet-20240620'
    deepseekApiKey: process.env.DEEPSEEK_API_KEY || 'sk-xxx',
    deepseekApiUrl: process.env.DEEPSEEK_API_URL || 'https://api.deepseek.com',
    qwenApiKey: process.env.QWEN_API_KEY || 'sk-fbd5f93f22ae4fb2b7eb10bbdb45d5e9',
    qwenApiUrl: process.env.QWEN_API_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  },
};