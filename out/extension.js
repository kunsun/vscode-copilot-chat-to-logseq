"use strict";
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
const vscode = require("vscode");
const fs = require("fs");
const path = require("path");
const os = require("os");
const util = require("util");
function _interopNamespaceDefault(e) {
  const n = Object.create(null, { [Symbol.toStringTag]: { value: "Module" } });
  if (e) {
    for (const k in e) {
      if (k !== "default") {
        const d = Object.getOwnPropertyDescriptor(e, k);
        Object.defineProperty(n, k, d.get ? d : {
          enumerable: true,
          get: () => e[k]
        });
      }
    }
  }
  n.default = e;
  return Object.freeze(n);
}
const vscode__namespace = /* @__PURE__ */ _interopNamespaceDefault(vscode);
const fs__namespace = /* @__PURE__ */ _interopNamespaceDefault(fs);
const path__namespace = /* @__PURE__ */ _interopNamespaceDefault(path);
const os__namespace = /* @__PURE__ */ _interopNamespaceDefault(os);
class LogseqService {
  config;
  constructor() {
    this.config = this.loadConfig();
  }
  loadConfig() {
    const config = vscode__namespace.workspace.getConfiguration("logseqChat");
    return {
      graphPath: config.get("graphPath") || ""
    };
  }
  refreshConfig() {
    this.config = this.loadConfig();
  }
  isConfigured() {
    return this.config.graphPath.length > 0 && fs__namespace.existsSync(this.config.graphPath);
  }
  getGraphPath() {
    return this.config.graphPath;
  }
  /**
   * 生成页面标题
   */
  generatePageTitle() {
    const now = /* @__PURE__ */ new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const timeStr = now.toTimeString().slice(0, 8).replace(/:/g, "-");
    return `Copilot-Chat___${dateStr}_${timeStr}`;
  }
  /**
   * 将标题转换为安全的文件名
   */
  sanitizeFileName(title) {
    return title.replace(/\//g, "___").replace(/[<>:"|?*\\]/g, "_").trim();
  }
  /**
   * 格式化对话内容为 Logseq Markdown 格式
   */
  formatMessagesForLogseq(messages, title) {
    const lines = [];
    lines.push(`title:: ${title}`);
    lines.push(`tags:: [[Copilot Chat]], [[AI Conversation]]`);
    lines.push(`created:: [[${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}]]`);
    lines.push("");
    for (const msg of messages) {
      let roleLabel;
      if (msg.role === "user") {
        roleLabel = "👤 **用户**";
      } else {
        const participantName = this.getParticipantDisplayName(msg.participant);
        roleLabel = `🤖 **${participantName}**`;
      }
      if (msg.command) {
        roleLabel += ` \`/${msg.command}\``;
      }
      lines.push(`- ${roleLabel}`);
      if (msg.references && msg.references.length > 0) {
        lines.push(`  - 📎 引用: ${msg.references.join(", ")}`);
      }
      const contentLines = msg.content.split("\n");
      for (const line of contentLines) {
        lines.push(`  ${line}`);
      }
      lines.push("");
    }
    return lines.join("\n");
  }
  /**
   * 获取参与者的显示名称
   */
  getParticipantDisplayName(participant) {
    if (!participant) {
      return "Copilot";
    }
    const participantNames = {
      "github.copilot": "Copilot",
      "github.copilot.workspace": "Workspace Agent",
      "github.copilot.vscode": "VS Code Agent",
      "github.copilot.terminal": "Terminal Agent",
      "github.copilot.notebook": "Notebook Agent"
    };
    if (participantNames[participant]) {
      return participantNames[participant];
    }
    const parts = participant.split(".");
    if (parts.length >= 2) {
      const name = parts[parts.length - 1];
      return name.charAt(0).toUpperCase() + name.slice(1) + " Agent";
    }
    return participant;
  }
  /**
   * 保存对话到本地 Logseq 页面文件
   */
  async saveToLogseq(messages, customTitle) {
    this.refreshConfig();
    if (!this.isConfigured()) {
      vscode__namespace.window.showErrorMessage(
        "请先配置 Logseq 图谱路径。使用 /config 命令或在设置中配置 logseqChat.graphPath"
      );
      return false;
    }
    try {
      const pageTitle = customTitle?.trim() || this.generatePageTitle();
      const fileName = this.sanitizeFileName(pageTitle) + ".md";
      const pagesDir = path__namespace.join(this.config.graphPath, "pages");
      if (!fs__namespace.existsSync(pagesDir)) {
        fs__namespace.mkdirSync(pagesDir, { recursive: true });
      }
      const filePath = path__namespace.join(pagesDir, fileName);
      if (fs__namespace.existsSync(filePath)) {
        const overwrite = await vscode__namespace.window.showWarningMessage(
          `页面 "${pageTitle}" 已存在，是否覆盖？`,
          "覆盖",
          "取消"
        );
        if (overwrite !== "覆盖") {
          return false;
        }
      }
      const content = this.formatMessagesForLogseq(messages, pageTitle);
      fs__namespace.writeFileSync(filePath, content, "utf-8");
      vscode__namespace.window.showInformationMessage(
        `✅ 对话已保存到 Logseq: ${pageTitle}`
      );
      return true;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      vscode__namespace.window.showErrorMessage(`保存到 Logseq 失败: ${errorMessage}`);
      return false;
    }
  }
  /**
   * 简单保存方法（兼容旧接口）
   */
  async sendToLogseqSimple(messages, title) {
    return this.saveToLogseq(messages, title);
  }
  /**
   * 测试 Logseq 配置是否正确
   */
  async testConnection() {
    this.refreshConfig();
    if (!this.config.graphPath) {
      return { success: false, error: "Logseq 图谱路径未配置" };
    }
    if (!fs__namespace.existsSync(this.config.graphPath)) {
      return { success: false, error: `路径不存在: ${this.config.graphPath}` };
    }
    const pagesDir = path__namespace.join(this.config.graphPath, "pages");
    const journalsDir = path__namespace.join(this.config.graphPath, "journals");
    const logseqDir = path__namespace.join(this.config.graphPath, "logseq");
    if (!fs__namespace.existsSync(pagesDir) && !fs__namespace.existsSync(journalsDir) && !fs__namespace.existsSync(logseqDir)) {
      return {
        success: false,
        error: "该路径似乎不是有效的 Logseq 图谱（未找到 pages/journals/logseq 文件夹）"
      };
    }
    const graphName = path__namespace.basename(this.config.graphPath);
    return { success: true, graphName };
  }
  /**
   * 选择 Logseq 图谱路径
   */
  async selectGraphPath() {
    const result = await vscode__namespace.window.showOpenDialog({
      canSelectFiles: false,
      canSelectFolders: true,
      canSelectMany: false,
      openLabel: "选择 Logseq 图谱文件夹",
      title: "选择你的 Logseq 图谱根目录"
    });
    if (result && result.length > 0) {
      const selectedPath = result[0].fsPath;
      const config = vscode__namespace.workspace.getConfiguration("logseqChat");
      await config.update(
        "graphPath",
        selectedPath,
        vscode__namespace.ConfigurationTarget.Global
      );
      this.refreshConfig();
      return selectedPath;
    }
    return void 0;
  }
}
const readFile = util.promisify(fs__namespace.readFile);
function cleanText(text) {
  if (!text) return "";
  return text.replace(/```[\w]*\n?/g, "").replace(/`([^`]+)`/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1").replace(/\n{3,}/g, "\n\n").replace(/^\s+|\s+$/g, "");
}
function getVSCodeStoragePath() {
  const platform = os__namespace.platform();
  const homedir = os__namespace.homedir();
  switch (platform) {
    case "win32":
      return path__namespace.join(
        homedir,
        "AppData",
        "Roaming",
        "Code",
        "User",
        "workspaceStorage"
      );
    case "darwin":
      return path__namespace.join(
        homedir,
        "Library",
        "Application Support",
        "Code",
        "User",
        "workspaceStorage"
      );
    default:
      return path__namespace.join(homedir, ".config", "Code", "User", "workspaceStorage");
  }
}
async function getCurrentWorkspaceHash() {
  const diagnostics = [];
  const folders = vscode__namespace.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    diagnostics.push("No workspace folder is currently open");
    return { hash: null, diagnostics };
  }
  const workspacePath = folders[0].uri.fsPath;
  diagnostics.push(`Current workspace: ${workspacePath}`);
  const workspaceStoragePath = getVSCodeStoragePath();
  diagnostics.push(`Checking VS Code storage: ${workspaceStoragePath}`);
  if (!fs__namespace.existsSync(workspaceStoragePath)) {
    diagnostics.push("VS Code workspace storage directory not found");
    return { hash: null, diagnostics };
  }
  const workspaceDirs = fs__namespace.readdirSync(workspaceStoragePath);
  diagnostics.push(`Found ${workspaceDirs.length} workspace directories`);
  let candidatesWithChat = 0;
  for (const workspaceDir of workspaceDirs) {
    const chatSessionsPath = path__namespace.join(
      workspaceStoragePath,
      workspaceDir,
      "chatSessions"
    );
    if (fs__namespace.existsSync(chatSessionsPath)) {
      candidatesWithChat++;
      const sessionFiles = fs__namespace.readdirSync(chatSessionsPath).filter((f) => f.endsWith(".json"));
      if (sessionFiles.length > 0) {
        let mostRecentTime = 0;
        for (const file of sessionFiles) {
          const stat = fs__namespace.statSync(path__namespace.join(chatSessionsPath, file));
          if (stat.mtime.getTime() > mostRecentTime) {
            mostRecentTime = stat.mtime.getTime();
          }
        }
        const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1e3;
        if (mostRecentTime > thirtyDaysAgo) {
          diagnostics.push(
            `Found matching workspace with ${sessionFiles.length} chat sessions`
          );
          return { hash: workspaceDir, diagnostics };
        }
      }
    }
  }
  diagnostics.push(
    `Found ${candidatesWithChat} directories with chat sessions, but none recent`
  );
  return { hash: null, diagnostics };
}
async function scanAllChatSessionFiles() {
  const diagnostics = [];
  const sessions = [];
  const workspaceStoragePath = getVSCodeStoragePath();
  diagnostics.push(`Scanning VS Code storage: ${workspaceStoragePath}`);
  if (!fs__namespace.existsSync(workspaceStoragePath)) {
    diagnostics.push("VS Code workspace storage directory not found");
    return { sessions, diagnostics };
  }
  const workspaceDirs = fs__namespace.readdirSync(workspaceStoragePath);
  for (const workspaceDir of workspaceDirs) {
    const chatSessionsPath = path__namespace.join(
      workspaceStoragePath,
      workspaceDir,
      "chatSessions"
    );
    if (fs__namespace.existsSync(chatSessionsPath)) {
      const sessionFiles = fs__namespace.readdirSync(chatSessionsPath).filter((f) => f.endsWith(".json"));
      if (sessionFiles.length > 0) {
        sessions.push({
          workspaceDir,
          chatSessionsPath,
          sessionFiles
        });
      }
    }
  }
  diagnostics.push(`Found ${sessions.length} workspaces with chat sessions`);
  return { sessions, diagnostics };
}
async function scanChatSessionFiles(onlyCurrentWorkspace = true) {
  const allEntries = [];
  const allMessages = [];
  const diagnostics = [];
  let sessionsToScan = [];
  if (onlyCurrentWorkspace) {
    const workspaceResult = await getCurrentWorkspaceHash();
    if (!workspaceResult.hash) {
      diagnostics.push(...workspaceResult.diagnostics);
      return { messages: allMessages, entries: allEntries, diagnostics };
    }
    const currentWorkspaceHash = workspaceResult.hash;
    diagnostics.push(...workspaceResult.diagnostics);
    const workspaceStoragePath = getVSCodeStoragePath();
    const chatSessionsPath = path__namespace.join(
      workspaceStoragePath,
      currentWorkspaceHash,
      "chatSessions"
    );
    if (fs__namespace.existsSync(chatSessionsPath)) {
      const sessionFiles = fs__namespace.readdirSync(chatSessionsPath).filter((f) => f.endsWith(".json"));
      sessionsToScan.push({
        workspaceDir: currentWorkspaceHash,
        chatSessionsPath,
        sessionFiles
      });
    }
  } else {
    const result = await scanAllChatSessionFiles();
    sessionsToScan = result.sessions;
    diagnostics.push(...result.diagnostics);
  }
  for (const {
    workspaceDir,
    chatSessionsPath,
    sessionFiles
  } of sessionsToScan) {
    diagnostics.push(`Looking for chat sessions in: ${chatSessionsPath}`);
    diagnostics.push(`Found ${sessionFiles.length} JSON session files`);
    for (const sessionFile of sessionFiles) {
      try {
        const filePath = path__namespace.join(chatSessionsPath, sessionFile);
        const content = await readFile(filePath, "utf8");
        const chatSession = JSON.parse(content);
        if (chatSession.requests && chatSession.requests.length > 0) {
          for (let i = 0; i < chatSession.requests.length; i++) {
            const request = chatSession.requests[i];
            if (request.message && request.message.text) {
              const userMessage = cleanText(request.message.text);
              let copilotResponse = "No response";
              if (request.response && Array.isArray(request.response)) {
                const responseParts = [];
                for (const responsePart of request.response) {
                  if (responsePart && responsePart.value && typeof responsePart.value === "string") {
                    responseParts.push(cleanText(responsePart.value));
                  }
                }
                if (responseParts.length > 0) {
                  copilotResponse = responseParts.join(" ").trim();
                }
              }
              if (userMessage.length > 10 && copilotResponse.length > 10) {
                allEntries.push({
                  key: `conversation-${i + 1}`,
                  content: {
                    session: chatSession.sessionId.substring(0, 8),
                    date: new Date(
                      chatSession.creationDate
                    ).toLocaleDateString(),
                    human: userMessage,
                    copilot: copilotResponse
                  },
                  workspace: workspaceDir,
                  type: "conversation"
                });
                allMessages.push({
                  role: "user",
                  content: userMessage
                });
                allMessages.push({
                  role: "assistant",
                  content: copilotResponse
                });
              }
            }
          }
        }
      } catch (error) {
        diagnostics.push(`Error reading session file ${sessionFile}: ${error}`);
      }
    }
  }
  const conversationCount = allEntries.length;
  diagnostics.push(
    `Processed files and found ${conversationCount} valid conversations`
  );
  return { messages: allMessages, entries: allEntries, diagnostics };
}
async function getLatestChatSession() {
  const diagnostics = [];
  const messages = [];
  const workspaceResult = await getCurrentWorkspaceHash();
  if (!workspaceResult.hash) {
    diagnostics.push(...workspaceResult.diagnostics);
    return { messages, diagnostics };
  }
  diagnostics.push(...workspaceResult.diagnostics);
  const workspaceStoragePath = getVSCodeStoragePath();
  const chatSessionsPath = path__namespace.join(
    workspaceStoragePath,
    workspaceResult.hash,
    "chatSessions"
  );
  if (!fs__namespace.existsSync(chatSessionsPath)) {
    diagnostics.push("Chat sessions directory does not exist");
    return { messages, diagnostics };
  }
  const sessionFiles = fs__namespace.readdirSync(chatSessionsPath).filter((f) => f.endsWith(".json"));
  if (sessionFiles.length === 0) {
    diagnostics.push("No session files found");
    return { messages, diagnostics };
  }
  let latestFile = "";
  let latestTime = 0;
  for (const file of sessionFiles) {
    const stat = fs__namespace.statSync(path__namespace.join(chatSessionsPath, file));
    if (stat.mtime.getTime() > latestTime) {
      latestTime = stat.mtime.getTime();
      latestFile = file;
    }
  }
  if (!latestFile) {
    diagnostics.push("Could not determine latest session file");
    return { messages, diagnostics };
  }
  diagnostics.push(`Reading latest session: ${latestFile}`);
  try {
    const filePath = path__namespace.join(chatSessionsPath, latestFile);
    const content = await readFile(filePath, "utf8");
    const chatSession = JSON.parse(content);
    if (chatSession.requests && chatSession.requests.length > 0) {
      for (const request of chatSession.requests) {
        if (request.message && request.message.text) {
          messages.push({
            role: "user",
            content: request.message.text
          });
          if (request.response && Array.isArray(request.response)) {
            const responseParts = [];
            for (const responsePart of request.response) {
              if (responsePart && responsePart.value && typeof responsePart.value === "string") {
                responseParts.push(responsePart.value);
              }
            }
            if (responseParts.length > 0) {
              messages.push({
                role: "assistant",
                content: responseParts.join("\n")
              });
            }
          }
        }
      }
    }
    diagnostics.push(
      `Extracted ${messages.length} messages from latest session`
    );
  } catch (error) {
    diagnostics.push(`Error reading latest session: ${error}`);
  }
  return { messages, diagnostics };
}
async function listChatSessions() {
  const diagnostics = [];
  const sessions = [];
  const workspaceResult = await getCurrentWorkspaceHash();
  if (!workspaceResult.hash) {
    diagnostics.push(...workspaceResult.diagnostics);
    return { sessions, diagnostics };
  }
  diagnostics.push(...workspaceResult.diagnostics);
  const workspaceStoragePath = getVSCodeStoragePath();
  const chatSessionsPath = path__namespace.join(
    workspaceStoragePath,
    workspaceResult.hash,
    "chatSessions"
  );
  if (!fs__namespace.existsSync(chatSessionsPath)) {
    diagnostics.push("Chat sessions directory does not exist");
    return { sessions, diagnostics };
  }
  const sessionFiles = fs__namespace.readdirSync(chatSessionsPath).filter((f) => f.endsWith(".json"));
  for (const file of sessionFiles) {
    try {
      const filePath = path__namespace.join(chatSessionsPath, file);
      const content = await readFile(filePath, "utf8");
      const chatSession = JSON.parse(content);
      sessions.push({
        id: chatSession.sessionId,
        date: new Date(chatSession.creationDate).toLocaleString(),
        messageCount: chatSession.requests?.length || 0,
        filePath
      });
    } catch (error) {
      diagnostics.push(`Error reading ${file}: ${error}`);
    }
  }
  sessions.sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
  return { sessions, diagnostics };
}
const PARTICIPANT_ID = "logseq-chat.logseq";
function activate(context) {
  const logseqService = new LogseqService();
  const chatParticipant = vscode__namespace.chat.createChatParticipant(
    PARTICIPANT_ID,
    handleChatRequest
  );
  chatParticipant.iconPath = vscode__namespace.Uri.joinPath(
    context.extensionUri,
    "icon.svg"
  );
  const sendToLogseqCommand = vscode__namespace.commands.registerCommand(
    "logseq-chat.sendToLogseq",
    async () => {
      vscode__namespace.window.showInformationMessage(
        "请在 Copilot Chat 中使用 @logseq /save 命令来保存对话"
      );
    }
  );
  const configureCommand = vscode__namespace.commands.registerCommand(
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
  async function handleChatRequest(request, context2, stream, token) {
    console.log("[Logseq Chat] Request command:", request.command);
    console.log("[Logseq Chat] Request prompt:", request.prompt);
    const messages = extractChatHistory(context2);
    const promptLower = request.prompt?.toLowerCase().trim() || "";
    const textCommand = promptLower.split(/\s+/)[0];
    let actualCommand = request.command;
    let commandArg = request.prompt;
    if (!actualCommand && textCommand) {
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
    if (!actualCommand && request.prompt) {
      messages.push({
        role: "user",
        content: request.prompt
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
  async function handlePreviewCommand(messages, stream) {
    stream.markdown("## 👁️ 对话预览\n\n");
    if (messages.length === 0) {
      stream.markdown("⚠️ 当前没有对话内容可预览。\n");
      return { metadata: { command: "preview", success: false } };
    }
    stream.markdown(`共 **${messages.length}** 条消息

`);
    stream.markdown("---\n\n");
    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      const roleIcon = msg.role === "user" ? "👤" : "🤖";
      const roleLabel = msg.role === "user" ? "用户" : "Copilot";
      stream.markdown(
        `### ${roleIcon} ${roleLabel} (${i + 1}/${messages.length})

`
      );
      const content = msg.content.length > 500 ? msg.content.substring(0, 500) + "...(已截断)" : msg.content;
      stream.markdown(content + "\n\n");
      stream.markdown("---\n\n");
    }
    stream.markdown("\n使用 `/save` 命令保存此对话到 Logseq。\n");
    return {
      metadata: {
        command: "preview",
        success: true,
        messageCount: messages.length
      }
    };
  }
  async function handleTestCommand(stream) {
    stream.markdown("## 🔌 测试 Logseq 连接\n\n");
    const testResult = await logseqService.testConnection();
    if (testResult.success) {
      stream.markdown("✅ **连接成功！**\n\n");
      if (testResult.graphName) {
        stream.markdown(`当前图谱: **${testResult.graphName}**
`);
      }
      stream.markdown("\n你可以使用 `/save` 命令保存对话了。\n");
    } else {
      stream.markdown("❌ **连接失败**\n\n");
      stream.markdown(`错误信息: ${testResult.error}

`);
      stream.markdown("### 请检查:\n\n");
      stream.markdown("1. Logseq 是否正在运行？\n");
      stream.markdown("2. HTTP API 是否已启用？\n");
      stream.markdown("3. API Token 是否正确？\n");
      stream.markdown("4. API Host 地址是否正确？\n\n");
      stream.button({
        command: "workbench.action.openSettings",
        arguments: ["logseqChat"],
        title: "检查设置"
      });
    }
    return { metadata: { command: "test", success: testResult.success } };
  }
  async function tryCopyChat() {
    try {
      const originalClipboard = await vscode__namespace.env.clipboard.readText();
      await vscode__namespace.commands.executeCommand("workbench.action.chat.copyAll");
      await new Promise((resolve) => setTimeout(resolve, 100));
      const copiedContent = await vscode__namespace.env.clipboard.readText();
      if (originalClipboard !== copiedContent) {
        await vscode__namespace.env.clipboard.writeText(originalClipboard);
        return copiedContent;
      }
    } catch (error) {
      console.log("[Logseq Chat] Copy chat failed:", error);
    }
    return null;
  }
  function parseCopiedContent(content) {
    const messages = [];
    const lines = content.split("\n");
    let currentRole = null;
    let currentContent = [];
    for (const line of lines) {
      if (line.startsWith("> ") || line.match(/^(User|You|用户):/i)) {
        if (currentRole && currentContent.length > 0) {
          messages.push({
            role: currentRole,
            content: currentContent.join("\n").trim()
          });
        }
        currentRole = "user";
        currentContent = [line.replace(/^(> |User:|You:|用户:)/i, "")];
      } else if (line.match(
        /^(Copilot|Assistant|GitHub Copilot|Workspace|@\w+|AI|助手):/i
      )) {
        if (currentRole && currentContent.length > 0) {
          messages.push({
            role: currentRole,
            content: currentContent.join("\n").trim()
          });
        }
        currentRole = "assistant";
        currentContent = [
          line.replace(
            /^(Copilot|Assistant|GitHub Copilot|Workspace|@\w+|AI|助手):/i,
            ""
          )
        ];
      } else if (currentRole) {
        currentContent.push(line);
      }
    }
    if (currentRole && currentContent.length > 0) {
      messages.push({
        role: currentRole,
        content: currentContent.join("\n").trim()
      });
    }
    return messages;
  }
  async function handleSaveCommand(messages, stream, customTitle) {
    stream.markdown("📤 正在收集对话内容...\n\n");
    const hasEmptyResponses = messages.some(
      (m) => m.role === "assistant" && m.content.includes("响应内容无法提取")
    );
    let finalMessages = messages;
    if (hasEmptyResponses || messages.length === 0) {
      stream.markdown(
        "⚠️ 检测到部分对话内容无法直接获取，尝试使用备用方法...\n\n"
      );
      const copiedContent = await tryCopyChat();
      if (copiedContent) {
        const parsedMessages = parseCopiedContent(copiedContent);
        if (parsedMessages.length > 0) {
          stream.markdown(
            `✅ 通过复制功能获取到 ${parsedMessages.length} 条消息

`
          );
          if (parsedMessages.length >= messages.filter((m) => !m.content.includes("响应内容无法提取")).length) {
            finalMessages = parsedMessages;
          }
        }
      } else {
        stream.markdown(
          "📝 备用方法未能获取更多内容，将使用已获取的内容保存\n\n"
        );
      }
    }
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
    stream.markdown(`找到 **${finalMessages.length}** 条对话记录

`);
    const title = customTitle?.trim() || void 0;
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
  async function handleSaveClipCommand(stream, customTitle) {
    stream.markdown("📋 正在读取剪贴板内容...\n\n");
    try {
      const clipboardContent = await vscode__namespace.env.clipboard.readText();
      if (!clipboardContent || clipboardContent.trim().length === 0) {
        stream.markdown("⚠️ 剪贴板为空。\n\n");
        stream.markdown("**使用方法：**\n");
        stream.markdown('1. 在 Copilot Chat 中右键点击 → 选择 "Copy All"\n');
        stream.markdown("2. 或使用快捷键复制聊天内容\n");
        stream.markdown("3. 然后再次运行 `/saveclip` 命令\n");
        return { metadata: { command: "saveclip", success: false } };
      }
      const messages = parseCopiedContent(clipboardContent);
      if (messages.length === 0) {
        stream.markdown("📝 无法识别对话格式，将作为原始内容保存...\n\n");
        const rawMessages = [
          {
            role: "assistant",
            content: clipboardContent
          }
        ];
        const title2 = customTitle?.trim() || "剪贴板内容";
        const success2 = await logseqService.sendToLogseqSimple(
          rawMessages,
          title2
        );
        if (success2) {
          stream.markdown("✅ **保存成功！**\n\n");
          stream.markdown("剪贴板内容已保存到 Logseq。\n");
        } else {
          stream.markdown("❌ **保存失败**\n\n");
        }
        return { metadata: { command: "saveclip", success: success2 } };
      }
      stream.markdown(`✅ 从剪贴板解析到 **${messages.length}** 条消息

`);
      const title = customTitle?.trim() || void 0;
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
      stream.markdown(`错误: ${error}
`);
      return { metadata: { command: "saveclip", success: false } };
    }
  }
  async function handleConfigCommand(stream) {
    stream.markdown("## ⚙️ Logseq 图谱配置\n\n");
    const config = vscode__namespace.workspace.getConfiguration("logseqChat");
    const currentPath = config.get("graphPath") || "";
    stream.markdown("### 当前配置状态:\n\n");
    stream.markdown(
      `- 图谱路径: ${currentPath ? `\`${currentPath}\`` : "❌ 未配置"}

`
    );
    stream.markdown("### 配置步骤:\n\n");
    stream.markdown(
      "1. 找到你的 Logseq 图谱文件夹（包含 `pages` 和 `journals` 文件夹的目录）\n"
    );
    stream.markdown("2. 点击下方按钮选择图谱文件夹\n\n");
    stream.button({
      command: "logseq-chat.configureLogseq",
      title: "📂 选择图谱文件夹"
    });
    stream.button({
      command: "workbench.action.openSettings",
      arguments: ["logseqChat"],
      title: "打开设置"
    });
    return { metadata: { command: "config" } };
  }
  async function handleScanCommand(stream, customTitle) {
    stream.markdown("## 🔍 扫描聊天会话\n\n");
    stream.markdown("正在从 VS Code 存储中扫描聊天记录...\n\n");
    const result = await scanChatSessionFiles(true);
    if (result.diagnostics.length > 0) {
      stream.markdown("### 诊断信息:\n\n");
      for (const diag of result.diagnostics) {
        stream.markdown(`- ${diag}
`);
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
    stream.markdown(`✅ 找到 **${result.messages.length}** 条消息

`);
    const title = customTitle?.trim() || void 0;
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
  async function handleSessionsCommand(stream) {
    stream.markdown("## 📋 聊天会话列表\n\n");
    stream.markdown("正在扫描可用的聊天会话...\n\n");
    const result = await listChatSessions();
    if (result.sessions.length === 0) {
      stream.markdown("⚠️ 未找到聊天会话。\n\n");
      if (result.diagnostics.length > 0) {
        stream.markdown("### 诊断信息:\n\n");
        for (const diag of result.diagnostics) {
          stream.markdown(`- ${diag}
`);
        }
      }
      return { metadata: { command: "sessions", success: false } };
    }
    stream.markdown(`找到 **${result.sessions.length}** 个会话:

`);
    stream.markdown("| 序号 | 日期 | 消息数 |\n");
    stream.markdown("| --- | --- | --- |\n");
    for (let i = 0; i < Math.min(result.sessions.length, 10); i++) {
      const session = result.sessions[i];
      stream.markdown(
        `| ${i + 1} | ${session.date} | ${session.messageCount} |
`
      );
    }
    if (result.sessions.length > 10) {
      stream.markdown(`
...还有 ${result.sessions.length - 10} 个会话
`);
    }
    stream.markdown("\n使用 `/latest` 命令保存最新的会话。\n");
    return {
      metadata: {
        command: "sessions",
        success: true,
        sessionCount: result.sessions.length
      }
    };
  }
  async function handleLatestCommand(stream, customTitle) {
    stream.markdown("## 📤 保存最新会话\n\n");
    stream.markdown("正在读取最新的聊天会话...\n\n");
    const result = await getLatestChatSession();
    if (result.diagnostics.length > 0) {
      stream.markdown("### 诊断信息:\n\n");
      for (const diag of result.diagnostics) {
        stream.markdown(`- ${diag}
`);
      }
      stream.markdown("\n");
    }
    if (result.messages.length === 0) {
      stream.markdown("⚠️ 未找到可用的聊天消息。\n");
      return { metadata: { command: "latest", success: false } };
    }
    stream.markdown(`✅ 找到 **${result.messages.length}** 条消息

`);
    stream.markdown("### 消息预览:\n\n");
    for (let i = 0; i < Math.min(result.messages.length, 4); i++) {
      const msg = result.messages[i];
      const roleIcon = msg.role === "user" ? "👤" : "🤖";
      const preview = msg.content.length > 100 ? msg.content.substring(0, 100) + "..." : msg.content;
      stream.markdown(`${roleIcon} ${preview}

`);
    }
    if (result.messages.length > 4) {
      stream.markdown(`...还有 ${result.messages.length - 4} 条消息

`);
    }
    const title = customTitle?.trim() || void 0;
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
  function extractChatHistory(context2) {
    const messages = [];
    for (const turn of context2.history) {
      if (turn instanceof vscode__namespace.ChatRequestTurn) {
        const references = [];
        if (turn.references && turn.references.length > 0) {
          for (const ref of turn.references) {
            if (typeof ref.value === "string") {
              references.push(ref.value);
            } else if (ref.value instanceof vscode__namespace.Uri) {
              references.push(ref.value.fsPath || ref.value.toString());
            } else if (ref.value && typeof ref.value === "object" && "uri" in ref.value) {
              const loc = ref.value;
              references.push(loc.uri.fsPath || loc.uri.toString());
            }
          }
        }
        let content = turn.prompt;
        if (turn.participant && turn.participant !== PARTICIPANT_ID) {
          content = `@${turn.participant.split(".").pop()} ${content}`;
        }
        if (turn.command) {
          content = `/${turn.command} ${content}`;
        }
        messages.push({
          role: "user",
          content,
          participant: turn.participant,
          command: turn.command,
          references: references.length > 0 ? references : void 0
        });
      } else if (turn instanceof vscode__namespace.ChatResponseTurn) {
        let fullMessage = "";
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
          console.log("[Logseq Chat] Part type:", part.constructor.name);
          if (part instanceof vscode__namespace.ChatResponseMarkdownPart) {
            fullMessage += part.value.value;
          } else if (part instanceof vscode__namespace.ChatResponseAnchorPart) {
            const title = part.title || "";
            if (part.value instanceof vscode__namespace.Uri) {
              fullMessage += `[${title || part.value.fsPath}](${part.value.toString()})`;
            } else if (part.value && "uri" in part.value) {
              const loc = part.value;
              const range = loc.range;
              fullMessage += `[${title || loc.uri.fsPath}:${range.start.line + 1}](${loc.uri.toString()})`;
            }
          } else if (part instanceof vscode__namespace.ChatResponseFileTreePart) {
            fullMessage += "\n**文件变更:**\n";
            fullMessage += formatFileTree(part.value, part.baseUri);
          } else if (part instanceof vscode__namespace.ChatResponseCommandButtonPart) {
            fullMessage += `
[按钮: ${part.value.title}]
`;
          } else {
            console.log(
              "[Logseq Chat] Unknown part:",
              JSON.stringify(part, null, 2)
            );
            try {
              const partAny = part;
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
            command: turn.command
          });
        } else {
          console.log(
            "[Logseq Chat] Empty response from participant:",
            turn.participant
          );
          messages.push({
            role: "assistant",
            content: `[来自 ${turn.participant || "Copilot"} 的响应内容无法提取]`,
            participant: turn.participant,
            command: turn.command
          });
        }
      }
    }
    return messages;
  }
  function formatFileTree(trees, baseUri, indent = "") {
    let result = "";
    for (const tree of trees) {
      const icon = tree.children ? "📁" : "📄";
      result += `${indent}- ${icon} ${tree.name}
`;
      if (tree.children) {
        result += formatFileTree(tree.children, baseUri, indent + "  ");
      }
    }
    return result;
  }
}
async function configureLogseq() {
  const result = await vscode__namespace.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel: "选择 Logseq 图谱文件夹",
    title: "选择你的 Logseq 图谱根目录"
  });
  if (result && result.length > 0) {
    const selectedPath = result[0].fsPath;
    const config = vscode__namespace.workspace.getConfiguration("logseqChat");
    await config.update(
      "graphPath",
      selectedPath,
      vscode__namespace.ConfigurationTarget.Global
    );
    vscode__namespace.window.showInformationMessage(
      `Logseq 图谱路径已保存: ${selectedPath}`
    );
  }
}
function deactivate() {
}
exports.activate = activate;
exports.deactivate = deactivate;
//# sourceMappingURL=extension.js.map
