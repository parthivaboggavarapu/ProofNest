const path = require("path");
const dotenv = require("dotenv");

const loadEnv = () => {
  dotenv.config({ path: path.resolve(__dirname, "../.env") });
  dotenv.config({ path: path.resolve(__dirname, "../../.env") });
  dotenv.config();

  return validateEnv(process.env);
};

const validateEnv = (source) => {
  const errors = [];
  const required = [
    "NODE_ENV",
    "PORT",
    "MONGO_URI",
    "FRONTEND_URL",
    "SESSION_SECRET",
  ];

  for (const name of required) {
    if (typeof source[name] !== "string" || source[name].trim() === "") {
      errors.push({ field: name, message: `${name} is required` });
    }
  }

  const nodeEnv = source.NODE_ENV && source.NODE_ENV.trim();
  if (nodeEnv && !["development", "test", "production"].includes(nodeEnv)) {
    errors.push({
      field: "NODE_ENV",
      message: "NODE_ENV must be development, test, or production",
    });
  }

  const port = Number(source.PORT);
  if (
    source.PORT &&
    (!Number.isInteger(port) || port < 1 || port > 65535)
  ) {
    errors.push({
      field: "PORT",
      message: "PORT must be an integer between 1 and 65535",
    });
  }

  const mongoUri = source.MONGO_URI && source.MONGO_URI.trim();
  if (
    mongoUri &&
    !/^mongodb(?:\+srv)?:\/\/\S+$/i.test(mongoUri)
  ) {
    errors.push({
      field: "MONGO_URI",
      message: "MONGO_URI must be a MongoDB connection URI",
    });
  }

  const sessionSecret = source.SESSION_SECRET;
  if (
    typeof sessionSecret === "string" &&
    sessionSecret.trim() !== "" &&
    sessionSecret.length < 32
  ) {
    errors.push({
      field: "SESSION_SECRET",
      message: "SESSION_SECRET must be at least 32 characters long",
    });
  }

  const trustProxyValue = source.TRUST_PROXY;
  let trustProxy = 0;
  if (trustProxyValue !== undefined && trustProxyValue !== null) {
    if (typeof trustProxyValue !== "string") {
      errors.push({
        field: "TRUST_PROXY",
        message: "TRUST_PROXY must be a hop count between 0 and 10",
      });
    } else if (trustProxyValue.trim() !== "") {
      if (!/^(0|[1-9]\d*)$/.test(trustProxyValue.trim())) {
        errors.push({
          field: "TRUST_PROXY",
          message: "TRUST_PROXY must be a hop count between 0 and 10",
        });
      } else {
        trustProxy = Number(trustProxyValue.trim());
        if (trustProxy > 10) {
          errors.push({
            field: "TRUST_PROXY",
            message: "TRUST_PROXY must be a hop count between 0 and 10",
          });
        }
      }
    }
  }

  const frontendUrl = source.FRONTEND_URL && source.FRONTEND_URL.trim();
  if (frontendUrl) {
    try {
      const parsedUrl = new URL(frontendUrl);
      const isHttp = parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:";
      const hasOnlyOrigin =
        (parsedUrl.pathname === "/" || parsedUrl.pathname === "") &&
        parsedUrl.search === "" &&
        parsedUrl.hash === "";
      if (!isHttp || !hasOnlyOrigin) {
        errors.push({
          field: "FRONTEND_URL",
          message: "FRONTEND_URL must be an HTTP(S) origin without a path",
        });
      }
    } catch {
      errors.push({
        field: "FRONTEND_URL",
        message: "FRONTEND_URL must be a valid HTTP(S) origin",
      });
    }
  }

  const appTimezone = (source.APP_TIMEZONE || "Asia/Kolkata").trim();
  try {
    Intl.DateTimeFormat(undefined, { timeZone: appTimezone });
  } catch {
    errors.push({
      field: "APP_TIMEZONE",
      message: "APP_TIMEZONE must be a valid IANA timezone identifier",
    });
  }

  let aiServiceUrl = "";
  if (typeof source.AI_SERVICE_URL === "string" && source.AI_SERVICE_URL.trim() !== "") {
    const rawAiUrl = source.AI_SERVICE_URL.trim();
    try {
      const parsedAiUrl = new URL(rawAiUrl);
      const isValidProtocol =
        nodeEnv === "production"
          ? parsedAiUrl.protocol === "https:"
          : parsedAiUrl.protocol === "http:" || parsedAiUrl.protocol === "https:";
      if (!isValidProtocol) {
        errors.push({
          field: "AI_SERVICE_URL",
          message:
            nodeEnv === "production"
              ? "AI_SERVICE_URL must use HTTPS in production"
              : "AI_SERVICE_URL must be a valid HTTP(S) URL",
        });
      } else {
        aiServiceUrl = parsedAiUrl.origin + parsedAiUrl.pathname.replace(/\/+$/, "");
      }
    } catch {
      errors.push({
        field: "AI_SERVICE_URL",
        message: "AI_SERVICE_URL must be a valid URL",
      });
    }
  }

  let aiServiceTimeoutMs = 90000;
  if (
    typeof source.AI_SERVICE_TIMEOUT_MS === "string" &&
    source.AI_SERVICE_TIMEOUT_MS.trim() !== ""
  ) {
    const parsedTimeout = Number(source.AI_SERVICE_TIMEOUT_MS.trim());
    if (!Number.isInteger(parsedTimeout) || parsedTimeout < 1000 || parsedTimeout > 180000) {
      errors.push({
        field: "AI_SERVICE_TIMEOUT_MS",
        message: "AI_SERVICE_TIMEOUT_MS must be an integer between 1000 and 180000",
      });
    } else {
      aiServiceTimeoutMs = parsedTimeout;
    }
  }

  const aiServiceApiKey =
    typeof source.AI_SERVICE_API_KEY === "string"
      ? source.AI_SERVICE_API_KEY.trim()
      : "";

  const rawEncryptionKey =
    typeof source.USER_AI_KEY_ENCRYPTION_KEY === "string"
      ? source.USER_AI_KEY_ENCRYPTION_KEY.trim()
      : "";

  const rawEnableOcr =
    typeof source.ENABLE_OCR === "string"
      ? source.ENABLE_OCR.trim().toLowerCase()
      : "";
  let enableOcr = true;
  if (rawEnableOcr === "true") {
    enableOcr = true;
  } else if (rawEnableOcr === "false") {
    enableOcr = false;
  }

  if (rawEncryptionKey !== "" && !/^[0-9a-fA-F]{64}$/.test(rawEncryptionKey)) {
    errors.push({
      field: "USER_AI_KEY_ENCRYPTION_KEY",
      message: "USER_AI_KEY_ENCRYPTION_KEY must be a 64-character hexadecimal string (32 bytes)",
    });
  } else if (nodeEnv === "production" && rawEncryptionKey === "") {
    errors.push({
      field: "USER_AI_KEY_ENCRYPTION_KEY",
      message: "USER_AI_KEY_ENCRYPTION_KEY is required in production",
    });
  }

  if (errors.length > 0) {
    const error = new Error(
      `Invalid environment configuration: ${errors
        .map((item) => item.message)
        .join("; ")}`
    );
    error.name = "EnvironmentValidationError";
    error.details = errors;
    throw error;
  }

  const additionalTrustedOrigins =
    typeof source.ADDITIONAL_TRUSTED_ORIGINS === "string"
      ? source.ADDITIONAL_TRUSTED_ORIGINS.split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      : [];

  return Object.freeze({
    NODE_ENV: nodeEnv,
    PORT: port,
    MONGO_URI: mongoUri,
    FRONTEND_URL: new URL(frontendUrl).origin,
    ADDITIONAL_TRUSTED_ORIGINS: Object.freeze(additionalTrustedOrigins),
    SESSION_SECRET: sessionSecret,
    TRUST_PROXY: trustProxy,
    APP_TIMEZONE: appTimezone,
    AI_SERVICE_URL: aiServiceUrl,
    AI_SERVICE_API_KEY: aiServiceApiKey,
    AI_SERVICE_TIMEOUT_MS: aiServiceTimeoutMs,
    USER_AI_KEY_ENCRYPTION_KEY: rawEncryptionKey,
    ENABLE_OCR: enableOcr,
  });
};

module.exports = { loadEnv, validateEnv };
