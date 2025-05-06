/**
 * 聊天助手函数库
 * 提供处理流式响应、工具调用等功能的辅助函数
 */

import { Response } from 'express';
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import OpenAI from "openai";

/**
 * 消息类型
 */
export type MessageType = 'thinking' | 'message' | 'tool_start' | 'tool_call' | 'tool_end' | 'error';

/**
 * 工具调用结果
 */
export interface ToolCallResult {
  id: string;
  name: string;
  result: any;
  args: Record<string, unknown>;
}

/**
 * 工具调用错误
 */
export interface ToolCallError {
  id: string;
  name: string;
  error: string;
  args: Record<string, unknown>;
}

/**
 * AI响应消息
 */
export interface ResponseMessage {
  content: string;
  tool_calls: Array<OpenAI.ChatCompletionMessageToolCall>;
}

/**
 * 发送SSE格式的消息
 */
export function sendSseMessage(res: Response, type: MessageType, data: Record<string, unknown> = {}) {
  res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
}

/**
 * 发送错误消息
 */
export function sendErrorMessage(res: Response, error: unknown): void {
  if (error instanceof Error && error.name === 'AbortError') {
    sendSseMessage(res, "error", { error: "请求已被取消" });
  } else {
    const errorMessage = error instanceof Error ? error.message : String(error);
    sendSseMessage(res, "error", { error: errorMessage });
  }
}

/**
 * 处理流式响应中的工具调用
 */
export async function handleStreamResponse(
  stream: AsyncIterable<OpenAI.ChatCompletionChunk>,
  res: Response
): Promise<{ responseMsg: ResponseMessage; hasToolUse: boolean }> {
  const responseMsg: ResponseMessage = { content: '', tool_calls: [] };
  let hasToolUse = false;
  let accumulatedContent = '';

  // 处理流式响应
  for await (const chunk of stream) {
    const deltaToolCalls = chunk.choices[0].delta.tool_calls;

    // 检查是否有工具调用
    if (deltaToolCalls?.length) {
      hasToolUse = true;

      for (const deltaToolCall of deltaToolCalls) {
        const index = deltaToolCall.index || 0;

        // 如果是新的工具调用，添加到数组
        if (!responseMsg.tool_calls[index]) {
          responseMsg.tool_calls[index] = {
            id: deltaToolCall.id || `call_${index}`,
            type: 'function',
            function: { name: '', arguments: '' }
          };
        }

        // 更新工具调用信息
        if (deltaToolCall.function?.name) {
          responseMsg.tool_calls[index].function.name += deltaToolCall.function.name;
        }
        if (deltaToolCall.function?.arguments) {
          responseMsg.tool_calls[index].function.arguments += deltaToolCall.function.arguments;
        }
      }
    } else if (chunk.choices?.[0]?.delta?.content) {
      // 处理文本内容
      const content = chunk.choices[0].delta.content;
      accumulatedContent += content;

      // 如果没有工具调用，直接流式输出内容
      if (!hasToolUse) {
        sendSseMessage(res, "message", { content });
      }
    }
  }

  // TODO: 校验arguments为合法json
  responseMsg.tool_calls.forEach((toolCall) => {
    try {
      JSON.parse(toolCall.function.arguments);
    } catch (error) {
      console.error(`工具调用参数不是合法的JSON: ${toolCall.function.arguments}`);
      // 临时赋值为空对象
      toolCall.function.arguments = '{}';
    }
  });

  // 更新最终消息内容
  responseMsg.content = accumulatedContent;

  return { responseMsg, hasToolUse };
}

/**
 * 添加AI响应到消息历史
 */
export function addAiResponseToMessages(
  responseMsg: ResponseMessage,
  messages: Array<OpenAI.ChatCompletionMessageParam>
): Array<OpenAI.ChatCompletionMessageParam> {
  messages.push({
    role: "assistant",
    content: responseMsg.content,
    tool_calls: responseMsg.tool_calls
  });

  return messages;
}

/**
 * 并行执行多个工具调用
 */
export async function executeToolsInParallel(
  toolCalls: Array<OpenAI.ChatCompletionMessageToolCall>,
  mcpClient: McpClient,
  userToken: string,
  res: Response,
  round: number
): Promise<Array<ToolCallResult | ToolCallError>> {
  // 发送工具调用结束状态
  sendSseMessage(res, "tool_start", { toolCalls });

  // 并行执行多个工具调用
  const toolPromises = toolCalls.map(async (toolCall) => {
    const content = toolCall.function;
    const toolName = content.name;
    const toolArgs = JSON.parse(content.arguments);

    try {
      // 执行工具调用
      const toolResult = await mcpClient.callTool({
        name: toolName,
        arguments: { ...toolArgs, userToken },
      });

      // 发送工具调用结果
      const toolCallResult: ToolCallResult = {
        id: toolCall.id,
        name: toolName,
        result: toolResult,
        args: toolArgs as Record<string, unknown>
      };

      sendSseMessage(res, "tool_call", { toolCall: toolCallResult });

      return toolCallResult;

    } catch (error) {
      // 发送工具调用错误
      const toolCallError: ToolCallError = {
        id: toolCall.id,
        name: toolName,
        error: error instanceof Error ? error.message : String(error),
        args: toolArgs as Record<string, unknown>
      };

      sendSseMessage(res, "tool_call", { toolCall: toolCallError });

      return toolCallError;
    }
  });

  // 等待所有工具调用完成
  const toolResults = await Promise.all(toolPromises);

  // 发送工具调用结束状态
  sendSseMessage(res, "tool_end");

  return toolResults;
}

/**
 * 将工具结果添加到消息历史
 */
export function addToolResultsToMessages(
  toolResults: Array<ToolCallResult | ToolCallError>,
  messages: Array<OpenAI.ChatCompletionMessageParam>
): Array<OpenAI.ChatCompletionMessageParam> {
  for (const result of toolResults) {
    // 只添加工具响应消息，不再添加assistant消息（因为已经在addAiResponseToMessages中添加过）
    messages.push({
      role: "tool",
      tool_call_id: result.id,
      content: JSON.stringify('result' in result ? result.result : result.error)
    });
  }

  return messages;
}
