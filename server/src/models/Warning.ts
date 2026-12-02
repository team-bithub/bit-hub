import { Schema, model, type InferSchemaType } from 'mongoose';

// Owned by Part A: one record per moderation offence.
const warningSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    postSnippet: { type: String, required: true, maxlength: 300 },
    action: { type: String, enum: ['block', 'timeout', 'restrict'], required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

warningSchema.index({ user: 1, createdAt: -1 });

export type WarningFields = InferSchemaType<typeof warningSchema>;
export const Warning = model('Warning', warningSchema);
