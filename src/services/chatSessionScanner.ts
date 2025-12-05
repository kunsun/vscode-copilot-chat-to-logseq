/**
 * Chat Session Scanner
 * 参考 vscode-copilot-exporter 的方式，从 VS Code 存储的聊天会话文件中读取对话历史
 */
import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { promisify } from "util";
import { ChatMessage } from "./logseqService";

const readFile = promisify(fs.readFile);

export interface CopilotEntry {
  key: string;
  content: {
    session: string;
    date: string;
    human: string;
    copilot: string;
  };
  timestamp?: string;
  workspace?: string;
  type?: string;
}

export interface ChatSession {
  sessionId: string;
  creationDate: number;
  requests: ChatSessionRequest[];
}

export interface ChatSessionRequest {
  message?: {
    text: string;
  };
  response?: Array<{
    value?: string;
  }>;
}

export interface ScanResult {
  messages: ChatMessage[];
  entries: CopilotEntry[];
  diagnostics: string[];
}

/**
 * 清理文本，移除 Markdown 格式
 */
function cleanText(text: string): string {
  if (!text) return "";

  return (
    text
      // Remove code block markers
      .replace(/```[\w]*\n?/g, "")
      // Remove inline code backticks
      .replace(/`([^`]+)`/g, "$1")
      // Remove bold markdown
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      // Remove italic markdown
      .replace(/\*([^*]+)\*/g, "$1")
      // Collapse multiple newlines
      .replace(/\n{3,}/g, "\n\n")
      // Trim whitespace
      .replace(/^\s+|\s+$/g, "")
  );
}

/**
 * 获取 VS Code 存储路径（跨平台支持）
 */
function getVSCodeStoragePath(): string {
  const platform = os.platform();
  const homedir = os.homedir();

  switch (platform) {
    case "win32":
      return path.join(
        homedir,
        "AppData",
        "Roaming",
        "Code",
        "User",
        "workspaceStorage"
      );
    case "darwin":
      return path.join(
        homedir,
        "Library",
        "Application Support",
        "Code",
        "User",
        "workspaceStorage"
      );
    default: // Linux and others
      return path.join(homedir, ".config", "Code", "User", "workspaceStorage");
  }
}

/**
 * 获取当前工作区的 hash 目录
 */
async function getCurrentWorkspaceHash(): Promise<{
  hash: string | null;
  diagnostics: string[];
}> {
  const diagnostics: string[] = [];
  const folders = vscode.workspace.workspaceFolders;

  if (!folders || folders.length === 0) {
    diagnostics.push("No workspace folder is currently open");
    return { hash: null, diagnostics };
  }

  const workspacePath = folders[0].uri.fsPath;
  diagnostics.push(`Current workspace: ${workspacePath}`);

  // Find the matching workspace storage directory
  const workspaceStoragePath = getVSCodeStoragePath();
  diagnostics.push(`Checking VS Code storage: ${workspaceStoragePath}`);

  if (!fs.existsSync(workspaceStoragePath)) {
    diagnostics.push("VS Code workspace storage directory not found");
    return { hash: null, diagnostics };
  }

  const workspaceDirs = fs.readdirSync(workspaceStoragePath);
  diagnostics.push(`Found ${workspaceDirs.length} workspace directories`);

  // Look for directories that might correspond to current workspace
  let candidatesWithChat = 0;
  for (const workspaceDir of workspaceDirs) {
    const chatSessionsPath = path.join(
      workspaceStoragePath,
      workspaceDir,
      "chatSessions"
    );
    if (fs.existsSync(chatSessionsPath)) {
      candidatesWithChat++;
      const sessionFiles = fs
        .readdirSync(chatSessionsPath)
        .filter((f) => f.endsWith(".json"));
      if (sessionFiles.length > 0) {
        // Check the most recent file modification time
        let mostRecentTime = 0;
        for (const file of sessionFiles) {
          const stat = fs.statSync(path.join(chatSessionsPath, file));
          if (stat.mtime.getTime() > mostRecentTime) {
            mostRecentTime = stat.mtime.getTime();
          }
        }

        // If recent activity (within last 30 days), this might be our workspace
        const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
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

/**
 * 扫描所有工作区的聊天会话文件
 */
async function scanAllChatSessionFiles(): Promise<{
  sessions: Array<{
    workspaceDir: string;
    chatSessionsPath: string;
    sessionFiles: string[];
  }>;
  diagnostics: string[];
}> {
  const diagnostics: string[] = [];
  const sessions: Array<{
    workspaceDir: string;
    chatSessionsPath: string;
    sessionFiles: string[];
  }> = [];

  const workspaceStoragePath = getVSCodeStoragePath();
  diagnostics.push(`Scanning VS Code storage: ${workspaceStoragePath}`);

  if (!fs.existsSync(workspaceStoragePath)) {
    diagnostics.push("VS Code workspace storage directory not found");
    return { sessions, diagnostics };
  }

  const workspaceDirs = fs.readdirSync(workspaceStoragePath);

  for (const workspaceDir of workspaceDirs) {
    const chatSessionsPath = path.join(
      workspaceStoragePath,
      workspaceDir,
      "chatSessions"
    );
    if (fs.existsSync(chatSessionsPath)) {
      const sessionFiles = fs
        .readdirSync(chatSessionsPath)
        .filter((f) => f.endsWith(".json"));
      if (sessionFiles.length > 0) {
        sessions.push({
          workspaceDir,
          chatSessionsPath,
          sessionFiles,
        });
      }
    }
  }

  diagnostics.push(`Found ${sessions.length} workspaces with chat sessions`);
  return { sessions, diagnostics };
}

/**
 * 扫描并解析聊天会话文件
 */
export async function scanChatSessionFiles(
  onlyCurrentWorkspace: boolean = true
): Promise<ScanResult> {
  const allEntries: CopilotEntry[] = [];
  const allMessages: ChatMessage[] = [];
  const diagnostics: string[] = [];

  let sessionsToScan: Array<{
    workspaceDir: string;
    chatSessionsPath: string;
    sessionFiles: string[];
  }> = [];

  if (onlyCurrentWorkspace) {
    // Get the current workspace hash
    const workspaceResult = await getCurrentWorkspaceHash();
    if (!workspaceResult.hash) {
      diagnostics.push(...workspaceResult.diagnostics);
      return { messages: allMessages, entries: allEntries, diagnostics };
    }

    const currentWorkspaceHash = workspaceResult.hash;
    diagnostics.push(...workspaceResult.diagnostics);

    const workspaceStoragePath = getVSCodeStoragePath();
    const chatSessionsPath = path.join(
      workspaceStoragePath,
      currentWorkspaceHash,
      "chatSessions"
    );

    if (fs.existsSync(chatSessionsPath)) {
      const sessionFiles = fs
        .readdirSync(chatSessionsPath)
        .filter((f) => f.endsWith(".json"));
      sessionsToScan.push({
        workspaceDir: currentWorkspaceHash,
        chatSessionsPath,
        sessionFiles,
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
    sessionFiles,
  } of sessionsToScan) {
    diagnostics.push(`Looking for chat sessions in: ${chatSessionsPath}`);
    diagnostics.push(`Found ${sessionFiles.length} JSON session files`);

    for (const sessionFile of sessionFiles) {
      try {
        const filePath = path.join(chatSessionsPath, sessionFile);
        const content = await readFile(filePath, "utf8");
        const chatSession: ChatSession = JSON.parse(content);

        if (chatSession.requests && chatSession.requests.length > 0) {
          // Process each request-response pair
          for (let i = 0; i < chatSession.requests.length; i++) {
            const request = chatSession.requests[i];

            if (request.message && request.message.text) {
              // Extract user message (clean text only)
              const userMessage = cleanText(request.message.text);

              // Extract Copilot response (array of response objects)
              let copilotResponse = "No response";
              if (request.response && Array.isArray(request.response)) {
                // Concatenate all response parts
                const responseParts: string[] = [];
                for (const responsePart of request.response) {
                  if (
                    responsePart &&
                    responsePart.value &&
                    typeof responsePart.value === "string"
                  ) {
                    responseParts.push(cleanText(responsePart.value));
                  }
                }
                if (responseParts.length > 0) {
                  copilotResponse = responseParts.join(" ").trim();
                }
              }

              // Only add if we have meaningful content
              if (userMessage.length > 10 && copilotResponse.length > 10) {
                allEntries.push({
                  key: `conversation-${i + 1}`,
                  content: {
                    session: chatSession.sessionId.substring(0, 8),
                    date: new Date(
                      chatSession.creationDate
                    ).toLocaleDateString(),
                    human: userMessage,
                    copilot: copilotResponse,
                  },
                  workspace: workspaceDir,
                  type: "conversation",
                });

                // 同时添加到 ChatMessage 格式
                allMessages.push({
                  role: "user",
                  content: userMessage,
                });
                allMessages.push({
                  role: "assistant",
                  content: copilotResponse,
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

/**
 * 获取最新的聊天会话内容（不使用 cleanText）
 */
export async function getLatestChatSession(): Promise<{
  messages: ChatMessage[];
  diagnostics: string[];
}> {
  const diagnostics: string[] = [];
  const messages: ChatMessage[] = [];

  const workspaceResult = await getCurrentWorkspaceHash();
  if (!workspaceResult.hash) {
    diagnostics.push(...workspaceResult.diagnostics);
    return { messages, diagnostics };
  }

  diagnostics.push(...workspaceResult.diagnostics);
  const workspaceStoragePath = getVSCodeStoragePath();
  const chatSessionsPath = path.join(
    workspaceStoragePath,
    workspaceResult.hash,
    "chatSessions"
  );

  if (!fs.existsSync(chatSessionsPath)) {
    diagnostics.push("Chat sessions directory does not exist");
    return { messages, diagnostics };
  }

  const sessionFiles = fs
    .readdirSync(chatSessionsPath)
    .filter((f) => f.endsWith(".json"));

  if (sessionFiles.length === 0) {
    diagnostics.push("No session files found");
    return { messages, diagnostics };
  }

  // Find the most recent session file
  let latestFile = "";
  let latestTime = 0;

  for (const file of sessionFiles) {
    const stat = fs.statSync(path.join(chatSessionsPath, file));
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
    const filePath = path.join(chatSessionsPath, latestFile);
    const content = await readFile(filePath, "utf8");
    const chatSession: ChatSession = JSON.parse(content);

    if (chatSession.requests && chatSession.requests.length > 0) {
      for (const request of chatSession.requests) {
        if (request.message && request.message.text) {
          // 保留原始格式（不清理）
          messages.push({
            role: "user",
            content: request.message.text,
          });

          if (request.response && Array.isArray(request.response)) {
            const responseParts: string[] = [];
            for (const responsePart of request.response) {
              if (
                responsePart &&
                responsePart.value &&
                typeof responsePart.value === "string"
              ) {
                responseParts.push(responsePart.value);
              }
            }
            if (responseParts.length > 0) {
              messages.push({
                role: "assistant",
                content: responseParts.join("\n"),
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

/**
 * 列出所有可用的聊天会话
 */
export async function listChatSessions(): Promise<{
  sessions: Array<{
    id: string;
    date: string;
    messageCount: number;
    filePath: string;
  }>;
  diagnostics: string[];
}> {
  const diagnostics: string[] = [];
  const sessions: Array<{
    id: string;
    date: string;
    messageCount: number;
    filePath: string;
  }> = [];

  const workspaceResult = await getCurrentWorkspaceHash();
  if (!workspaceResult.hash) {
    diagnostics.push(...workspaceResult.diagnostics);
    return { sessions, diagnostics };
  }

  diagnostics.push(...workspaceResult.diagnostics);
  const workspaceStoragePath = getVSCodeStoragePath();
  const chatSessionsPath = path.join(
    workspaceStoragePath,
    workspaceResult.hash,
    "chatSessions"
  );

  if (!fs.existsSync(chatSessionsPath)) {
    diagnostics.push("Chat sessions directory does not exist");
    return { sessions, diagnostics };
  }

  const sessionFiles = fs
    .readdirSync(chatSessionsPath)
    .filter((f) => f.endsWith(".json"));

  for (const file of sessionFiles) {
    try {
      const filePath = path.join(chatSessionsPath, file);
      const content = await readFile(filePath, "utf8");
      const chatSession: ChatSession = JSON.parse(content);

      sessions.push({
        id: chatSession.sessionId,
        date: new Date(chatSession.creationDate).toLocaleString(),
        messageCount: chatSession.requests?.length || 0,
        filePath,
      });
    } catch (error) {
      diagnostics.push(`Error reading ${file}: ${error}`);
    }
  }

  // Sort by date, newest first
  sessions.sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  return { sessions, diagnostics };
}

/**
 * 读取指定的聊天会话
 */
export async function readChatSession(filePath: string): Promise<{
  messages: ChatMessage[];
  diagnostics: string[];
}> {
  const diagnostics: string[] = [];
  const messages: ChatMessage[] = [];

  try {
    const content = await readFile(filePath, "utf8");
    const chatSession: ChatSession = JSON.parse(content);

    if (chatSession.requests && chatSession.requests.length > 0) {
      for (const request of chatSession.requests) {
        if (request.message && request.message.text) {
          messages.push({
            role: "user",
            content: request.message.text,
          });

          if (request.response && Array.isArray(request.response)) {
            const responseParts: string[] = [];
            for (const responsePart of request.response) {
              if (
                responsePart &&
                responsePart.value &&
                typeof responsePart.value === "string"
              ) {
                responseParts.push(responsePart.value);
              }
            }
            if (responseParts.length > 0) {
              messages.push({
                role: "assistant",
                content: responseParts.join("\n"),
              });
            }
          }
        }
      }
    }

    diagnostics.push(`Read ${messages.length} messages from session`);
  } catch (error) {
    diagnostics.push(`Error reading session: ${error}`);
  }

  return { messages, diagnostics };
}
