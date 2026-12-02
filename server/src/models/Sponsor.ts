import { Schema, model, type InferSchemaType } from 'mongoose';

// The sponsored strip shown at the top of the boards. Admins manage it.
const sponsorSchema = new Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 200 },
    link: { type: String, trim: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export type SponsorFields = InferSchemaType<typeof sponsorSchema>;
export const Sponsor = model('Sponsor', sponsorSchema);
