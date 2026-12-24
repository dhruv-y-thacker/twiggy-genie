import mongoose from 'mongoose';

// One mechanism for both browser sessions and MCP bearer tokens.
// Only a hash is stored, so a leaked database does not leak usable tokens.
const tokenSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    kind: { type: String, enum: ['session', 'mcp'], required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

// Cleanup only. MongoDB can be late, so expiry is also checked in code.
tokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Token = mongoose.model('Token', tokenSchema);
