import dotenv from 'dotenv';
dotenv.config();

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
  };
}

export const config: Config = {
  mcp: {
    serverUrl: process.env.MCP_SERVER_URL || (process.env.NODE_ENV === 'production' ? 'http://ai-work-assistance-mcp.default:8080/sse' : 'https://mcp-server.mucang.cn/sse'), // 
  },
  ai: {
    // API密钥优先级: OpenAI > Groq > Anthropic
    openaiApiKey: process.env.OPENAI_API_KEY || '',
    openaiApiUrl: process.env.OPENAI_API_URL || 'https://api.openai.com/v1',
    groqApiKey: process.env.GROQ_API_KEY || '',
    groqApiUrl: process.env.GROQ_API_URL || 'https://api.groq.com/openai/v1',
    anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
    anthropicApiUrl: process.env.ANTHROPIC_API_URL || 'https://api.anthropic.com/v1',
    defaultModel: process.env.DEFAULT_MODEL || 'deepseek-chat', // 'claude-3-5-sonnet-20240620'
    deepseekApiKey: process.env.DEEPSEEK_API_KEY || 'sk-ee832f0dde384bfc9b62701d0d11c8e2',
    deepseekApiUrl: process.env.DEEPSEEK_API_URL || 'https://api.deepseek.com',
  },
};