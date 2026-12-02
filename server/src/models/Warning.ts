import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

// Owned by Part A: one record per moderation offence, for the admin Restrictions tab.
const warningSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    postSnippet: { type: String, required: true, maxlength: 300 },
    action: { type: String, enum: ['block', 'timeout', 'restrict'], required: true },
    // The user's strike count after this offence.
    strikesAfter: { type: Number },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

warningSchema.index({ user: 1, createdAt: -1 });

export type WarningFields = InferSchemaType<typeof warningSchema> & {
  _id: Types.ObjectId;
  createdAt: Date;
};
export const Warning = model('Warning', warningSchema);
