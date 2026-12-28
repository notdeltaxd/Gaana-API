import { ApiError } from "../http/errors.ts";

const API_BASE = "https://apiv2.gaana.com/";
const LEGACY_BASE = "https://gaana.com/apiv2";
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

type QueryValue = string | number;

interface LegacyPostOptions {
  referer?: string;
}

function buildUrl(
  base: string,
  path: string,
  params: Record<string, QueryValue>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    search.set(key, String(value));
  }
  const query = search.toString();
  const url = `${base.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
  return query ? `${url}?${query}` : url;
}

function isAbortOrTimeout(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  );
}

export class GaanaClient {
  readonly #deviceId: string;
  readonly #timeoutMs: number;

  constructor(options: { deviceId: string; timeoutMs: number }) {
    this.#deviceId = options.deviceId;
    this.#timeoutMs = options.timeoutMs;
  }

  #headers(referer = "https://gaana.com/"): Record<string, string> {
    return {
      "User-Agent": BROWSER_UA,
      Accept: "application/json, text/plain, */*",
      Origin: "https://gaana.com",
      Referer: referer,
      deviceType: "GaanaWebsiteApp",
      appVersion: "V6",
      gaanaAppVersion: "gaanaAndroid-8.60.2",
      deviceId: this.#deviceId,
    };
  }

  async #send(url: string, init: RequestInit): Promise<Response> {
    try {
      return await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(this.#timeoutMs),
      });
    } catch (error) {
      if (isAbortOrTimeout(error)) {
        throw new ApiError(
          504,
          "UPSTREAM_TIMEOUT",
          "Gaana upstream request timed out",
          { cause: error },
        );
      }
      throw new ApiError(502, "UPSTREAM_ERROR", "Unable to reach Gaana", {
        cause: error,
      });
    }
  }

  async #readJson(response: Response): Promise<unknown> {
    if (response.status === 404) {
      throw new ApiError(404, "NOT_FOUND", "Requested resource was not found");
    }
    if (!response.ok) {
      throw new ApiError(
        502,
        "UPSTREAM_ERROR",
        `Gaana upstream returned HTTP ${response.status}`,
      );
    }

    try {
      return (await response.json()) as unknown;
    } catch (error) {
      throw new ApiError(
        502,
        "UPSTREAM_ERROR",
        "Gaana upstream returned an invalid JSON response",
        { cause: error },
      );
    }
  }

  async apiGet(
    path: string,
    params: Record<string, QueryValue>,
  ): Promise<unknown> {
    const url = buildUrl(API_BASE, path, params);
    const response = await this.#send(url, {
      method: "GET",
      headers: this.#headers(),
    });
    return this.#readJson(response);
  }

  async legacyPost(
    params: Record<string, QueryValue>,
    options: LegacyPostOptions = {},
  ): Promise<unknown> {
    const url = buildUrl(LEGACY_BASE, "", params);
    const response = await this.#send(url, {
      method: "POST",
      headers: this.#headers(options.referer),
    });
    return this.#readJson(response);
  }

  async fetchText(url: string): Promise<string> {
    const response = await this.#send(url, {
      method: "GET",
      headers: { "User-Agent": BROWSER_UA },
    });
    if (!response.ok) {
      throw new ApiError(
        502,
        "UPSTREAM_ERROR",
        `Gaana stream manifest returned HTTP ${response.status}`,
      );
    }
    return response.text();
  }
}
