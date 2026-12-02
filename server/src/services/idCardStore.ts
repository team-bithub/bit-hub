import { Readable } from 'node:stream';
import mongoose, { mongo } from 'mongoose';

/**
 * Where ID card images live. Never the server disk: Render's free tier wipes it on redeploy.
 * The default is MongoDB GridFS (same Atlas cluster, no extra account). A Cloudinary store can
 * implement the same interface later without touching any route.
 */
export interface IdCardStore {
  save(data: Buffer, mimeType: string, filename: string): Promise<string>;
  open(ref: string): Promise<{ stream: Readable; mimeType: string } | null>;
  remove(ref: string): Promise<void>;
}

export function gridFsIdCardStore(bucketName = 'idcards'): IdCardStore {
  const bucket = () => {
    const db = mongoose.connection.db;
    if (!db) throw new Error('MongoDB is not connected');
    return new mongo.GridFSBucket(db, { bucketName });
  };
  const toId = (ref: string) => (mongo.ObjectId.isValid(ref) ? new mongo.ObjectId(ref) : null);

  return {
    save(data, mimeType, filename) {
      return new Promise((resolve, reject) => {
        const upload = bucket().openUploadStream(filename, { metadata: { mimeType } });
        upload.once('error', reject);
        upload.once('finish', () => resolve(upload.id.toString()));
        upload.end(data);
      });
    },
    async open(ref) {
      const id = toId(ref);
      if (!id) return null;
      const b = bucket();
      const file = await b.find({ _id: id }).next();
      if (!file) return null;
      const mimeType =
        (file.metadata?.mimeType as string | undefined) ?? 'application/octet-stream';
      return { stream: b.openDownloadStream(id), mimeType };
    },
    async remove(ref) {
      const id = toId(ref);
      if (!id) return;
      try {
        await bucket().delete(id);
      } catch {
        // Already gone; nothing to do.
      }
    },
  };
}
