import { Schema, model, type InferSchemaType } from 'mongoose';

const eventRegistrationSchema = new Schema(
  {
    event: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    /** Set when an admin registered the member. */
    addedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

eventRegistrationSchema.index({ event: 1, user: 1 }, { unique: true });

export type EventRegistrationFields = InferSchemaType<typeof eventRegistrationSchema>;
export const EventRegistration = model('EventRegistration', eventRegistrationSchema);
