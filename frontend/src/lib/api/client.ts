import { ApiResponse, ApiErrorPayload } from "@/types/api";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "http://localhost:4000";

export class ApiError extends Error {
  public code: string;
  public status: number;
  public fields?: Record<string, string[]>;

  constructor(payload: ApiErrorPayload, status: number) {
    super(payload.message || "An unexpected API error occurred");
    this.name = "ApiError";
    this.code = payload.code || "UNKNOWN_ERROR";
    this.status = status;
    this.fields = payload.fields;
  }
}

interface RequestOptions extends RequestInit {
  params?: Record<string, string | number | boolean | undefined>;
}

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  private getAccessToken(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem("bizinvite_access_token");
  }

  private setTokens(accessToken: string, refreshToken?: string) {
    if (typeof window === "undefined") return;
    localStorage.setItem("bizinvite_access_token", accessToken);
    if (refreshToken) {
      localStorage.setItem("bizinvite_refresh_token", refreshToken);
    }
  }

  /** In-flight refresh shared by every request that got a 401 at the same time. */
  private refreshInFlight: Promise<string | null> | null = null;

  /**
   * Refresh tokens are single-use (rotated) and the backend revokes the whole session when one
   * is presented twice. Dashboard pages fire several queries at once, so after the access token
   * expires they all get a 401 together: they must share a single refresh call.
   */
  private refreshAccessToken(): Promise<string | null> {
    if (!this.refreshInFlight) {
      this.refreshInFlight = this.doRefreshAccessToken().finally(() => {
        this.refreshInFlight = null;
      });
    }
    return this.refreshInFlight;
  }

  private async doRefreshAccessToken(): Promise<string | null> {
    if (typeof window === "undefined") return null;
    const refreshToken = localStorage.getItem("bizinvite_refresh_token");
    if (!refreshToken) return null;

    const response = await fetch(`${this.baseUrl}/api/v1/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });

    // A rejected credential ends the session. Temporary failures must not erase it.
    if ([400, 401, 403, 422].includes(response.status)) return null;
    if (!response.ok) {
      throw new ApiError({ code: "REFRESH_FAILED", message: "Session refresh unavailable" }, response.status);
    }

    const { data } = await response.json();
    if (!data?.accessToken || !data?.refreshToken) {
      throw new Error("Missing tokens in session refresh response");
    }
    // A late refresh must never restore a logged-out session or overwrite a new login.
    if (localStorage.getItem("bizinvite_refresh_token") !== refreshToken) return null;
    this.setTokens(data.accessToken, data.refreshToken);
    return data.accessToken;
  }

  private clearExpiredSession(token: string) {
    if (this.getAccessToken() !== token) return;
    for (const key of ["access_token", "refresh_token", "current_user_email", "current_org_id", "current_event_id"]) {
      localStorage.removeItem(`bizinvite_${key}`);
    }
  }

  public async request<T>(endpoint: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    const { params, headers, ...customConfig } = options;

    let url = `${this.baseUrl}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;

    if (params) {
      const searchParams = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== "") {
          searchParams.append(key, String(value));
        }
      });
      const queryString = searchParams.toString();
      if (queryString) {
        url += (url.includes("?") ? "&" : "?") + queryString;
      }
    }

    const defaultHeaders: Record<string, string> = {
      Accept: "application/json",
    };

    if (!(customConfig.body instanceof FormData)) {
      defaultHeaders["Content-Type"] = "application/json";
    }

    const anonymous = endpoint.startsWith("/api/v1/public/") || endpoint === "/api/v1/auth/login";
    const token = anonymous ? null : this.getAccessToken();
    if (token) {
      defaultHeaders["Authorization"] = `Bearer ${token}`;
    }
    if (!anonymous && typeof window !== "undefined") {
      const orgId = localStorage.getItem("bizinvite_current_org_id");
      if (orgId) {
        defaultHeaders["X-Organization-Id"] = orgId;
      }
    }

    let response = await fetch(url, {
      ...customConfig,
      headers: {
        ...defaultHeaders,
        ...headers,
      },
    });

    // Handle 401 token refresh retry
    if (response.status === 401 && token) {
      // Another request may already have refreshed while this one was in flight.
      const current = this.getAccessToken();
      const newToken = current && current !== token ? current : await this.refreshAccessToken();
      if (newToken) {
        defaultHeaders["Authorization"] = `Bearer ${newToken}`;
        response = await fetch(url, {
          ...customConfig,
          headers: {
            ...defaultHeaders,
            ...headers,
          },
        });
        if (response.status === 401 && endpoint === "/api/v1/auth/me") {
          this.clearExpiredSession(newToken);
        }
      } else {
        this.clearExpiredSession(token);
      }
    }

    // Handle non-JSON or download responses
    const contentType = response.headers.get("content-type");
    if (contentType && (contentType.includes("application/octet-stream") || contentType.includes("application/vnd.openxmlformats") || contentType.includes("text/csv") || contentType.startsWith("image/") || contentType.startsWith("video/"))) {
      const blob = await response.blob();
      return {
        success: response.ok,
        data: blob as unknown as T,
      };
    }

    let data;
    try {
      data = await response.json();
    } catch {
      data = {
        success: false,
        error: {
          code: "INVALID_JSON_RESPONSE",
          message: "Server returned non-JSON response",
        },
      };
    }

    if (!response.ok || !data.success) {
      throw new ApiError(
        data.error || { code: "HTTP_ERROR", message: response.statusText },
        response.status
      );
    }

    return data as ApiResponse<T>;
  }

  public get<T>(endpoint: string, params?: Record<string, string | number | boolean | undefined>) {
    return this.request<T>(endpoint, { method: "GET", params });
  }

  public post<T>(endpoint: string, body?: unknown, params?: Record<string, string | number | boolean | undefined>) {
    return this.request<T>(endpoint, {
      method: "POST",
      body: body ? JSON.stringify(body) : undefined,
      params,
    });
  }

  public put<T>(endpoint: string, body?: unknown) {
    return this.request<T>(endpoint, { method: "PUT", body: body ? JSON.stringify(body) : undefined });
  }

  public patch<T>(endpoint: string, body?: unknown) {
    return this.request<T>(endpoint, {
      method: "PATCH",
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  public delete<T>(endpoint: string) {
    return this.request<T>(endpoint, { method: "DELETE" });
  }

  public upload<T>(endpoint: string, formData: FormData) {
    return this.request<T>(endpoint, {
      method: "POST",
      body: formData,
    });
  }

  public async downloadFile(endpoint: string, filename: string): Promise<void> {
    const res = await this.request<Blob>(endpoint, { method: "GET" });
    if (res.data instanceof Blob) {
      const url = window.URL.createObjectURL(res.data);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    }
  }
}

export const apiClient = new ApiClient(API_BASE_URL);
