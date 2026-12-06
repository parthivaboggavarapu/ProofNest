const AppError = require("../utils/AppError");

class AiServiceClient {
  constructor({
    baseUrl = process.env.AI_SERVICE_URL || "",
    apiKey = process.env.AI_SERVICE_API_KEY || "",
    timeoutMs = Number(process.env.AI_SERVICE_TIMEOUT_MS || 90000),
    environment = process.env.NODE_ENV || "development",
    fetchImpl = globalThis.fetch,
  } = {}) {
    this.baseUrl = String(baseUrl || "").trim().replace(/\/+$/, "");
    this.apiKey = String(apiKey || "").trim();
    this.timeoutMs =
      Number.isFinite(timeoutMs) && timeoutMs >= 1000 ? timeoutMs : 90000;
    this.environment = environment;
    this.fetchImpl = fetchImpl;
  }

  _assertConfigured() {
    if (!this.baseUrl) {
      throw new AppError(
        "AI service is not configured",
        503,
        "AI_SERVICE_UNAVAILABLE"
      );
    }

    if (
      this.environment === "production" &&
      !this.baseUrl.toLowerCase().startsWith("https://")
    ) {
      throw new AppError(
        "AI service must use HTTPS in production",
        503,
        "AI_SERVICE_INSECURE_URL"
      );
    }

    if (this.environment === "production" && !this.apiKey) {
      throw new AppError(
        "AI service authentication is not configured",
        503,
        "AI_SERVICE_UNAVAILABLE"
      );
    }
  }

  _buildHeaders(extra = {}, userOpenRouterKey = null) {
    const headers = { ...extra };
    if (this.apiKey) {
      headers["X-API-Key"] = this.apiKey;
    }
    if (userOpenRouterKey) {
      headers["X-User-OpenRouter-Key"] = userOpenRouterKey;
    }
    return headers;
  }

  async _request(path, options = {}, userOpenRouterKey = null) {
    this._assertConfigured();

    const url = `${this.baseUrl}${path}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(url, {
        ...options,
        headers: this._buildHeaders(options.headers || {}, userOpenRouterKey),
        signal: controller.signal,
      });

      const text = await response.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }

      if (!response.ok) {
        const detail =
          (json && (json.detail || (json.errors && json.errors[0]))) ||
          `AI service returned status ${response.status}`;

        if (response.status === 401 || response.status === 403) {
          throw new AppError(
            "AI service authentication failed",
            502,
            "AI_SERVICE_AUTH_ERROR"
          );
        }
        if (response.status === 503) {
          throw new AppError(detail, 503, "AI_FEATURE_UNAVAILABLE");
        }
        if (response.status >= 400 && response.status < 500) {
          throw new AppError(detail, response.status, "AI_REQUEST_ERROR");
        }
        throw new AppError(
          "AI service is temporarily unavailable",
          502,
          "AI_SERVICE_ERROR"
        );
      }

      return json;
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      if (err && (err.name === "AbortError" || err.name === "TimeoutError")) {
        throw new AppError(
          "AI service request timed out",
          504,
          "AI_SERVICE_TIMEOUT"
        );
      }
      throw new AppError(
        "AI service is temporarily unavailable",
        503,
        "AI_SERVICE_UNAVAILABLE"
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async extractDocument({ buffer, filename, mimeType, documentType, userOpenRouterKey }) {
    const makeForm = () => {
      const form = new FormData();
      const blob = new Blob([buffer], {
        type: mimeType || "application/octet-stream",
      });
      form.append("file", blob, filename || "document");
      if (documentType) {
        form.append("document_type", documentType);
      }
      return form;
    };

    try {
      return await this._request(
        "/ai/extract",
        {
          method: "POST",
          body: makeForm(),
        },
        userOpenRouterKey
      );
    } catch (err) {
      // Retry once on transient cold-start 502/503 from sleeping AI host
      const isTransientWakeError =
        err &&
        (err.statusCode === 502 || err.statusCode === 503) &&
        (err.code === "AI_SERVICE_UNAVAILABLE" ||
          err.code === "AI_SERVICE_ERROR" ||
          err.code === "AI_FEATURE_UNAVAILABLE");
      if (!isTransientWakeError || this.timeoutMs < 5000) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return this._request(
        "/ai/extract",
        {
          method: "POST",
          body: makeForm(),
        },
        userOpenRouterKey
      );
    }
  }

  async classifyDocument({ buffer, filename, mimeType, text, userOpenRouterKey }) {
    if (buffer) {
      const form = new FormData();
      const blob = new Blob([buffer], {
        type: mimeType || "application/octet-stream",
      });
      form.append("file", blob, filename || "document");
      return this._request(
        "/ai/classify",
        {
          method: "POST",
          body: form,
        },
        userOpenRouterKey
      );
    }

    return this._request(
      "/ai/classify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      },
      userOpenRouterKey
    );
  }

  async validateData({ documentType, data }) {
    return this._request("/ai/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        document_type: documentType,
        data,
      }),
    });
  }

  async chat({ message, documentContext, history, conversationId, userOpenRouterKey }) {
    return this._request(
      "/ai/chat",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          document_context: documentContext || null,
          history: history || [],
          conversation_id: conversationId || null,
        }),
      },
      userOpenRouterKey
    );
  }

  async generateEmbeddings({ texts, userOpenRouterKey }) {
    return this._request(
      "/ai/embeddings",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts }),
      },
      userOpenRouterKey
    );
  }

  async searchSimilar({ query, documents, topK = 5, userOpenRouterKey }) {
    return this._request(
      "/ai/similarity",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, documents, top_k: topK }),
      },
      userOpenRouterKey
    );
  }
}

module.exports = { AiServiceClient };
