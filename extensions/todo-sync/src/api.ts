import { getPreferenceValues } from "@vicinae/api";

export type TaskStatus = "done" | "undone";
export type TaskPriority = "low" | "normal" | "high" | "urgent";

export type Task = {
  id: number;
  projectId: number;
  title: string;
  content: string;
  status: TaskStatus;
  doneAt: string | null;
  dueAt: string | null;
  priority: TaskPriority | null;
  reminderMinutes: number | null;
  position: number;
  createdAt: string;
  updatedAt: string;
};

export type TaskInput = {
  title: string;
  content?: string;
  dueAt?: string | null;
  priority?: TaskPriority | null;
  reminderMinutes?: number | null;
};

export type TaskPatch = Partial<TaskInput> & { status?: TaskStatus };

/**
 * expired: the key reached its expiry date and must be regenerated.
 * unauthorized: the key is invalid, revoked or disabled.
 */
export type ApiErrorKind = "expired" | "unauthorized" | "other";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly kind: ApiErrorKind = "other",
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function isAuthError(error: unknown): error is ApiError {
  return error instanceof ApiError && error.kind !== "other";
}

type Config = { baseUrl: string; apiKey: string; projectId: number };

function config(): Config {
  const prefs = getPreferenceValues<Preferences>();
  // The project URL carries both the server and the project:
  // https://tasks.example.com/api/projects/12
  const match = prefs.projectUrl
    .trim()
    .match(/^(https?:\/\/[^?#]+?)\/api\/projects\/(\d+)\/?(?:[?#].*)?$/);
  if (!match) {
    throw new ApiError(
      "Project URL must look like https://your-server/api/projects/12",
    );
  }
  const projectId = Number(match[2]);
  if (projectId <= 0) {
    throw new ApiError("Project ID in the URL must be a positive number");
  }
  // The key is a Bearer token: never send it in clear text, except to this machine.
  const { protocol, hostname } = new URL(match[1]!);
  const isLocal =
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "[::1]" ||
    /^127\.\d+\.\d+\.\d+$/.test(hostname);
  if (protocol !== "https:" && !isLocal) {
    throw new ApiError(
      "Project URL must use https:// (http is only allowed for localhost)",
    );
  }
  return { baseUrl: match[1]!, apiKey: prefs.apiKey.trim(), projectId };
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const { baseUrl, apiKey } = config();
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      // A redirect could send the key somewhere else; fail instead of following it.
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    // fetch wraps the real reason (DNS, TLS, redirect…) in `cause`.
    const inner = (error as { cause?: unknown } | null)?.cause;
    const cause = inner instanceof Error ? inner.message : "";
    if (/redirect/i.test(cause)) {
      throw new ApiError(
        "The server answered with a redirect; check the project URL",
      );
    }
    throw new ApiError(
      `Could not reach the API: ${cause || (error instanceof Error ? error.message : String(error))}`,
    );
  }

  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`;
    try {
      const data = (await response.json()) as {
        statusMessage?: string;
        message?: string;
      };
      message = data.statusMessage || data.message || message;
    } catch {
      // Keep the status line.
    }
    if (response.status === 401 && message === "API key expired") {
      throw new ApiError("API key expired", 401, "expired");
    }
    if (response.status === 401) {
      throw new ApiError(
        `API key not accepted: ${message}`,
        401,
        "unauthorized",
      );
    }
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Identifies the configured project, so a cached list is never shown for another one. */
export function projectKey(): string {
  return getPreferenceValues<Preferences>()
    .projectUrl.trim()
    .replace(/\/+$/, "");
}

export async function listTasks(): Promise<Task[]> {
  const { projectId } = config();
  const result = await request<{ data: Task[] }>(
    "GET",
    `/projects/${projectId}/tasks`,
  );
  return result.data;
}

export function createTask(input: TaskInput): Promise<Task> {
  const { projectId } = config();
  return request<Task>("POST", "/tasks", { ...input, projectId });
}

export function updateTask(id: number, patch: TaskPatch): Promise<Task> {
  return request<Task>("PATCH", `/tasks/${id}`, patch);
}

export async function deleteTask(id: number): Promise<void> {
  await request("DELETE", `/tasks/${id}`);
}

export async function reorderTasks(taskIds: number[]): Promise<void> {
  const { projectId } = config();
  await request("PATCH", `/projects/${projectId}/tasks/reorder`, { taskIds });
}

export async function deleteDoneTasks(): Promise<void> {
  const { projectId } = config();
  await request("DELETE", `/projects/${projectId}/tasks/done`);
}
