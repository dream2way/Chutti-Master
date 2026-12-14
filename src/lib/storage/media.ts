import { randomUUID } from 'crypto';
import { isSupabaseAdminConfigured } from '@/config/env';
import {
  ensureSupabaseUserProfile,
  resetVerifiedSupabaseProfiles,
} from '@/lib/database/ensure-profile';
import {
  assertLocalDevDatabaseFallback,
  supabaseRestFetch,
  supabaseStorageDelete,
  supabaseStorageUpload,
} from '@/lib/database/supabase';
import { BadRequestError, ForbiddenError, NotFoundError } from '@/lib/security/api-response';
import { logServerEvent } from '@/lib/security/logger';

export const MAX_HOMEWORK_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_VOICE_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_CURRICULUM_PDF_BYTES = 10 * 1024 * 1024; // 10 MB
export const DEFAULT_MEDIA_RETENTION_DAYS = 7;

export type MediaKind = 'homework_image' | 'voice_audio';

export interface PrivateMediaRecord {
  id: string;
  ownerUserId: string;
  bucket: 'homework-uploads' | 'voice-media';
  kind: MediaKind;
  mimeType: string;
  sizeBytes: number;
  retainedUntil: string;
  createdAt: string;
  deletedAt?: string;
}

const localMediaStore = new Map<string, PrivateMediaRecord>();

function decodeBase64Payload(base64OrDataUrl: string): Uint8Array {
  const cleaned = base64OrDataUrl.includes(',')
    ? base64OrDataUrl.split(',')[1] ?? ''
    : base64OrDataUrl;

  if (!/^[A-Za-z0-9+/=\r\n]+$/.test(cleaned.trim())) {
    throw new BadRequestError('Uploaded file is not valid base64 data.');
  }

  const buf = Buffer.from(cleaned.trim(), 'base64');
  if (buf.length === 0) {
    throw new BadRequestError('Uploaded file cannot be empty.');
  }
  return new Uint8Array(buf);
}

