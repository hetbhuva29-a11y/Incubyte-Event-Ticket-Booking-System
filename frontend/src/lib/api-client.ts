import type { ApiErrorEnvelope } from "../types/api";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "";

export class ApiClientError extends Error {
  status: number;
  code: string;
  details: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const TOKEN_STORAGE_KEY = "stagepass_access_token";

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  const data = text ? (JSON.parse(text) as unknown) : null;

  if (!response.ok) {
    const errPayload = data as ApiErrorEnvelope | null;
    const code = errPayload?.error?.code ?? "HTTP_ERROR";
    let message = errPayload?.error?.message ?? `Request failed with status ${response.status}`;
    const details = errPayload?.error?.details ?? {};
    const fieldErrors = details.errors as Array<{ msg?: string }> | undefined;
    if (code === "VALIDATION_ERROR" && Array.isArray(fieldErrors) && fieldErrors[0]?.msg) {
      message = fieldErrors[0].msg;
    }
    throw new ApiClientError(response.status, code, message, details);
  }

  return data as T;
}
