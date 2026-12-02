import { randomBytes } from 'crypto';
import path from 'path';
import { Readable } from 'stream';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { env } from '../config/env';

export const s3Client = new S3Client({
  endpoint: env.s3.endpoint,
  region: env.s3.region,
  credentials: {
    accessKeyId: env.s3.accessKeyId,
    secretAccessKey: env.s3.secretAccessKey,
  },
  forcePathStyle: true,
});

export function generateStorageKey(prefix: 'produk' | 'bukti', originalname: string): string {
  const ext = path.extname(originalname).toLowerCase() || '.jpg';
  return `${prefix}/${prefix}_${Date.now()}_${randomBytes(16).toString('hex')}${ext}`;
}

export async function uploadPhoto(key: string, buffer: Buffer, contentType: string): Promise<string> {
  await s3Client.send(
    new PutObjectCommand({
      Bucket: env.s3.bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
    }),
  );
  return key;
}

export async function deletePhoto(key: string): Promise<void> {
  await s3Client.send(
    new DeleteObjectCommand({
      Bucket: env.s3.bucket,
      Key: key,
    }),
  );
}

export async function getPhotoStream(key: string): Promise<{
  stream: Readable;
  contentType?: string;
  contentLength?: number;
}> {
  const response = await s3Client.send(
    new GetObjectCommand({
      Bucket: env.s3.bucket,
      Key: key,
    }),
  );
  if (!response.Body) {
    const err = new Error('Empty S3 object body') as Error & { name: string };
    err.name = 'NoSuchKey';
    throw err;
  }

  const stream = response.Body instanceof Readable
    ? response.Body
    : Readable.fromWeb(response.Body.transformToWebStream() as Parameters<typeof Readable.fromWeb>[0]);

  return {
    stream,
    contentType: response.ContentType,
    contentLength: response.ContentLength,
  };
}

export async function getPhotoBuffer(key: string): Promise<{
  buffer: Buffer;
  contentType?: string;
}> {
  const response = await s3Client.send(
    new GetObjectCommand({
      Bucket: env.s3.bucket,
      Key: key,
    }),
  );
  if (!response.Body) {
    const err = new Error('Empty S3 object body') as Error & { name: string };
    err.name = 'NoSuchKey';
    throw err;
  }
  const bytes = await response.Body.transformToByteArray();
  return {
    buffer: Buffer.from(bytes),
    contentType: response.ContentType,
  };
}

export function isS3NotFoundError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
  return (
    err.name === 'NoSuchKey' ||
    err.name === 'NotFound' ||
    err.Code === 'NoSuchKey' ||
    err.$metadata?.httpStatusCode === 404
  );
}