function hasValidImageSignature(bytes: Uint8Array, mimeType: string): boolean {
  if (bytes.length < 4) return false;
  // PNG: 89 50 4E 47
  if (mimeType === 'image/png') {
    return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  }
  // JPEG: FF D8 FF
  if (mimeType === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  // WEBP: RIFF....WEBP
  if (mimeType === 'image/webp') {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

interface SupabaseMediaEventRow {
  id: string;
  student_user_id: string;
  metadata?: Partial<PrivateMediaRecord> & { storagePath?: string };
  created_at: string;
}

/**
 * Validates private student image uploads (MIME, magic-byte header, size limit),
 * stores bytes in Supabase private Storage ('homework-uploads') + metadata in learning_events,
 * and falls back to local dev store when Supabase admin is not configured.
 */
export async function validateAndStoreHomeworkImage(params: {
  ownerUserId: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  base64Data: string;
  requestId: string;
}): Promise<PrivateMediaRecord> {
  const bytes = decodeBase64Payload(params.base64Data);
  if (bytes.byteLength > MAX_HOMEWORK_IMAGE_BYTES) {
    throw new BadRequestError('Homework image must be 5 MB or smaller.');
  }

  if (!hasValidImageSignature(bytes, params.mimeType)) {
    throw new BadRequestError('Image file content does not match the declared image format.');
  }

  const now = new Date();
  const retainedUntil = new Date(
    now.getTime() + DEFAULT_MEDIA_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  const record: PrivateMediaRecord = {
    id: `media-${randomUUID().slice(0, 12)}`,
    ownerUserId: params.ownerUserId,
    bucket: 'homework-uploads',
    kind: 'homework_image',
    mimeType: params.mimeType,
    sizeBytes: bytes.byteLength,
    retainedUntil,
    createdAt: now.toISOString(),
  };

  let persisted = false;
  if (isSupabaseAdminConfigured()) {
    const ext =
      params.mimeType === 'image/png'
        ? 'png'
        : params.mimeType === 'image/webp'
          ? 'webp'
          : 'jpg';
    const storagePath = `${params.ownerUserId}/${record.id}.${ext}`;

    try {
      await ensureSupabaseUserProfile({ userId: params.ownerUserId }, params.requestId);
      const uploadRes = await supabaseStorageUpload(
        'homework-uploads',
        storagePath,
        bytes,
        params.mimeType,
      );

      if (uploadRes.status >= 200 && uploadRes.status < 300) {
        const metaRes = await supabaseRestFetch('learning_events', {
          method: 'POST',
          useServiceRole: true,
          prefer: 'return=minimal',
          body: {
            student_user_id: params.ownerUserId,
            event_type: 'media_homework_upload',
            subject_name: 'homework-uploads',
            metadata: { ...record, storagePath },
          },
        });
        if (metaRes.status >= 200 && metaRes.status < 300) {
          persisted = true;
        } else {
          await supabaseStorageDelete('homework-uploads', storagePath).catch(() => undefined);
          logServerEvent('warn', 'media.metadata_persist_failed', {
            requestId: params.requestId,
            mediaId: record.id,
            status: metaRes.status,
          });
        }
      } else {
        logServerEvent('warn', 'media.storage_upload_failed', {
          requestId: params.requestId,
          mediaId: record.id,
          status: uploadRes.status,
        });
      }
    } catch (error) {
      logServerEvent('warn', 'media.storage_upload_failed', {
        requestId: params.requestId,
        mediaId: record.id,
        message: error instanceof Error ? error.message : 'Storage upload failed',
      });
    }

    if (!persisted) {
      assertLocalDevDatabaseFallback('Media storage');
    }
  }

  if (!persisted) {
    localMediaStore.set(record.id, record);
  }

  logServerEvent('info', 'media.homework_image_validated', {
    requestId: params.requestId,
    mediaId: record.id,
    ownerUserId: params.ownerUserId,
    sizeBytes: record.sizeBytes,
    persisted,
  });

  return record;
}

export async function listStudentMedia(
  ownerUserId: string,
  options?: { limit?: number },
): Promise<PrivateMediaRecord[]> {
  const nowMs = Date.now();
  const limit = Math.max(1, Math.min(options?.limit ?? 50, 500));

  if (isSupabaseAdminConfigured()) {
    try {
      const res = await supabaseRestFetch<SupabaseMediaEventRow[]>(
        `learning_events?select=id,student_user_id,metadata,created_at&student_user_id=eq.${encodeURIComponent(ownerUserId)}&event_type=eq.media_homework_upload&order=created_at.desc&limit=${limit}`,
        { method: 'GET', useServiceRole: true },
      );

      if (res.status >= 200 && res.status < 300 && Array.isArray(res.data)) {
        const items: PrivateMediaRecord[] = [];
        for (const row of res.data) {
          const meta = row.metadata;
          if (!meta?.id || meta.deletedAt) continue;
          const retainedUntil = meta.retainedUntil ?? new Date(nowMs + 86_400_000).toISOString();
          if (new Date(retainedUntil).getTime() <= nowMs) continue;
          items.push({
            id: meta.id,
            ownerUserId: meta.ownerUserId ?? row.student_user_id,
            bucket: meta.bucket ?? 'homework-uploads',
            kind: meta.kind ?? 'homework_image',
            mimeType: meta.mimeType ?? 'image/png',
            sizeBytes: Number(meta.sizeBytes ?? 0),
            retainedUntil,
            createdAt: meta.createdAt ?? row.created_at,
          });
        }
        return items;
      }
    } catch {
      // Fall through to non-production guard
    }
    assertLocalDevDatabaseFallback('Media storage');
  }

  return Array.from(localMediaStore.values()).filter(
    (m) =>
      m.ownerUserId === ownerUserId &&
      !m.deletedAt &&
      new Date(m.retainedUntil).getTime() > nowMs,
  );
}

export async function deleteStudentMedia(
  mediaId: string,
  requesterUserId: string,
  requestId: string,
): Promise<{ deleted: boolean; id: string }> {
  if (isSupabaseAdminConfigured()) {
    let queriedOk = false;
    try {
      const res = await supabaseRestFetch<SupabaseMediaEventRow[]>(
        `learning_events?select=id,student_user_id,metadata&event_type=eq.media_homework_upload&metadata->>id=eq.${encodeURIComponent(mediaId)}&limit=1`,
        { method: 'GET', useServiceRole: true },
      );

      if (res.status >= 200 && res.status < 300 && Array.isArray(res.data)) {
        queriedOk = true;
        if (res.data.length > 0) {
          const row = res.data[0];
          if (row.student_user_id !== requesterUserId) {
            throw new ForbiddenError('You can delete only your own uploaded media.');
          }
          const storagePath = row.metadata?.storagePath;
          if (storagePath) {
            await supabaseStorageDelete('homework-uploads', storagePath).catch(() => undefined);
          }
          const delRes = await supabaseRestFetch(
            `learning_events?id=eq.${encodeURIComponent(row.id)}`,
            { method: 'DELETE', useServiceRole: true, prefer: 'return=minimal' },
          );
          if (delRes.status >= 200 && delRes.status < 300) {
            localMediaStore.delete(mediaId);
            logServerEvent('info', 'media.deleted', {
              requestId,
              mediaId,
              ownerUserId: requesterUserId,
            });
            return { deleted: true, id: mediaId };
          }
          queriedOk = false;
        }
      }
    } catch (error) {
      if (error instanceof ForbiddenError) {
        throw error;
      }
    }

    if (queriedOk) {
      const localRecord = localMediaStore.get(mediaId);
      if (!localRecord || localRecord.deletedAt) {
        throw new NotFoundError('Media record not found.');
      }
    } else {
      assertLocalDevDatabaseFallback('Media storage');
    }
  }

  const record = localMediaStore.get(mediaId);
  if (!record || record.deletedAt) {
    throw new NotFoundError('Media record not found.');
  }
  if (record.ownerUserId !== requesterUserId) {
    throw new ForbiddenError('You can delete only your own uploaded media.');
  }

  record.deletedAt = new Date().toISOString();
  logServerEvent('info', 'media.deleted', {
    requestId,
    mediaId,
    ownerUserId: requesterUserId,
  });

  return { deleted: true, id: mediaId };
}

export function validatePdfPayload(base64Data: string): Uint8Array {
  const bytes = decodeBase64Payload(base64Data);
  if (bytes.byteLength > MAX_CURRICULUM_PDF_BYTES) {
    throw new BadRequestError('Curriculum PDF must be 10 MB or smaller.');
  }
  const hasPdfHeader =
    bytes.length >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d; // -
  if (!hasPdfHeader) {
    throw new BadRequestError('Uploaded file is not a valid PDF document (%PDF- header missing).');
  }
  return bytes;
}

export function resetLocalMediaStore(): void {
  localMediaStore.clear();
  resetVerifiedSupabaseProfiles();
}
