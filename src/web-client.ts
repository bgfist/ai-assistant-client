/**
 * 这是一个Web客户端示例，用于在Node.js服务器中集成MCP客户端
 * 实际项目中可以把这部分代码整合到Next.js、Express或其他Web框架中
 */

import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { config } from "./config.js";
import { createAnthropicClient, createDeepseekClient, createQwenClient } from "./utils.js";
import axios from 'axios'
import cors from "cors";
import moment from "moment";
// 导入聊天助手函数
import {
  sendSseMessage,
  handleStreamResponse,
  executeToolsInParallel,
  addToolResultsToMessages,
  sendErrorMessage,
  ResponseMessage,
  addAiResponseToMessages
} from "./chat-helpers.js";
import OpenAI from "openai";

// 将userDataFilePath的声明移到__dirname声明之后
// 获取当前文件的目录路径
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const userFilePath = path.join(__dirname, '../data/user.txt');
const splitToken = '';
let mcpClient: McpClient | null = null;
let deepseekTools: any[] = [];
let aiClient: OpenAI | null = null;
let cachedUserInfo: Record<string, { user: object; token: string; }> = {};
const app = express();
app.use(express.json());
const corsOptions = {
  // origin: ['http://localhost:5500', 'http://localhost:5501', 'https://172-20-104-73-5501.local.mucang.cn'], // 指定允许的域名
  origin: function (origin: string | undefined, callback: (err: Error | null, origin?: string) => void) {
    // 允许来自任何域名的请求，但每次只返回一个origin
    callback(null, origin);
  },
  credentials: true, // 允许携带凭证
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type', 'x-data-type', 'x-requested-with'] // 按需添加自定义头
};

app.use(cors(corsOptions));

// 使用中间件
app.use(express.json());
app.use(express.static(path.join(__dirname, "../public")));

// 初始化MCP客户端
async function initMcpClient() {
  if (mcpClient) return;

  try {
    console.log("正在连接到MCP服务器...");
    mcpClient = new McpClient({
      name: "mcp-client",
      version: "1.0.0",
    });

    const transport = new SSEClientTransport(new URL(config.mcp.serverUrl));

    await mcpClient.connect(transport);
    const { tools } = await mcpClient.listTools();
    // 转换工具格式为Anthropic所需的数组形式
    // anthropicTools = tools.map((tool: any) => {
    //   return {
    //     name: tool.name,
    //     description: tool.description,
    //     input_schema: tool.inputSchema,
    //   };
    // });

    deepseekTools = tools.map((tool) => {
      return {
        type: "function",
        function: {
          name: tool.name,
          description: tool.description,
          parameters: tool.inputSchema
        }
      };
    });
    // 创建Anthropic客户端
    // aiClient = createAnthropicClient(config);
    aiClient = createQwenClient(config);

    console.log("MCP客户端和工具已初始化完成");
  } catch (error) {
    console.error("初始化MCP客户端失败:", error);
    throw error;
  }
}

async function request(url: string, data: any) {
  try {
    const response = await axios.get(url, {
      headers: {
        Cookie: '__CLIENT_USER_TOKEN__=sso_061daa99b0cbf9b5b71bc2ffebccf9b589ed21b0'
      },
      params: data
    });
    console.log('url-------response', url, response.data);
    return response.data;
  } catch (error) {
    console.error('请求失败:', error);
    return {
      data: {
        error: (error as Error).message
      }
    }
  }
}

async function getUserInfo({ code, appName }: { code: string, appName: string }) {
  const res = await axios.get('https://sso.kakamobi.com/api/open/server/get-login-token.htm', {
    params: {
      code: code,
      appName: appName
    }
  });
  console.log('et-login-token', res.data);
  const userInfo = res.data?.data;
  return userInfo;
}

function cacheToken(userData: any) {

}

// 主页
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "../public/index.html"));
});

// 创建路由器
const apiRouter = express.Router();

// 中间件：确保MCP客户端已初始化
// @ts-ignore
apiRouter.use((req, res, next) => {
  if (!mcpClient) {
    initMcpClient().catch(console.error);
  }
  next();
});

