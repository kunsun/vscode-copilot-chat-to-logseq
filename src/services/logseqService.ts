import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";

export interface LogseqConfig {
  graphPath: string; // Logseq 图谱的本地路径
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  participant?: string; // 参与者标识，如 @workspace, @vscode 等
  command?: string; // 命令，如 /explain, /fix 等
  references?: string[]; // 引用的文件或资源
}

export class LogseqService {
  private config: LogseqConfig;

  constructor() {
    this.config = this.loadConfig();
  }

  private loadConfig(): LogseqConfig {
    const config = vscode.workspace.getConfiguration("logseqChat");
    return {
      graphPath: config.get<string>("graphPath") || "",
    };
  }

  public refreshConfig(): void {
    this.config = this.loadConfig();
  }

  public isConfigured(): boolean {
    return (
      this.config.graphPath.length > 0 && fs.existsSync(this.config.graphPath)
    );
  }

  public getGraphPath(): string {
    return this.config.graphPath;
  }

  /**
   * 生成页面标题
   */
  private generatePageTitle(): string {
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const timeStr = now.toTimeString().slice(0, 8).replace(/:/g, "-");
    return `Copilot-Chat___${dateStr}_${timeStr}`;
  }

  /**
   * 将标题转换为安全的文件名
   */
  private sanitizeFileName(title: string): string {
    // 替换 Logseq 不支持的字符
    return title
      .replace(/\//g, "___") // 替换斜杠为三个下划线（Logseq 的命名空间分隔符）
      .replace(/[<>:"|?*\\]/g, "_") // 替换其他非法字符
      .trim();
  }

  /**
   * 格式化对话内容为 Logseq Markdown 格式
   */
  private formatMessagesForLogseq(
    messages: ChatMessage[],
    title: string
  ): string {
    const lines: string[] = [];

    // 页面属性
    lines.push(`title:: ${title}`);
    lines.push(`tags:: [[Copilot Chat]], [[AI Conversation]]`);
    lines.push(`created:: [[${new Date().toISOString().slice(0, 10)}]]`);
    lines.push("");

    // 添加对话内容
    for (const msg of messages) {
      let roleLabel: string;
      if (msg.role === "user") {
        roleLabel = "👤 **用户**";
      } else {
        // 根据参与者显示不同的标签
        const participantName = this.getParticipantDisplayName(msg.participant);
        roleLabel = `🤖 **${participantName}**`;
      }

      // 添加命令信息（如果有）
      if (msg.command) {
        roleLabel += ` \`/${msg.command}\``;
      }

      lines.push(`- ${roleLabel}`);

      // 添加引用信息（如果有）
      if (msg.references && msg.references.length > 0) {
        lines.push(`  - 📎 引用: ${msg.references.join(", ")}`);
      }

      // 处理多行内容，添加适当缩进
      const contentLines = msg.content.split("\n");
      for (const line of contentLines) {
        // 保留空行的缩进结构
        lines.push(`  ${line}`);
      }
      lines.push(""); // 添加空行分隔不同消息
    }

    return lines.join("\n");
  }

  /**
   * 获取参与者的显示名称
   */
  private getParticipantDisplayName(participant?: string): string {
    if (!participant) {
      return "Copilot";
    }

    // 常见的 participant 映射
    const participantNames: Record<string, string> = {
      "github.copilot": "Copilot",
      "github.copilot.workspace": "Workspace Agent",
      "github.copilot.vscode": "VS Code Agent",
      "github.copilot.terminal": "Terminal Agent",
      "github.copilot.notebook": "Notebook Agent",
    };

    // 如果是已知的参与者，返回友好名称
    if (participantNames[participant]) {
      return participantNames[participant];
    }

    // 否则尝试从 participant id 中提取名称
    // 格式通常是 "publisher.name" 或 "publisher.name.subname"
    const parts = participant.split(".");
    if (parts.length >= 2) {
      // 取最后一个部分并首字母大写
      const name = parts[parts.length - 1];
      return name.charAt(0).toUpperCase() + name.slice(1) + " Agent";
    }

    return participant;
  }

  /**
   * 保存对话到本地 Logseq 页面文件
   */
  public async saveToLogseq(
    messages: ChatMessage[],
    customTitle?: string
  ): Promise<boolean> {
    this.refreshConfig();

    if (!this.isConfigured()) {
      vscode.window.showErrorMessage(
        "请先配置 Logseq 图谱路径。使用 /config 命令或在设置中配置 logseqChat.graphPath"
      );
      return false;
    }

    try {
      // 生成页面标题和文件名
      const pageTitle = customTitle?.trim() || this.generatePageTitle();
      const fileName = this.sanitizeFileName(pageTitle) + ".md";

      // 确定 pages 文件夹路径
      const pagesDir = path.join(this.config.graphPath, "pages");

      // 确保 pages 目录存在
      if (!fs.existsSync(pagesDir)) {
        fs.mkdirSync(pagesDir, { recursive: true });
      }

      const filePath = path.join(pagesDir, fileName);

      // 检查文件是否已存在
      if (fs.existsSync(filePath)) {
        const overwrite = await vscode.window.showWarningMessage(
          `页面 "${pageTitle}" 已存在，是否覆盖？`,
          "覆盖",
          "取消"
        );
        if (overwrite !== "覆盖") {
          return false;
        }
      }

      // 格式化并写入文件
      const content = this.formatMessagesForLogseq(messages, pageTitle);
      fs.writeFileSync(filePath, content, "utf-8");

      vscode.window.showInformationMessage(
        `✅ 对话已保存到 Logseq: ${pageTitle}`
      );

      return true;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      vscode.window.showErrorMessage(`保存到 Logseq 失败: ${errorMessage}`);
      return false;
    }
  }

  /**
   * 简单保存方法（兼容旧接口）
   */
  public async sendToLogseqSimple(
    messages: ChatMessage[],
    title?: string
  ): Promise<boolean> {
    return this.saveToLogseq(messages, title);
  }

  /**
   * 测试 Logseq 配置是否正确
   */
  public async testConnection(): Promise<{
    success: boolean;
    graphName?: string;
    error?: string;
  }> {
    this.refreshConfig();

    if (!this.config.graphPath) {
      return { success: false, error: "Logseq 图谱路径未配置" };
    }

    if (!fs.existsSync(this.config.graphPath)) {
      return { success: false, error: `路径不存在: ${this.config.graphPath}` };
    }

    // 检查是否是有效的 Logseq 图谱（应该有 pages 或 journals 文件夹）
    const pagesDir = path.join(this.config.graphPath, "pages");
    const journalsDir = path.join(this.config.graphPath, "journals");
    const logseqDir = path.join(this.config.graphPath, "logseq");

    if (
      !fs.existsSync(pagesDir) &&
      !fs.existsSync(journalsDir) &&
      !fs.existsSync(logseqDir)
    ) {
      return {
        success: false,
        error:
          "该路径似乎不是有效的 Logseq 图谱（未找到 pages/journals/logseq 文件夹）",
      };
    }

    // 获取图谱名称（文件夹名）
    const graphName = path.basename(this.config.graphPath);

    return { success: true, graphName };
  }

  /**
   * 选择 Logseq 图谱路径
   */
  public async selectGraphPath(): Promise<string | undefined> {
    const result = await vscode.window.showOpenDialog({
      canSelectFiles: false,
      canSelectFolders: true,
      canSelectMany: false,
      openLabel: "选择 Logseq 图谱文件夹",
      title: "选择你的 Logseq 图谱根目录",
    });

    if (result && result.length > 0) {
      const selectedPath = result[0].fsPath;

      // 保存到配置
      const config = vscode.workspace.getConfiguration("logseqChat");
      await config.update(
        "graphPath",
        selectedPath,
        vscode.ConfigurationTarget.Global
      );

      this.refreshConfig();
      return selectedPath;
    }

    return undefined;
  }
}
