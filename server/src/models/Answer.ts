import { Schema, model, type InferSchemaType } from 'mongoose';
import { CONTENT_LIMITS as L } from '@bithub/shared';

const answerSchema = new Schema(
  {
    thread: { type: Schema.Types.ObjectId, ref: 'Thread', required: true },
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    body: { type: String, required: true, trim: true, maxlength: L.ANSWER_BODY_MAX },
    score: { type: Number, default: 0 },
  },
  { timestamps: true },
);

answerSchema.index({ thread: 1, score: -1, createdAt: 1 });
answerSchema.index({ author: 1, createdAt: -1 });

export type AnswerFields = InferSchemaType<typeof answerSchema>;
export const Answer = model('Answer', answerSchema);