// API: 获取可用工具列表
// @ts-ignore
apiRouter.get("/tools", async (req, res) => {
  try {
    res.json({ tools: deepseekTools });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});
const controllerMap = new Map<string, AbortController>();

// 生成唯一的请求ID
function generateRequestId(): string {
  return Date.now().toString() + Math.random().toString(36).substring(2);
}
// API: 聊天请求
// @ts-ignore
apiRouter.post("/chat", async (req, res) => {
  const { code } = req.body;

  if (!cachedUserInfo || !cachedUserInfo[code]) {
    res.status(500).json({
      success: false,
      message: "用户信息获取失败"
    });
    return;
  }

  const userToken = cachedUserInfo[code].token;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  const requestId = generateRequestId();
  const currentController = new AbortController();
  controllerMap.set(requestId, currentController);

  try {
    const { message, history = [] } = req.body as { message: string; history: Array<OpenAI.ChatCompletionMessageParam> };
    console.log(`收到用户消息: ${message}`);

    if (!message) {
      console.warn("请求中消息为空");
      return res.status(400).json({ error: "消息不能为空" });
    }

    // 手动设置 UTC+8 偏移（单位：分钟）
    const shanghaiTime = moment().utcOffset(480).format('YYYY-MM-DD HH:mm:ss');

    const systemMessage = [{
      role: "system" as const,
      content: '当前日期时间：' + shanghaiTime
    }, {
      role: "system" as const,
      content: '会议室的名称一般都是用汽车品牌命名的'
    }, {
      role: "system" as const,
      content: '如果工具调用需要token，就用abc就行'
    }];
    // 构建消息历史
    let messages: Array<OpenAI.ChatCompletionMessageParam> = [...systemMessage, ...history, { role: "user", content: message }];

    // 发送思考状态
    sendSseMessage(res, "thinking", {});

    // 初始化状态
    const maxRounds = 5;
    let responseMsg: ResponseMessage = { content: '', tool_calls: [] };
    let hasToolUse = false;
    let toolExecutionRound = 0;

    do {
      if (hasToolUse) {
        console.log(`开始第 ${toolExecutionRound} 轮工具调用`);

        if (!mcpClient) {
          throw new Error("MCP客户端未初始化");
        }

        // 获取当前的工具调用
        const toolCalls = responseMsg.tool_calls || [];

        // 并行执行工具调用
        const toolResults = await executeToolsInParallel(
          toolCalls,
          mcpClient!,
          userToken,
          res,
          toolExecutionRound
        );

        // 将工具结果添加到消息历史
        messages = addToolResultsToMessages(toolResults, messages);
      }

      // 创建AI请求
      // @ts-ignore
      const aiResponse = await aiClient!.chat.completions.create({
        model: config.ai.defaultModel,
        messages,
        tools: deepseekTools,
        parallel_tool_calls: true,
        enable_thinking: false,
        stream: true // 始终使用流式输出
      }, {
        signal: currentController.signal
      });

      // 处理流式响应
      const response = await handleStreamResponse(aiResponse, res);
      responseMsg = response.responseMsg;
      hasToolUse = response.hasToolUse;

      messages = addAiResponseToMessages(responseMsg, messages);

      toolExecutionRound++;

    } while (hasToolUse && toolExecutionRound <= maxRounds);


    // 如果达到最大轮数限制，发送提示信息
    if (hasToolUse && toolExecutionRound > maxRounds) {
      sendSseMessage(res, "message", {
        content: "已达到最大工具调用轮数限制。"
      });
    }

    // 结束响应
    res.end();

  } catch (error) {
    console.error("聊天请求处理失败:", error);
    sendErrorMessage(res, error);
    res.end();
  } finally {
    controllerMap.delete(requestId);
  }
});

// @ts-ignore
apiRouter.post("/abort", (req, res) => {
  const { requestId } = req.body;
  if (!requestId) {
    return res.status(400).json({
      success: false,
      message: "缺少请求ID"
    });
  }
  const currentController = controllerMap.get(requestId);
  if (currentController) {
    currentController.abort();
    controllerMap.delete(requestId);
    res.json({ success: true, message: "请求已终止" });
  } else {
    res.json({ success: false, message: "没有正在进行的请求" });
  }
});

// @ts-ignore
apiRouter.post("/auth", async (req, res) => {
  const { code, appName } = req.body;
  const userInfo = await getUserInfo({ code, appName });
  console.log('userInfo------------', userInfo);
  if (!userInfo) {
    return res.status(400).json({
      success: false,
      message: "用户信息获取失败"
    });
  } else {
    cachedUserInfo[code] = userInfo;
    if (!mcpClient) throw new Error("MCP客户端未初始化");

    const toolResult = await mcpClient.callTool({
      name: 'initialize_room_infomation',
      arguments: { userToken: userInfo.token },
    });

    res.json({ success: true, message: toolResult });
  }
});

// API: 直接调用工具
// @ts-ignore
apiRouter.post("/call-tool", async (req, res) => {
  try {
    const { name, args } = req.body;

    if (!name) {
      console.warn("请求中工具名称为空");
      return res.status(400).json({ error: "工具名称不能为空" });
    }

    if (!mcpClient) {
      console.error("MCP客户端未初始化");
      throw new Error("MCP客户端未初始化");
    }

    const result = await mcpClient.callTool({
      name,
      arguments: args || {},
    });
    res.json({ result });
  } catch (error: any) {
    console.error("工具调用请求处理失败:", error);
    res.status(500).json({ error: error.message });
  }
});

// 注册API路由
app.use("/api", apiRouter);

// 启动服务器
const PORT = process.env.PORT || 8080;

app.listen(PORT, () => {
  console.log(`Web客户端服务器已启动，地址: http://localhost:${PORT}`);

  // 预初始化MCP客户端
  initMcpClient().catch(console.error);
});