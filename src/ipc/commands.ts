import { invoke } from "@tauri-apps/api/core";

export interface AppInfo {
  name: string;
  version: string;
  stage: number;
}

export interface IpcError {
  code: string;
  message: string;
}

export class IpcCommandError extends Error {
  readonly code: string;

  constructor(details: IpcError) {
    super(details.message);
    this.name = "IpcCommandError";
    this.code = details.code;
  }
}

/** 将 Tauri command 抛出的任意错误收敛为可展示的结构。 */
export function normalizeIpcError(error: unknown): IpcError {
  if (typeof error === "string") {
    return { code: "IPC_ERROR", message: error };
  }

  if (error !== null && typeof error === "object" && "message" in error) {
    const code =
      "code" in error && typeof error.code === "string"
        ? error.code
        : "IPC_ERROR";
    const message =
      typeof error.message === "string" ? error.message : "未知错误";

    return { code, message };
  }

  return { code: "IPC_ERROR", message: "未知错误" };
}

export async function invokeCommand<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw new IpcCommandError(normalizeIpcError(error));
  }
}

/** 阶段 1 的 IPC 封装入口，后续按业务拆分。 */
export const appIpc = {
  appInfo: () => invokeCommand<AppInfo>("app_info"),
};
