const mongoose = require("mongoose");

const AI_PROVIDERS = ["openrouter"];

const userAiCredentialSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "User reference is required"],
    },
    provider: {
      type: String,
      required: [true, "AI provider is required"],
      enum: {
        values: AI_PROVIDERS,
        message: "Provider must be one of: " + AI_PROVIDERS.join(", "),
      },
      lowercase: true,
      trim: true,
    },
    encryptedApiKey: {
      type: String,
      required: [true, "Encrypted API key is required"],
      select: false,
    },
    iv: {
      type: String,
      required: [true, "Encryption IV is required"],
      select: false,
    },
    authTag: {
      type: String,
      required: [true, "Encryption auth tag is required"],
      select: false,
    },
    keyVersion: {
      type: Number,
      default: 1,
    },
    lastFour: {
      type: String,
      trim: true,
      maxlength: 8,
      default: "",
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        delete ret.encryptedApiKey;
        delete ret.iv;
        delete ret.authTag;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      transform(doc, ret) {
        delete ret.encryptedApiKey;
        delete ret.iv;
        delete ret.authTag;
        delete ret.__v;
        return ret;
      },
    },
  }
);

userAiCredentialSchema.index({ user: 1, provider: 1 }, { unique: true });

const UserAiCredential =
  mongoose.models.UserAiCredential ||
  mongoose.model("UserAiCredential", userAiCredentialSchema);

module.exports = UserAiCredential;
