import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import type { ApiError } from "@api";

/** The server: EXPO_PUBLIC_API_URL when set; in development the computer running Expo; otherwise owlrnd.com. */
const devHost = Constants.expoConfig?.hostUri?.split(":")[0];
const BASE = process.env.EXPO_PUBLIC_API_URL ?? (__DEV__ ? `http://${devHost ?? "localhost"}:3000` : "https://owlrnd.com");
export const SITE = "https://owlrnd.com";
export const SUPPORT_EMAIL = "hello@owlrnd.com";

const KEY = "owlrnd_token";
/** undefined until read from the keychain: a link can open any screen first, not only Welcome. */
let token: string | null | undefined;
let onSignedOut: () => void = () => {};

/** The session token lives in the phone's keychain (the browser's storage in the web preview). */
export async function loadToken() {
  if (token === undefined) token = Platform.OS === "web" ? globalThis.localStorage?.getItem(KEY) ?? null : await SecureStore.getItemAsync(KEY);
  return token;
}
export async function setToken(value: string | null) {
  token = value;
  if (Platform.OS === "web") {
    if (value) globalThis.localStorage?.setItem(KEY, value);
    else globalThis.localStorage?.removeItem(KEY);
  } else if (value) await SecureStore.setItemAsync(KEY, value);
  else await SecureStore.deleteItemAsync(KEY);
}
export const whenSignedOut = (fn: () => void) => void (onSignedOut = fn);

/** Something to show the learner: the server's own words, or that it couldn't be reached. */
export class ApiFailure extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: ApiError["code"],
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}
export const messageOf = (e: unknown) => (e instanceof ApiFailure ? e.message : "Something went wrong. Please try again.");

export async function api<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  await loadToken();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 20_000);
  let res: Response;
  let data: unknown;
  try {
    res = await fetch(`${BASE}/api/app/v1/${path}`, {
      method,
      signal: stop.signal,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    data = await res.json().catch(() => null);
  } catch {
    throw new ApiFailure("We can't reach owlrnd. Check your internet connection and try again.", 0);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const e = (data ?? {}) as Partial<ApiError>;
    if (res.status === 401) onSignedOut();
    throw new ApiFailure(e.error ?? "Something went wrong. Please try again.", res.status, e.code, e.fields);
  }
  return data as T;
}
