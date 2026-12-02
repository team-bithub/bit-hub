import { Schema, model, type InferSchemaType } from 'mongoose';
import { VOTE_TARGETS } from '@bithub/shared';

// One document per user per post. Who voted is never exposed; only the cached totals are.
const voteSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    targetType: { type: String, enum: VOTE_TARGETS, required: true },
    targetId: { type: Schema.Types.ObjectId, required: true },
    value: { type: Number, enum: [1, -1], required: true },
  },
  { timestamps: true },
);

voteSchema.index({ user: 1, targetType: 1, targetId: 1 }, { unique: true });

export type VoteFields = InferSchemaType<typeof voteSchema>;
export const Vote = model('Vote', voteSchema);
