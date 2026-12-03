import { Schema, model, type InferSchemaType } from 'mongoose';

// Registration is open only between startDate and endDate.
const eventSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, required: true, trim: true, maxlength: 5000 },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    happensAt: { type: Date, default: null },
    venue: { type: String, default: null, trim: true, maxlength: 120 },
    sponsorName: { type: String, default: null, trim: true, maxlength: 80 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

eventSchema.index({ startDate: -1 });

export type EventFields = InferSchemaType<typeof eventSchema>;
export const Event = model('Event', eventSchema);
