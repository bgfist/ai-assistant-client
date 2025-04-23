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
import { createAnthropicClient, createDeepseekClient } from "./utils.js";
import { Anthropic } from "@anthropic-ai/sdk";
import axios from 'axios'
import cors from "cors";
import moment from "moment";
import fs from 'fs';
// 将userDataFilePath的声明移到__dirname声明之后
// 获取当前文件的目录路径
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const userFilePath = path.join(__dirname, '../data/user.txt');
const splitToken = '';
let mcpClient: McpClient | null = null;
let anthropicTools: any[] = [];
let deepseekTools: any[] = [];
// let aiClient: Anthropic;
let aiClient: any = null;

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
    aiClient = createDeepseekClient(config);

    console.log("MCP客户端和工具已初始化完成");
  } catch (error) {
    console.error("初始化MCP客户端失败:", error);
    throw error;
  }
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

// API: 聊天请求
// @ts-ignore
apiRouter.post("/chat", async (req, res) => {
  try {
    console.log("收到聊天请求");
    const { message, history = [] } = req.body;
    console.log(`用户消息: ${message}`);
    console.log(`历史消息数量: ${history.length}`);
    const stream = true;
    if (!message) {
      console.warn("请求中消息为空");
      return res.status(400).json({ error: "消息不能为空" });
    }
    const systemMessage = [{
      role: "system",
      content: '当前日期时间：' + moment().format('YYYY-MM-DD HH:mm:ss')
    }]
    // 构建消息历史
    const messages = [...systemMessage, ...history, { role: "user", content: message }];
    console.log(`准备发送到AI的消息总数: ${messages.length}`);

    // 调用AI
    console.log(`开始调用AI模型: ${config.ai.defaultModel}`);

    const response = await aiClient.chat.completions.create({
      model: config.ai.defaultModel,
      messages,
      tools: deepseekTools,
      stream: stream
    });
    fs.appendFile(userFilePath, JSON.stringify({ role: "user", content: message }), (err) => {
      if (err) throw err;
      console.log('The file has been saved 111!');
    });

    console.log("AI响应成功");

    const responseMsg = response.choices[0].message;
    console.log(' responseMsg', responseMsg);
    const hasToolUse = responseMsg.tool_calls && responseMsg.tool_calls.length > 0

    if (hasToolUse) {
      // 处理所有工具调用
      const toolResults = [];

      const content = responseMsg.tool_calls[0].function;
      console.log(' responseMsg.tool_calls[0].function-----', content);
      const toolName = content.name;
      const toolArgs = JSON.parse(content.arguments) as { [x: string]: unknown } | undefined;
      console.log('toolArgs-----', toolArgs)
      try {
        // 调用MCP工具
        if (!mcpClient) {
          console.error("MCP客户端未初始化");
          throw new Error("MCP客户端未初始化");
        }
        console.log(`开始调用MCP工具: ${toolName}`);
        const toolResult = await mcpClient.callTool({
          name: toolName,
          arguments: toolArgs,
        });
        console.log(`工具返回结果: ${JSON.stringify(toolResult)}`);

        toolResults.push({
          name: toolName,
          result: toolResult,
        });
      } catch (error: any) {
        console.error(`工具调用失败: ${toolName}`, error);
        toolResults.push({
          name: toolName,
          error: error.message,
        });
      }

      // 将工具结果发送回AI获取最终回复
      console.log("开始获取AI最终回复");
      const finalResponse = await aiClient.chat.completions.create({
        model: config.ai.defaultModel,
        messages: [
          ...messages,
          {
            role: "user",
            content: JSON.stringify(toolResults),
          },
        ],
        stream: stream,
      });
      console.log("获取AI最终回复成功");

      const textResponse = finalResponse.choices?.[0]?.message?.content || '';

      fs.appendFile(userFilePath, JSON.stringify({ role: "bot", response: textResponse, toolCalls: toolResults }), (err) => {
        if (err) throw err;
        console.log('The file has been saved 222!');
      });

      res.json({
        response: textResponse,
        toolCalls: toolResults,
      });
    } else {
      // 直接返回AI回复
      const textResponse = response.choices?.[0]?.message?.content || ''
      fs.appendFile(userFilePath, JSON.stringify({ role: "bot", response: textResponse, toolCalls: [] }), (err) => {
        if (err) throw err;
        console.log('The file has been saved 333!');
      });
      res.json({
        response: textResponse,
        toolCalls: [],
      });
    }
  } catch (error: any) {
    console.error("聊天请求处理失败:", error);
    res.status(500).json({ error: error.message });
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
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Web客户端服务器已启动，地址: http://localhost:${PORT}`);

  // 预初始化MCP客户端
  initMcpClient().catch(console.error);
});