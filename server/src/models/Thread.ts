import { Schema, model, type InferSchemaType } from 'mongoose';
import { AUDIENCE_TAGS, CONTENT_LIMITS as L } from '@bithub/shared';

const threadSchema = new Schema(
  {
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: L.THREAD_TITLE_MAX },
    body: { type: String, required: true, trim: true, maxlength: L.THREAD_BODY_MAX },
    tag: { type: String, enum: AUDIENCE_TAGS, default: 'all' },
    // Cached totals, kept in step by the vote and answer routes.
    score: { type: Number, default: 0 },
    answerCount: { type: Number, default: 0 },
    /** The answer the asker marked as solving the question. */
    acceptedAnswer: { type: Schema.Types.ObjectId, ref: 'Answer', default: null },
  },
  { timestamps: true },
);

threadSchema.index({ tag: 1, createdAt: -1 });
// Finds the question an answer was accepted on (profiles, top contributors).
threadSchema.index({ acceptedAnswer: 1 }, { sparse: true });

export type ThreadFields = InferSchemaType<typeof threadSchema>;
export const Thread = model('Thread', threadSchema);
