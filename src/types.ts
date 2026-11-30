export type Connection = {
  url: string; // e.g. http://100.64.0.5:4096
  username: string;
  password: string;
  name?: string; // nombre del equipo
  bot?: string; // usuario del bot de Telegram (sin @)
  apiVersion?: 1 | 2; // versión de opencode detectada al vincular
};

export type ModelRef = { providerID: string; modelID: string; variant?: string };

export type Tokens = { input: number; output: number; reasoning?: number; cache?: { read: number; write: number } };

export type Command = { name: string; description?: string; builtin?: boolean };

export type Session = {
  id: string;
  title: string;
  directory: string;
  parentID?: string;
  agent?: string;
  model?: { id: string; providerID: string; variant?: string };
  time: { created: number; updated: number; archived?: number };
  summary?: { additions: number; deletions: number; files: number };
  revert?: { messageID: string } | null;
};

export type MessageInfo = {
  id: string;
  sessionID: string;
  role: "user" | "assistant";
  time: { created: number; completed?: number };
  modelID?: string;
  providerID?: string;
  agent?: string;
  model?: ModelRef;
  tokens?: Tokens;
  summary?: boolean;
  error?: { name: string; data?: { message?: string } };
};

export type ToolState = {
  status: "pending" | "running" | "completed" | "error";
  input?: Record<string, unknown>;
  output?: string;
  error?: string;
  title?: string;
};

export type Part = {
  id: string;
  messageID: string;
  sessionID: string;
  type: string; // text | reasoning | tool | file | step-start | step-finish | patch | ...
  text?: string;
  tool?: string;
  state?: ToolState;
  synthetic?: boolean;
  files?: string[];
  filename?: string;
  mime?: string;
  url?: string;
};

export type Message = { info: MessageInfo; parts: Part[] };

export type Provider = {
  id: string;
  name: string;
  models: Record<string, { id: string; name: string; providerID: string; variants?: string[]; limit?: { context?: number } }>;
};

export type Agent = { name: string; mode: string; hidden?: boolean; description?: string };

export type PermissionRequest = {
  id: string;
  sessionID: string;
  permission: string;
  patterns: string[];
  metadata: Record<string, unknown>;
  always: string[];
};

export type QuestionInfo = {
  question: string;
  header: string;
  options: { label: string; description?: string }[];
  multiple?: boolean;
  custom?: boolean;
};

export type QuestionRequest = {
  id: string;
  sessionID: string;
  questions: QuestionInfo[];
  // Solo opencode v2: cómo convertir cada respuesta al formulario original.
  fields?: { key: string; type: string; options?: { value: string; label: string }[] }[];
};

export type FileEntry = { name: string; path: string; absolute: string; type: "file" | "directory" };
