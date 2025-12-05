import * as vscode from "vscode";
import { LogseqService, ChatMessage } from "./services/logseqService";
import {
  scanChatSessionFiles,
  getLatestChatSession,
  listChatSessions,
  readChatSession,
} from "./services/chatSessionScanner";

const PARTICIPANT_ID = "logseq-chat.logseq";

export function activate(context: vscode.ExtensionContext) {
  const logseqService = new LogseqService();

  // 创建 Chat Participant
  const chatParticipant = vscode.chat.createChatParticipant(
    PARTICIPANT_ID,
    handleChatRequest
  );
  chatParticipant.iconPath = vscode.Uri.joinPath(
    context.extensionUri,
    "icon.svg"
  );

  // 注册命令
  const sendToLogseqCommand = vscode.commands.registerCommand(
    "logseq-chat.sendToLogseq",
    async () => {
      vscode.window.showInformationMessage(
        "请在 Copilot Chat 中使用 @logseq /save 命令来保存对话"
      );
    }
  );

  const configureCommand = vscode.commands.registerCommand(
    "logseq-chat.configureLogseq",
    async () => {
      await configureLogseq();
    }
  );

  context.subscriptions.push(
    chatParticipant,
    sendToLogseqCommand,
    configureCommand
  );

  /**
   * 处理 Chat 请求
   */
  async function handleChatRequest(
    request: vscode.ChatRequest,
    context: vscode.ChatContext,
    stream: vscode.ChatResponseStream,
    token: vscode.CancellationToken
  ): Promise<vscode.ChatResult> {
    // 调试日志
    console.log("[Logseq Chat] Request command:", request.command);
    console.log("[Logseq Chat] Request prompt:", request.prompt);

    // 获取历史对话记录
    const messages = extractChatHistory(context);

    // 检测用户是否直接输入了命令文本（没有使用 / 前缀）
    const promptLower = request.prompt?.toLowerCase().trim() || "";
    const textCommand = promptLower.split(/\s+/)[0]; // 获取第一个单词

    // 确定实际命令：优先使用 request.command，否则检查 prompt 文本
    let actualCommand = request.command;
    let commandArg = request.prompt;

    if (!actualCommand && textCommand) {
      // 用户可能直接输入了命令文本
      if (textCommand === "save" || textCommand === "/save") {
        actualCommand = "save";
        commandArg = request.prompt?.replace(/^\/?save\s*/i, "").trim();
      } else if (textCommand === "preview" || textCommand === "/preview") {
        actualCommand = "preview";
      } else if (textCommand === "test" || textCommand === "/test") {
        actualCommand = "test";
      } else if (textCommand === "config" || textCommand === "/config") {
        actualCommand = "config";
      } else if (textCommand === "saveclip" || textCommand === "/saveclip") {
        actualCommand = "saveclip";
        commandArg = request.prompt?.replace(/^\/?saveclip\s*/i, "").trim();
      } else if (textCommand === "scan" || textCommand === "/scan") {
        actualCommand = "scan";
        commandArg = request.prompt?.replace(/^\/?scan\s*/i, "").trim();
      } else if (textCommand === "sessions" || textCommand === "/sessions") {
        actualCommand = "sessions";
      } else if (textCommand === "latest" || textCommand === "/latest") {
        actualCommand = "latest";
        commandArg = request.prompt?.replace(/^\/?latest\s*/i, "").trim();
      }
    }

    // 只有在不是命令的情况下才添加当前用户消息到历史
    if (!actualCommand && request.prompt) {
      messages.push({
        role: "user",
        content: request.prompt,
      });
    }

    if (actualCommand === "save") {
      return await handleSaveCommand(messages, stream, commandArg);
    } else if (actualCommand === "saveclip") {
      return await handleSaveClipCommand(stream, commandArg);
    } else if (actualCommand === "preview") {
      return await handlePreviewCommand(messages, stream);
    } else if (actualCommand === "test") {
      return await handleTestCommand(stream);
    } else if (actualCommand === "config") {
      return await handleConfigCommand(stream);
    } else if (actualCommand === "scan") {
      return await handleScanCommand(stream, commandArg);
    } else if (actualCommand === "sessions") {
      return await handleSessionsCommand(stream);
    } else if (actualCommand === "latest") {
      return await handleLatestCommand(stream, commandArg);
    } else {
      // 默认行为：显示帮助信息
      stream.markdown("## 📚 Logseq Chat Sync\n\n");
      stream.markdown("将 Copilot Chat 对话保存到 Logseq！\n\n");
      stream.markdown("### 可用命令:\n\n");
      stream.markdown("- `/save` - 保存当前对话到 Logseq 新页面\n");
      stream.markdown("- `/save [标题]` - 使用自定义标题保存对话\n");
      stream.markdown("- `/saveclip` - 保存剪贴板中复制的聊天内容\n");
      stream.markdown("- `/preview` - 预览将要保存的对话内容\n");
      stream.markdown("- `/config` - 配置 Logseq 图谱路径\n\n");
      stream.markdown("### 📂 从存储文件读取（推荐）:\n\n");
      stream.markdown("- `/scan` - 扫描并保存 VS Code 存储的对话记录 ⭐\n");
      stream.markdown("- `/scan [标题]` - 使用自定义标题扫描保存\n");
      stream.markdown("- `/latest` - 保存最新的聊天会话 ⭐\n");
      stream.markdown("- `/latest [标题]` - 使用自定义标题保存最新会话\n");
      stream.markdown("- `/sessions` - 列出所有可用的聊天会话\n\n");
      stream.markdown("### 💡 推荐使用方式:\n\n");
      stream.markdown(
        "`/scan` 和 `/latest` 命令直接从 VS Code 存储的聊天会话文件中读取，可以获取完整的对话内容，包括 Agent 模式的响应。\n\n"
      );
      stream.markdown("### 使用前准备:\n\n");
      stream.markdown("1. 使用 `/config` 命令选择你的 Logseq 图谱文件夹\n");
      stream.markdown("2. 对话会自动保存到图谱的 `pages` 目录下\n");

      return { metadata: { command: "help" } };
    }
  }

  /**
   * 处理 /preview 命令 - 预览对话内容
   */
  async function handlePreviewCommand(
    messages: ChatMessage[],
    stream: vscode.ChatResponseStream
  ): Promise<vscode.ChatResult> {
    stream.markdown("## 👁️ 对话预览\n\n");

    if (messages.length === 0) {
      stream.markdown("⚠️ 当前没有对话内容可预览。\n");
      return { metadata: { command: "preview", success: false } };
    }

    stream.markdown(`共 **${messages.length}** 条消息\n\n`);
    stream.markdown("---\n\n");

    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      const roleIcon = msg.role === "user" ? "👤" : "🤖";
      const roleLabel = msg.role === "user" ? "用户" : "Copilot";

      stream.markdown(
        `### ${roleIcon} ${roleLabel} (${i + 1}/${messages.length})\n\n`
      );

      // 截断过长的内容
      const content =
        msg.content.length > 500
          ? msg.content.substring(0, 500) + "...(已截断)"
          : msg.content;
      stream.markdown(content + "\n\n");
      stream.markdown("---\n\n");
    }

    stream.markdown("\n使用 `/save` 命令保存此对话到 Logseq。\n");

    return {
      metadata: {
        command: "preview",
        success: true,
        messageCount: messages.length,
      },
    };
  }

  /**
   * 处理 /test 命令 - 测试 Logseq 连接
   */
  async function handleTestCommand(
    stream: vscode.ChatResponseStream
  ): Promise<vscode.ChatResult> {
    stream.markdown("## 🔌 测试 Logseq 连接\n\n");

    const testResult = await logseqService.testConnection();

    if (testResult.success) {
      stream.markdown("✅ **连接成功！**\n\n");
      if (testResult.graphName) {
        stream.markdown(`当前图谱: **${testResult.graphName}**\n`);
      }
      stream.markdown("\n你可以使用 `/save` 命令保存对话了。\n");
    } else {
      stream.markdown("❌ **连接失败**\n\n");
      stream.markdown(`错误信息: ${testResult.error}\n\n`);
      stream.markdown("### 请检查:\n\n");
      stream.markdown("1. Logseq 是否正在运行？\n");
      stream.markdown("2. HTTP API 是否已启用？\n");
      stream.markdown("3. API Token 是否正确？\n");
      stream.markdown("4. API Host 地址是否正确？\n\n");

      stream.button({
        command: "workbench.action.openSettings",
        arguments: ["logseqChat"],
        title: "检查设置",
      });
    }

    return { metadata: { command: "test", success: testResult.success } };
  }

  /**
   * 尝试通过复制命令获取聊天内容
   * 这会将当前聊天复制到剪贴板
   */
  async function tryCopyChat(): Promise<string | null> {
    try {
      // 保存当前剪贴板内容
      const originalClipboard = await vscode.env.clipboard.readText();

      // 执行复制聊天命令
      await vscode.commands.executeCommand("workbench.action.chat.copyAll");

      // 等待一小段时间让剪贴板更新
      await new Promise((resolve) => setTimeout(resolve, 100));

      // 读取剪贴板
      const copiedContent = await vscode.env.clipboard.readText();

      // 恢复原始剪贴板内容
      if (originalClipboard !== copiedContent) {
        await vscode.env.clipboard.writeText(originalClipboard);
        return copiedContent;
      }
    } catch (error) {
      console.log("[Logseq Chat] Copy chat failed:", error);
    }
    return null;
  }

  /**
   * 解析复制的聊天内容为消息数组
   */
  function parseCopiedContent(content: string): ChatMessage[] {
    const messages: ChatMessage[] = [];
    const lines = content.split("\n");
    let currentRole: "user" | "assistant" | null = null;
    let currentContent: string[] = [];

    for (const line of lines) {
      // 检测用户消息开始（通常以 ">" 或特定前缀开始）
      if (line.startsWith("> ") || line.match(/^(User|You|用户):/i)) {
        // 保存之前的消息
        if (currentRole && currentContent.length > 0) {
          messages.push({
            role: currentRole,
            content: currentContent.join("\n").trim(),
          });
        }
        currentRole = "user";
        currentContent = [line.replace(/^(> |User:|You:|用户:)/i, "")];
      } else if (
        line.match(
          /^(Copilot|Assistant|GitHub Copilot|Workspace|@\w+|AI|助手):/i
        )
      ) {
        // 保存之前的消息
        if (currentRole && currentContent.length > 0) {
          messages.push({
            role: currentRole,
            content: currentContent.join("\n").trim(),
          });
        }
        currentRole = "assistant";
        currentContent = [
          line.replace(
            /^(Copilot|Assistant|GitHub Copilot|Workspace|@\w+|AI|助手):/i,
            ""
          ),
        ];
      } else if (currentRole) {
        // 继续当前消息
        currentContent.push(line);
      }
    }

    // 保存最后一条消息
    if (currentRole && currentContent.length > 0) {
      messages.push({
        role: currentRole,
        content: currentContent.join("\n").trim(),
      });
    }

    return messages;
  }

  /**
   * 处理 /save 命令
   */
  async function handleSaveCommand(
    messages: ChatMessage[],
    stream: vscode.ChatResponseStream,
    customTitle?: string
  ): Promise<vscode.ChatResult> {
    stream.markdown("📤 正在收集对话内容...\n\n");

    // 检查是否有无法提取的内容
    const hasEmptyResponses = messages.some(
      (m) => m.role === "assistant" && m.content.includes("响应内容无法提取")
    );

    let finalMessages = messages;

    // 如果有无法提取的内容，尝试使用复制功能获取完整内容
    if (hasEmptyResponses || messages.length === 0) {
      stream.markdown(
        "⚠️ 检测到部分对话内容无法直接获取，尝试使用备用方法...\n\n"
      );

      const copiedContent = await tryCopyChat();
      if (copiedContent) {
        const parsedMessages = parseCopiedContent(copiedContent);
        if (parsedMessages.length > 0) {
          stream.markdown(
            `✅ 通过复制功能获取到 ${parsedMessages.length} 条消息\n\n`
          );
          // 如果复制的内容比扩展 API 获取的多，使用复制的内容
          if (
            parsedMessages.length >=
            messages.filter((m) => !m.content.includes("响应内容无法提取"))
              .length
          ) {
            finalMessages = parsedMessages;
          }
        }
      } else {
        stream.markdown(
          "📝 备用方法未能获取更多内容，将使用已获取的内容保存\n\n"
        );
      }
    }

    // 过滤掉无法提取的占位符消息
    finalMessages = finalMessages.filter(
      (m) => !m.content.includes("响应内容无法提取")
    );

    if (finalMessages.length === 0) {
      stream.markdown("⚠️ 当前没有可保存的对话内容。\n\n");
      stream.markdown(
        "**提示：** Agent 模式（如 @workspace）的某些响应可能无法通过扩展 API 获取。\n"
      );
      stream.markdown(
        "你可以尝试手动复制聊天内容后使用 `/saveclip` 命令保存剪贴板中的内容。\n"
      );
      return { metadata: { command: "save", success: false } };
    }

    stream.markdown(`找到 **${finalMessages.length}** 条对话记录\n\n`);

    const title = customTitle?.trim() || undefined;
    const success = await logseqService.sendToLogseqSimple(
      finalMessages,
      title
    );

    if (success) {
      stream.markdown("✅ **保存成功！**\n\n");
      stream.markdown("对话已保存到 Logseq 新页面。\n");
    } else {
      stream.markdown("❌ **保存失败**\n\n");
      stream.markdown(
        "请检查 Logseq 图谱路径是否配置正确。使用 `/config` 命令进行配置。\n"
      );
    }

    return { metadata: { command: "save", success } };
  }

  /**
   * 处理 /saveclip 命令 - 保存剪贴板中的聊天内容
   */
  async function handleSaveClipCommand(
    stream: vscode.ChatResponseStream,
    customTitle?: string
  ): Promise<vscode.ChatResult> {
    stream.markdown("📋 正在读取剪贴板内容...\n\n");

    try {
      const clipboardContent = await vscode.env.clipboard.readText();

      if (!clipboardContent || clipboardContent.trim().length === 0) {
        stream.markdown("⚠️ 剪贴板为空。\n\n");
        stream.markdown("**使用方法：**\n");
        stream.markdown('1. 在 Copilot Chat 中右键点击 → 选择 "Copy All"\n');
        stream.markdown("2. 或使用快捷键复制聊天内容\n");
        stream.markdown("3. 然后再次运行 `/saveclip` 命令\n");
        return { metadata: { command: "saveclip", success: false } };
      }

      // 尝试解析剪贴板内容
      const messages = parseCopiedContent(clipboardContent);

      if (messages.length === 0) {
        // 如果无法解析为对话格式，直接将内容作为单条消息保存
        stream.markdown("📝 无法识别对话格式，将作为原始内容保存...\n\n");
        const rawMessages: ChatMessage[] = [
          {
            role: "assistant",
            content: clipboardContent,
          },
        ];

        const title = customTitle?.trim() || "剪贴板内容";
        const success = await logseqService.sendToLogseqSimple(
          rawMessages,
          title
        );

        if (success) {
          stream.markdown("✅ **保存成功！**\n\n");
          stream.markdown("剪贴板内容已保存到 Logseq。\n");
        } else {
          stream.markdown("❌ **保存失败**\n\n");
        }

        return { metadata: { command: "saveclip", success } };
      }

      stream.markdown(`✅ 从剪贴板解析到 **${messages.length}** 条消息\n\n`);

      const title = customTitle?.trim() || undefined;
      const success = await logseqService.sendToLogseqSimple(messages, title);

      if (success) {
        stream.markdown("✅ **保存成功！**\n\n");
        stream.markdown("对话已保存到 Logseq 新页面。\n");
      } else {
        stream.markdown("❌ **保存失败**\n\n");
        stream.markdown(
          "请检查 Logseq 图谱路径是否配置正确。使用 `/config` 命令进行配置。\n"
        );
      }

      return { metadata: { command: "saveclip", success } };
    } catch (error) {
      stream.markdown("❌ **读取剪贴板失败**\n\n");
      stream.markdown(`错误: ${error}\n`);
      return { metadata: { command: "saveclip", success: false } };
    }
  }

  /**
   * 处理 /config 命令
   */
  async function handleConfigCommand(
    stream: vscode.ChatResponseStream
  ): Promise<vscode.ChatResult> {
    stream.markdown("## ⚙️ Logseq 图谱配置\n\n");

    const config = vscode.workspace.getConfiguration("logseqChat");
    const currentPath = config.get<string>("graphPath") || "";

    stream.markdown("### 当前配置状态:\n\n");
    stream.markdown(
      `- 图谱路径: ${currentPath ? `\`${currentPath}\`` : "❌ 未配置"}\n\n`
    );

    stream.markdown("### 配置步骤:\n\n");
    stream.markdown(
      "1. 找到你的 Logseq 图谱文件夹（包含 `pages` 和 `journals` 文件夹的目录）\n"
    );
    stream.markdown("2. 点击下方按钮选择图谱文件夹\n\n");

    // 提供快速配置按钮
    stream.button({
      command: "logseq-chat.configureLogseq",
      title: "📂 选择图谱文件夹",
    });

    stream.button({
      command: "workbench.action.openSettings",
      arguments: ["logseqChat"],
      title: "打开设置",
    });

    return { metadata: { command: "config" } };
  }

  /**
   * 处理 /scan 命令 - 扫描 VS Code 存储的聊天会话并保存
   */
  async function handleScanCommand(
    stream: vscode.ChatResponseStream,
    customTitle?: string
  ): Promise<vscode.ChatResult> {
    stream.markdown("## 🔍 扫描聊天会话\n\n");
    stream.markdown("正在从 VS Code 存储中扫描聊天记录...\n\n");

    const result = await scanChatSessionFiles(true);

    if (result.diagnostics.length > 0) {
      stream.markdown("### 诊断信息:\n\n");
      for (const diag of result.diagnostics) {
        stream.markdown(`- ${diag}\n`);
      }
      stream.markdown("\n");
    }

    if (result.messages.length === 0) {
      stream.markdown("⚠️ 未找到可用的聊天会话。\n\n");
      stream.markdown("**可能的原因：**\n");
      stream.markdown("- 当前工作区没有 Copilot Chat 历史记录\n");
      stream.markdown("- 聊天记录已超过 30 天\n");
      stream.markdown("- VS Code 存储路径不在默认位置\n");
      return { metadata: { command: "scan", success: false } };
    }

    stream.markdown(`✅ 找到 **${result.messages.length}** 条消息\n\n`);

    const title = customTitle?.trim() || undefined;
    const success = await logseqService.sendToLogseqSimple(
      result.messages,
      title
    );

    if (success) {
      stream.markdown("✅ **保存成功！**\n\n");
      stream.markdown("聊天历史已保存到 Logseq 新页面。\n");
    } else {
      stream.markdown("❌ **保存失败**\n\n");
      stream.markdown(
        "请检查 Logseq 图谱路径是否配置正确。使用 `/config` 命令进行配置。\n"
      );
    }

    return { metadata: { command: "scan", success } };
  }

  /**
   * 处理 /sessions 命令 - 列出所有可用的聊天会话
   */
  async function handleSessionsCommand(
    stream: vscode.ChatResponseStream
  ): Promise<vscode.ChatResult> {
    stream.markdown("## 📋 聊天会话列表\n\n");
    stream.markdown("正在扫描可用的聊天会话...\n\n");

    const result = await listChatSessions();

    if (result.sessions.length === 0) {
      stream.markdown("⚠️ 未找到聊天会话。\n\n");
      if (result.diagnostics.length > 0) {
        stream.markdown("### 诊断信息:\n\n");
        for (const diag of result.diagnostics) {
          stream.markdown(`- ${diag}\n`);
        }
      }
      return { metadata: { command: "sessions", success: false } };
    }

    stream.markdown(`找到 **${result.sessions.length}** 个会话:\n\n`);
    stream.markdown("| 序号 | 日期 | 消息数 |\n");
    stream.markdown("| --- | --- | --- |\n");

    for (let i = 0; i < Math.min(result.sessions.length, 10); i++) {
      const session = result.sessions[i];
      stream.markdown(
        `| ${i + 1} | ${session.date} | ${session.messageCount} |\n`
      );
    }

    if (result.sessions.length > 10) {
      stream.markdown(`\n...还有 ${result.sessions.length - 10} 个会话\n`);
    }

    stream.markdown("\n使用 `/latest` 命令保存最新的会话。\n");

    return {
      metadata: {
        command: "sessions",
        success: true,
        sessionCount: result.sessions.length,
      },
    };
  }

  /**
   * 处理 /latest 命令 - 保存最新的聊天会话
   */
  async function handleLatestCommand(
    stream: vscode.ChatResponseStream,
    customTitle?: string
  ): Promise<vscode.ChatResult> {
    stream.markdown("## 📤 保存最新会话\n\n");
    stream.markdown("正在读取最新的聊天会话...\n\n");

    const result = await getLatestChatSession();

    if (result.diagnostics.length > 0) {
      stream.markdown("### 诊断信息:\n\n");
      for (const diag of result.diagnostics) {
        stream.markdown(`- ${diag}\n`);
      }
      stream.markdown("\n");
    }

    if (result.messages.length === 0) {
      stream.markdown("⚠️ 未找到可用的聊天消息。\n");
      return { metadata: { command: "latest", success: false } };
    }

    stream.markdown(`✅ 找到 **${result.messages.length}** 条消息\n\n`);

    // 预览前几条消息
    stream.markdown("### 消息预览:\n\n");
    for (let i = 0; i < Math.min(result.messages.length, 4); i++) {
      const msg = result.messages[i];
      const roleIcon = msg.role === "user" ? "👤" : "🤖";
      const preview =
        msg.content.length > 100
          ? msg.content.substring(0, 100) + "..."
          : msg.content;
      stream.markdown(`${roleIcon} ${preview}\n\n`);
    }

    if (result.messages.length > 4) {
      stream.markdown(`...还有 ${result.messages.length - 4} 条消息\n\n`);
    }

    const title = customTitle?.trim() || undefined;
    const success = await logseqService.sendToLogseqSimple(
      result.messages,
      title
    );

    if (success) {
      stream.markdown("✅ **保存成功！**\n\n");
      stream.markdown("最新会话已保存到 Logseq 新页面。\n");
    } else {
      stream.markdown("❌ **保存失败**\n\n");
      stream.markdown(
        "请检查 Logseq 图谱路径是否配置正确。使用 `/config` 命令进行配置。\n"
      );
    }

    return { metadata: { command: "latest", success } };
  }

  /**
   * 从 Chat 上下文中提取历史对话
   */
  function extractChatHistory(context: vscode.ChatContext): ChatMessage[] {
    const messages: ChatMessage[] = [];

    for (const turn of context.history) {
      if (turn instanceof vscode.ChatRequestTurn) {
        // 用户消息
        const references: string[] = [];

        // 提取引用信息
        if (turn.references && turn.references.length > 0) {
          for (const ref of turn.references) {
            if (typeof ref.value === "string") {
              references.push(ref.value);
            } else if (ref.value instanceof vscode.Uri) {
              references.push(ref.value.fsPath || ref.value.toString());
            } else if (
              ref.value &&
              typeof ref.value === "object" &&
              "uri" in ref.value
            ) {
              // Location 类型
              const loc = ref.value as vscode.Location;
              references.push(loc.uri.fsPath || loc.uri.toString());
            }
          }
        }

        // 构建用户消息内容
        let content = turn.prompt;

        // 如果有 participant（如 @workspace），添加到内容前
        if (turn.participant && turn.participant !== PARTICIPANT_ID) {
          content = `@${turn.participant.split(".").pop()} ${content}`;
        }

        // 如果有命令（如 /explain），添加到内容前
        if (turn.command) {
          content = `/${turn.command} ${content}`;
        }

        messages.push({
          role: "user",
          content: content,
          participant: turn.participant,
          command: turn.command,
          references: references.length > 0 ? references : undefined,
        });
      } else if (turn instanceof vscode.ChatResponseTurn) {
        // 助手回复 - 处理所有类型的响应部分
        let fullMessage = "";

        // 调试：打印响应的详细信息
        console.log(
          "[Logseq Chat] Response turn participant:",
          turn.participant
        );
        console.log("[Logseq Chat] Response turn command:", turn.command);
        console.log(
          "[Logseq Chat] Response parts count:",
          turn.response.length
        );

        for (const part of turn.response) {
          // 调试：打印每个 part 的类型
          console.log("[Logseq Chat] Part type:", part.constructor.name);

          if (part instanceof vscode.ChatResponseMarkdownPart) {
            // Markdown 内容
            fullMessage += part.value.value;
          } else if (part instanceof vscode.ChatResponseAnchorPart) {
            // 锚点链接（如文件链接）
            const title = part.title || "";
            if (part.value instanceof vscode.Uri) {
              fullMessage += `[${
                title || part.value.fsPath
              }](${part.value.toString()})`;
            } else if (part.value && "uri" in part.value) {
              // Location 类型
              const loc = part.value as vscode.Location;
              const range = loc.range;
              fullMessage += `[${title || loc.uri.fsPath}:${
                range.start.line + 1
              }](${loc.uri.toString()})`;
            }
          } else if (part instanceof vscode.ChatResponseFileTreePart) {
            // 文件树
            fullMessage += "\n**文件变更:**\n";
            fullMessage += formatFileTree(part.value, part.baseUri);
          } else if (part instanceof vscode.ChatResponseCommandButtonPart) {
            // 命令按钮
            fullMessage += `\n[按钮: ${part.value.title}]\n`;
          } else {
            // 未知类型 - 尝试获取其内容
            console.log(
              "[Logseq Chat] Unknown part:",
              JSON.stringify(part, null, 2)
            );
            try {
              // 尝试将未知类型转换为字符串
              const partAny = part as any;
              if (partAny.value) {
                if (typeof partAny.value === "string") {
                  fullMessage += partAny.value;
                } else if (partAny.value.value) {
                  fullMessage += partAny.value.value;
                }
              }
            } catch (e) {
              console.log("[Logseq Chat] Failed to extract unknown part:", e);
            }
          }
        }

        // 如果没有从 response 中提取到内容，尝试从 result 中获取
        if (!fullMessage && turn.result) {
          console.log(
            "[Logseq Chat] Response result:",
            JSON.stringify(turn.result, null, 2)
          );
        }

        if (fullMessage) {
          messages.push({
            role: "assistant",
            content: fullMessage,
            participant: turn.participant,
            command: turn.command,
          });
        } else {
          // 即使没有内容，也记录一条消息表示有响应
          console.log(
            "[Logseq Chat] Empty response from participant:",
            turn.participant
          );
          messages.push({
            role: "assistant",
            content: `[来自 ${
              turn.participant || "Copilot"
            } 的响应内容无法提取]`,
            participant: turn.participant,
            command: turn.command,
          });
        }
      }
    }

    return messages;
  }

  /**
   * 格式化文件树为 Markdown
   */
  function formatFileTree(
    trees: vscode.ChatResponseFileTree[],
    baseUri: vscode.Uri,
    indent: string = ""
  ): string {
    let result = "";
    for (const tree of trees) {
      const icon = tree.children ? "📁" : "📄";
      result += `${indent}- ${icon} ${tree.name}\n`;
      if (tree.children) {
        result += formatFileTree(tree.children, baseUri, indent + "  ");
      }
    }
    return result;
  }
}

/**
 * 配置 Logseq 图谱路径
 */
async function configureLogseq(): Promise<void> {
  const result = await vscode.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel: "选择 Logseq 图谱文件夹",
    title: "选择你的 Logseq 图谱根目录",
  });

  if (result && result.length > 0) {
    const selectedPath = result[0].fsPath;
    const config = vscode.workspace.getConfiguration("logseqChat");
    await config.update(
      "graphPath",
      selectedPath,
      vscode.ConfigurationTarget.Global
    );
    vscode.window.showInformationMessage(
      `Logseq 图谱路径已保存: ${selectedPath}`
    );
  }
}

export function deactivate() {}
