import { Schema, model, type InferSchemaType } from 'mongoose';

/** A question a member saved to read later. */
const bookmarkSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    thread: { type: Schema.Types.ObjectId, ref: 'Thread', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

bookmarkSchema.index({ user: 1, thread: 1 }, { unique: true });
bookmarkSchema.index({ user: 1, createdAt: -1 });

export type BookmarkFields = InferSchemaType<typeof bookmarkSchema>;
export const Bookmark = model('Bookmark', bookmarkSchema);
