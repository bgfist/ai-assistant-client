// DOM 元素
const chatMessages = document.getElementById('chat-messages');
const userInput = document.getElementById('user-input');
const sendButton = document.getElementById('send-button');
const toolsList = document.getElementById('tools-list');

let authCode = '';
let toolContainerId = 10000;

// 消息历史 - 改进的结构以支持多轮工具调用
let messageHistory = [];

// 聊天记录自动滚动
function scrollToBottom() {
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// 添加消息到聊天窗口
function addMessage(content, isUser = false) {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${isUser ? 'user' : 'bot'}`;

    const messageContent = document.createElement('div');
    messageContent.className = 'message-content';
    messageContent.innerHTML = formatMessage(content);

    messageDiv.appendChild(messageContent);
    chatMessages.appendChild(messageDiv);

    scrollToBottom();
    return messageDiv;
}

// 添加工具调用轮次状态消息
function addToolRoundStatusMessage(status, toolContainerId) {
    const statusDiv = document.createElement('div');
    statusDiv.className = 'message system tool-round-status';
    statusDiv.id = `tool-round-status-${toolContainerId}`;
    statusDiv.innerHTML = status;
    chatMessages.appendChild(statusDiv);
    scrollToBottom();
    return statusDiv;
}

// 添加"AI思考中"提示
function addThinkingIndicator() {
    const thinkingDiv = document.createElement('div');
    thinkingDiv.className = 'thinking';
    thinkingDiv.innerHTML = 'AI思考中<span class="dots">...</span>';
    chatMessages.appendChild(thinkingDiv);
    scrollToBottom();

    return thinkingDiv;
}

// 创建工具调用容器 - 用于组织同一轮次的多个工具调用
function createToolCallsContainer(toolContainerId, round) {
    const existingContainer = document.getElementById(`tool-calls-${toolContainerId}`);
    if (existingContainer) {
        return existingContainer;
    }

    const containerDiv = document.createElement('div');
    containerDiv.id = `tool-calls-${toolContainerId}`;
    containerDiv.className = 'tool-calls-container';

    // 添加轮次标题
    const roundHeader = document.createElement('div');
    roundHeader.className = 'tool-round-header';
    roundHeader.innerHTML = `<span class="tool-round-icon">🔄</span> 工具调用轮次 #${round}`;
    containerDiv.appendChild(roundHeader);

    // 创建工具调用列表
    const toolCallsList = document.createElement('div');
    toolCallsList.className = 'tool-calls-list';
    containerDiv.appendChild(toolCallsList);

    chatMessages.appendChild(containerDiv);
    scrollToBottom();
    return containerDiv;
}

// 添加工具调用信息到聊天窗口 - 支持并行工具调用
function addToolCallMessage(toolCall, toolContainerId, round) {
    // 获取或创建当前轮次的工具调用容器
    const container = createToolCallsContainer(toolContainerId, round);
    const toolCallsList = container.querySelector('.tool-calls-list');

    // 检查是否已存在此工具调用
    let toolDiv = document.getElementById(`tool-call-${toolCall.id}`);

    if (!toolDiv) {
        // 创建新的工具调用元素
        toolDiv = document.createElement('div');
        toolDiv.id = `tool-call-${toolCall.id}`;
        toolDiv.className = 'message tool-call';

        // 创建可折叠的标题
        const toolHeader = document.createElement('div');
        toolHeader.className = 'tool-call-header collapsible';

        // 初始状态为进行中
        const statusIcon = '⏳';

        toolHeader.innerHTML = `
            <span class="tool-icon">🔧</span>
            <b>工具调用:</b> ${toolCall.function.name}
            <span class="status-icon" id="status-${toolCall.id}">${statusIcon}</span>
            <span class="collapse-icon">▶</span>
        `;

        // 创建内容容器 (默认隐藏)
        const toolContent = document.createElement('div');
        toolContent.className = 'tool-call-content';
        toolContent.style.display = 'none'; // 默认折叠

        // 添加参数信息
        const toolInput = document.createElement('div');
        toolInput.className = 'tool-call-input';
        toolInput.innerHTML = `<b>参数:</b> <pre>${formatJSON(
            JSON.parse(toolCall.function.arguments)
        )}</pre>`;
        toolContent.appendChild(toolInput);

        // 添加结果容器 (初始为等待中)
        const toolResult = document.createElement('div');
        toolResult.id = `result-${toolCall.id}`;
        toolResult.className = 'tool-call-result';
        toolResult.innerHTML = `<b>结果:</b> <div class="waiting">等待中...</div>`;
        toolContent.appendChild(toolResult);

        toolDiv.appendChild(toolHeader);
        toolDiv.appendChild(toolContent);
        toolCallsList.appendChild(toolDiv);

        // 添加折叠功能
        toolHeader.addEventListener('click', () => {
            toolHeader.classList.toggle('collapsed');
            const icon = toolHeader.querySelector('.collapse-icon');
            if (toolContent.style.display === 'none') {
                toolContent.style.display = 'block';
                icon.textContent = '▼';
            } else {
                toolContent.style.display = 'none';
                icon.textContent = '▶';
            }
        });

        // 默认添加折叠状态
        toolHeader.classList.add('collapsed');
    }

    // 如果有结果或错误，更新工具调用状态
    if (toolCall.result !== undefined || toolCall.error !== undefined) {
        // 更新状态图标
        const statusIcon = document.getElementById(`status-${toolCall.id}`);
        if (statusIcon) {
            statusIcon.textContent = toolCall.error ? '❌' : '✅';
        }

        // 更新结果内容
        const toolResult = document.getElementById(`result-${toolCall.id}`);
        if (toolResult) {
            if (toolCall.error) {
                toolResult.innerHTML = `<b>错误:</b> <span class="error">${toolCall.error}</span>`;
            } else {
                // 尝试解析并格式化结果
                try {
                    let formattedResult = '';
                    const result = toolCall.result;

                    // 检查是否有content字段
                    if (result && result.content && Array.isArray(result.content)) {
                        // 提取text内容
                        const textItems = result.content
                            .filter((item) => item.type === 'text')
                            .map((item) => item.text);

                        if (textItems.length > 0) {
                            try {
                                // 尝试解析text内容中的JSON
                                const parsedData = JSON.parse(textItems[0]);
                                formattedResult = formatParsedResult(parsedData);
                            } catch (e) {
                                // 如果不是有效的JSON，直接显示文本
                                formattedResult = textItems.join('<br>');
                            }
                        } else {
                            formattedResult = formatJSON(result);
                        }
                    } else {
                        formattedResult = formatJSON(result);
                    }

                    toolResult.innerHTML = `<b>结果:</b> <div class="formatted-result">${formattedResult}</div>`;
                } catch (e) {
                    toolResult.innerHTML = `<b>结果:</b> <pre>${formatJSON(
                        toolCall.result || {}
                    )}</pre>`;
                }
            }
        }
    }

    scrollToBottom();
    return toolDiv;
}

// 格式化JSON对象为HTML
function formatJSON(obj) {
    return JSON.stringify(obj, null, 2)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(
            /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
            function (match) {
                let cls = 'json-number';
                if (/^"/.test(match)) {
                    if (/:$/.test(match)) {
                        cls = 'json-key';
                        // 删除末尾的冒号
                        match = match.replace(/:$/, '');
                    } else {
                        cls = 'json-string';
                    }
                } else if (/true|false/.test(match)) {
                    cls = 'json-boolean';
                } else if (/null/.test(match)) {
                    cls = 'json-null';
                }
                return '<span class="' + cls + '">' + match + '</span>';
            }
        )
        .replace(/\n/g, '<br>')
        .replace(/\s{2}/g, '&nbsp;&nbsp;');
}

// 格式化解析后的数据
function formatParsedResult(data) {
    // 处理数组
    if (Array.isArray(data)) {
        if (data.length === 0) return '<div class="empty-result">[]</div>';

        return `<div class="result-array">
            ${data
                .map(
                    (item, index) => `
                <div class="result-item">
                    <div class="result-item-header">${index + 1}</div>
                    <div class="result-item-content">
                        ${typeof item === 'object' && item !== null
                            ? Object.entries(item)
                                .map(
                                    ([key, value]) => `
                                <div class="result-property">
                                    <strong>${key}:</strong>
                                    ${formatPropertyValue(value)}
                                </div>`
                                )
                                .join('')
                            : item
                        }
                    </div>
                </div>
            `
                )
                .join('')}
        </div>`;
    }
    // 处理对象
    else if (typeof data === 'object' && data !== null) {
        const entries = Object.entries(data);
        if (entries.length === 0) return '<div class="empty-result">{}</div>';

        return `<div class="result-object">
            ${entries
                .map(
                    ([key, value]) => `
                <div class="result-property">
                    <strong>${key}:</strong>
                    ${formatPropertyValue(value)}
                </div>
            `
                )
                .join('')}
        </div>`;
    }
    // 处理原始值
    else {
        return String(data);
    }
}

// 格式化属性值
function formatPropertyValue(value) {
    if (typeof value === 'object' && value !== null) {
        if (Array.isArray(value)) {
            if (value.length === 0) return '[]';
            if (
                value.length <= 3 &&
                value.every((v) => typeof v !== 'object')
            ) {
                return `[${value.join(', ')}]`;
            }
            return `<span class="expandable-value" onclick="this.classList.toggle('expanded')">
                [数组: ${value.length
                }项] <span class="preview-content">${formatJSON(value)}</span>
            </span>`;
        } else {
            const keys = Object.keys(value);
            if (keys.length === 0) return '{}';
            if (
                keys.length <= 2 &&
                keys.every((k) => typeof value[k] !== 'object')
            ) {
                return `{${keys.map((k) => `${k}: ${value[k]}`).join(', ')}}`;
            }
            return `<span class="expandable-value" onclick="this.classList.toggle('expanded')">
                {对象: ${keys.length
                }个属性} <span class="preview-content">${formatJSON(
                    value
                )}</span>
            </span>`;
        }
    }
    return String(value);
}

// 格式化消息内容，支持基本Markdown
function formatMessage(content) {
    // 处理代码块
    content = content.replace(
        /```([\s\S]*?)```/g,
        '<pre><code>$1</code></pre>'
    );

    // 处理行内代码
    content = content.replace(/`([^`]+)`/g, '<code>$1</code>');

    // 处理粗体
    content = content.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

    // 处理斜体
    content = content.replace(/\*(.*?)\*/g, '<em>$1</em>');

    // 处理链接
    content = content.replace(
        /\[(.*?)\]\((.*?)\)/g,
        '<a href="$2" target="_blank">$1</a>'
    );

    // 处理换行
    content = content.replace(/\n/g, '<br>');

    return content;
}

// 获取所有可用工具
async function loadTools() {
    try {
        const response = await fetch('/api/tools');
        const data = await response.json();
        console.log('加载的工具:', data);
        // 清空加载中提示
        toolsList.innerHTML = '';

        // 显示工具列表
        if (data.tools && data.tools.length > 0) {
            data.tools.forEach((tool) => {
                const toolDiv = document.createElement('div');
                toolDiv.className = 'tool-item';

                const toolName = document.createElement('div');
                toolName.className = 'tool-name';
                toolName.textContent = tool.function.name;

                const toolDescription = document.createElement('div');
                toolDescription.className = 'tool-description';
                toolDescription.textContent =
                    tool.function.description || '无描述';

                toolDiv.appendChild(toolName);
                toolDiv.appendChild(toolDescription);

                // 添加参数信息
                if (tool.function && tool.function.properties) {
                    const paramsDiv = document.createElement('div');
                    paramsDiv.className = 'tool-params';

                    Object.entries(tool.function.properties).forEach(
                        ([paramName, paramInfo]) => {
                            const paramDiv = document.createElement('div');

                            // 处理基本参数
                            if (paramInfo.description) {
                                paramDiv.innerHTML = `<span class="param-name">${paramName}</span>: ${paramInfo.description}`;
                                paramsDiv.appendChild(paramDiv);
                            }

                            // 处理数组类型的参数
                            if (
                                paramInfo.type === 'array' &&
                                paramInfo.items &&
                                paramInfo.items.properties
                            ) {
                                const nestedParamsDiv =
                                    document.createElement('div');
                                nestedParamsDiv.className = 'nested-params';

                                Object.entries(
                                    paramInfo.items.properties
                                ).forEach(([nestedName, nestedInfo]) => {
                                    const nestedParamDiv =
                                        document.createElement('div');
                                    nestedParamDiv.className = 'nested-param';
                                    nestedParamDiv.innerHTML = `<span class="param-name">${paramName}.${nestedName}</span>: ${nestedInfo.description || nestedName
                                        }`;
                                    nestedParamsDiv.appendChild(nestedParamDiv);
                                });

                                paramsDiv.appendChild(nestedParamsDiv);
                            }
                        }
                    );

                    toolDiv.appendChild(paramsDiv);
                }

                toolsList.appendChild(toolDiv);
            });
        } else {
            toolsList.innerHTML = '<div class="loading">没有可用的工具</div>';
        }
    } catch (error) {
        console.error('加载工具失败:', error);
        toolsList.innerHTML = '<div class="loading error">加载工具失败</div>';
    }
}

// 发送消息到服务器 - 支持多轮工具调用和并行工具执行
async function sendMessage(message) {
    try {
        // 显示用户消息并添加到历史记录
        addMessage(message, true, true);
        messageHistory.push({
            role: 'user',
            content: message
        });

        // 显示思考中指示器
        const thinkingIndicator = addThinkingIndicator();

        // 发送请求
        const response = await fetch('/api/chat', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                code: authCode,
                message,
                history: messageHistory.slice(0, -1), // 不包括刚刚添加的用户消息
            }),
        });

        if (!response.ok) {
            const error = await response.json();
            addMessage(`请求出错: ${error.message || '未知错误'}`);
            return;
        }

        // 处理流式响应
        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        let currentRound = 0;
        let pendingAiResponse = null;    // 等待中的AI响应
        let toolResults = [];            // 工具调用结果

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value);
            const lines = chunk.split('\n');

            for (const line of lines) {
                if (!line.trim() || !line.startsWith('data: ')) continue;

                const data = JSON.parse(line.slice(5));

                if (data.type === 'thinking') {
                    // 思考状态，保持思考中提示
                    continue;
                } else if (thinkingIndicator) {
                    // 收到非思考状态的消息，移除思考中提示
                    thinkingIndicator.remove();
                }

                // 处理工具调用开始
                if (data.type === 'tool_start') {
                    toolContainerId++;
                    currentRound++;

                    // 添加工具调用轮次状态消息
                    const statusMessage = `<span class="tool-round-icon">🔄</span> AI 正在使用 ${data.toolCalls.length} 个工具${currentRound > 1 ? ' (轮次 #' + currentRound + ')' : ''}...`;
                    addToolRoundStatusMessage(statusMessage, toolContainerId);

                    messageHistory.push({
                        role: 'assistant',
                        content: pendingAiResponse?.querySelector('.message-content').innerHTML || '',
                        tool_calls: data.toolCalls
                    });

                    // 预创建所有工具调用的占位符
                    for (const toolCall of data.toolCalls) {
                        addToolCallMessage(toolCall, toolContainerId, currentRound);
                    }

                    pendingAiResponse = null;
                    toolResults = [];
                }

                // 处理工具调用结果
                if (data.type === 'tool_call') {
                    // 更新工具调用状态和结果
                    addToolCallMessage(data.toolCall, toolContainerId, currentRound);

                    // 保存工具调用结果，用于后续添加到历史记录
                    toolResults.push(data.toolCall);
                }

                // 处理工具调用轮次结束
                if (data.type === 'tool_end') {
                    const statusDiv = document.getElementById(`tool-round-status-${toolContainerId}`);

                    // 更新状态消息
                    statusDiv.innerHTML = `<span class="tool-round-icon">✅</span> 工具调用完成${currentRound > 1 ? ' (轮次 #' + currentRound + ')' : ''}，AI 正在处理结果...`;

                    // 添加工具结果消息
                    for (const toolResult of toolResults) {
                        messageHistory.push({
                            role: 'tool',
                            tool_call_id: toolResult.id,
                            content: JSON.stringify(toolResult.result || toolResult.error || {})
                        });
                    }
                }

                // 处理AI消息
                if (data.type === 'message') {
                    // 创建新的消息元素
                    if (!pendingAiResponse) {
                        pendingAiResponse = addMessage(data.content);
                    } else {
                        // 否则更新现有消息
                        const messageContent = pendingAiResponse.querySelector('.message-content');
                        messageContent.appendChild(document.createTextNode(data.content));
                        messageContent.innerHTML = formatMessage(messageContent.innerHTML);

                        scrollToBottom();
                    }
                }

                // 处理错误
                if (data.type === 'error') {
                    addMessage(`错误: ${data.error}`);
                }
            }
        }

        // 完成所有处理后，确保最终AI响应被正确记录到历史中
        if (pendingAiResponse) {
            const finalContent = pendingAiResponse.querySelector('.message-content').innerHTML;
            messageHistory.push({
                role: 'assistant',
                content: finalContent
            });
        }

    } catch (error) {
        console.error('发送消息出错:', error);
        document.querySelector('.thinking')?.remove();
        addMessage(`发送消息出错: ${error.message}`);
    }
}

// 发送消息事件处理
function handleSend() {
    const message = userInput.value.trim();
    if (message) {
        sendMessage(message);
        userInput.value = '';
    }
}

// 绑定事件
sendButton.addEventListener('click', handleSend);

userInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
    }
});

// 获取URL参数的方法
function getUrlParam(param) {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get(param);
}

// 获取所有URL参数的方法
function getAllUrlParams() {
    const urlParams = new URLSearchParams(window.location.search);
    const params = {};
    for (const [key, value] of urlParams.entries()) {
        params[key] = value;
    }
    return params;
}

document.addEventListener('DOMContentLoaded', () => {
    loadTools();
    userInput.focus();

    // 示例：获取URL参数
    const urlParams = getAllUrlParams();
    console.log('URL参数:', urlParams);

    fetch('https://sso.kakamobi.com/api/admin/OAuth/get-o-auth-code.htm', {
        credentials: 'include' // 强制携带 Cookie
    }).then(res => res.json()).then(data => data.data.value).then(code => {
        authCode = code;
        fetch('/api/auth', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                code,
                appName: 'meeting'
            }),
        });
    })

});

document.getElementById('stop').addEventListener('click', async () => {
    await fetch('/api/abort', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: '',
    });
});
