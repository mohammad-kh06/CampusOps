export interface PhotoEvidence {
  photo_id: string;
  request_id: string | null;
  work_order_id: string | null;
  stage: "ISSUE_REPORT" | "COMPLETION_PROOF";
  mime_type: "image/jpeg" | "image/png" | "image/webp";
  file_size_bytes: number;
  caption: string | null;
  captured_at: string;
  url: string;
}

export interface PendingPhoto {
  id: string;
  file: File;
  previewUrl: string;
  caption: string;
}

export const MAX_PHOTO_COUNT = 5;
export const MAX_PHOTO_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_PHOTO_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const ALLOWED_PHOTO_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];

export function createPendingPhotoId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function formatPhotoSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validatePhotoFile(file: File): string | null {
  const mime = file.type.toLowerCase();
  const hasValidExt = ALLOWED_PHOTO_EXTENSIONS.some((ext) =>
    file.name.toLowerCase().endsWith(ext),
  );

  if (
    !ALLOWED_PHOTO_MIME_TYPES.includes(
      mime as (typeof ALLOWED_PHOTO_MIME_TYPES)[number],
    ) ||
    !hasValidExt
  ) {
    return `"${file.name}" is not a supported image. Use JPG, PNG, or WebP.`;
  }

  if (file.size === 0) {
    return `"${file.name}" is empty.`;
  }

  if (file.size > MAX_PHOTO_SIZE_BYTES) {
    return `"${file.name}" exceeds the 5 MB limit (${formatPhotoSize(file.size)}).`;
  }

  return null;
}

export function revokePendingPhotos(photos: PendingPhoto[]): void {
  for (const photo of photos) {
    URL.revokeObjectURL(photo.previewUrl);
  }
}
