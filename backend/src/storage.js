import { randomUUID } from 'node:crypto';
import { DeleteObjectCommand, GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export const MAX_BYTES = 5242880;
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const CONTENT_TYPES = Object.keys(EXT);

export function createStorage(config) {
  const bucket = config.s3Bucket;
  const client = bucket ? new S3Client({ region: config.awsRegion }) : null;
  return {
    enabled: Boolean(bucket),
    async presignUpload(contentType) {
      const key = `uploads/${randomUUID()}.${EXT[contentType]}`;
      const { url, fields } = await createPresignedPost(client, {
        Bucket: bucket,
        Key: key,
        Conditions: [['content-length-range', 1, MAX_BYTES], { 'Content-Type': contentType }],
        Fields: { 'Content-Type': contentType },
        Expires: 300,
      });
      return { url, fields, key, maxBytes: MAX_BYTES };
    },
    async signedGetUrl(key) {
      if (!client || !key) return null;
      try {
        return await getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: 900 });
      } catch (err) {
        console.error(JSON.stringify({ level: 'error', msg: 'presign get failed', error: err.message }));
        return null;
      }
    },
    async deleteObject(key) {
      if (!client || !key) return;
      try {
        await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
      } catch (err) {
        console.error(JSON.stringify({ level: 'error', msg: 's3 delete failed', key, error: err.message }));
      }
    },
  };
}
