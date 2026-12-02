import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

/** One row per blocked post, for the admin Restrictions tab. */
const warningSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    /** Short excerpt of the blocked text, for admin context only. */
    postSnippet: { type: String, required: true, maxlength: 200 },
    action: { type: String, enum: ['timeout', 'restrict'], required: true },
    strikesAfter: { type: Number, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export type WarningFields = InferSchemaType<typeof warningSchema> & {
  _id: Types.ObjectId;
  createdAt: Date;
};

export const Warning = model<WarningFields>('Warning', warningSchema);
