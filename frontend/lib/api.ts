import type {
  CreatedItem,
  InstanceInfo,
  Item,
  ItemInput,
  ItemList,
  ItemPatch,
  PresignResponse,
} from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  init: RequestInit & { token?: string; json?: unknown } = {},
): Promise<T> {
  const { token, json, headers, ...rest } = init;
  const h = new Headers(headers);
  if (json !== undefined) h.set("Content-Type", "application/json");
  if (token) h.set("X-Edit-Token", token);

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...rest,
      headers: h,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(0, "Tidak dapat terhubung ke server.");
  }

  if (res.status === 204) return undefined as T;

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const body = (data ?? {}) as { error?: string; details?: unknown };
    let message = body.error;
    if (!message) {
      message =
        res.status === 429
          ? "Terlalu banyak request. Coba lagi sebentar."
          : `Permintaan gagal (${res.status}).`;
    }
    if (Array.isArray(body.details) && body.details.length > 0) {
      const parts = body.details.map((d) =>
        typeof d === "string" ? d : JSON.stringify(d),
      );
      message = `${message}: ${parts.join(", ")}`;
    }
    throw new ApiError(res.status, message);
  }
  return data as T;
}

export interface ListParams {
  type?: string;
  status?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

export function listItems(params: ListParams, signal?: AbortSignal) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") sp.set(k, String(v));
  }
  const qs = sp.toString();
  return request<ItemList>(`/api/items${qs ? `?${qs}` : ""}`, { signal });
}

export function getItem(id: string, signal?: AbortSignal) {
  return request<Item>(`/api/items/${encodeURIComponent(id)}`, { signal });
}

export function createItem(input: ItemInput) {
  return request<CreatedItem>("/api/items", { method: "POST", json: input });
}

export function updateItem(id: number, patch: ItemPatch, token: string) {
  return request<Item>(`/api/items/${id}`, { method: "PUT", json: patch, token });
}

export function deleteItem(id: number, token: string) {
  return request<void>(`/api/items/${id}`, { method: "DELETE", token });
}

export function getInstance(signal?: AbortSignal) {
  return request<InstanceInfo>("/api/instance", { signal });
}

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

export function presign(contentType: string) {
  return request<PresignResponse>("/api/uploads/presign", {
    method: "POST",
    json: { contentType },
  });
}

export async function uploadPhoto(file: File): Promise<string> {
  const { url, fields, key } = await presign(file.type);
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append("file", file);

  let res: Response;
  try {
    res = await fetch(url, { method: "POST", body: form });
  } catch {
    throw new ApiError(0, "Gagal mengunggah foto. Periksa koneksi Anda.");
  }
  if (!res.ok) {
    throw new ApiError(res.status, "Gagal mengunggah foto ke penyimpanan.");
  }
  return key;
}
