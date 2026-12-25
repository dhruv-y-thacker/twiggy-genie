import mongoose from 'mongoose';

// One running chat per user. "New chat" deletes it.
const conversationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    messages: { type: [mongoose.Schema.Types.Mixed], default: [] }, // in the LLM's own format
    state: { type: mongoose.Schema.Types.Mixed }, // limits, pending preview and turn number, see chatService
    lockId: { type: String, default: null },
    lockedUntil: { type: Date, default: new Date(0) },
  },
  { timestamps: true, minimize: false },
);

export const Conversation = mongoose.model('Conversation', conversationSchema);
