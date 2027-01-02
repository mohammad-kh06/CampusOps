import { useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import {
  createPendingPhotoId,
  formatPhotoSize,
  MAX_PHOTO_COUNT,
  validatePhotoFile,
} from "../types/photos";
import type { PendingPhoto } from "../types/photos";

interface PhotoUploadInputProps {
  photos: PendingPhoto[];
  onChange: (next: PendingPhoto[]) => void;
  disabled?: boolean;
  label?: string;
  helperText?: string;
  maxCount?: number;
}

export function PhotoUploadInput({
  photos,
  onChange,
  disabled = false,
  label = "Photos (optional)",
  helperText = "JPG, PNG, or WebP · Max 5 MB each · Up to 5 photos",
  maxCount = MAX_PHOTO_COUNT,
}: PhotoUploadInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [validationError, setValidationError] = useState("");

  function handleFilesSelected(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;

    setValidationError("");
    const incoming = Array.from(fileList);
    const remaining = maxCount - photos.length;

    if (remaining <= 0) {
      setValidationError(`You can attach up to ${maxCount} photos.`);
      return;
    }

    const errors: string[] = [];
    const accepted: PendingPhoto[] = [];

    for (const file of incoming) {
      if (accepted.length >= remaining) {
        errors.push(`Only ${maxCount} photos can be attached at once.`);
        break;
      }

      const err = validatePhotoFile(file);
      if (err) {
        errors.push(err);
        continue;
      }

      accepted.push({
        id: createPendingPhotoId(),
        file,
        previewUrl: URL.createObjectURL(file),
        caption: "",
      });
    }

    if (errors.length > 0) {
      setValidationError(errors[0]);
    }

    if (accepted.length > 0) {
      onChange([...photos, ...accepted]);
    }
  }

  function handleRemove(id: string) {
    const target = photos.find((item) => item.id === id);
    if (target) {
      URL.revokeObjectURL(target.previewUrl);
    }
    setValidationError("");
    onChange(photos.filter((item) => item.id !== id));
  }

  function handleCaptionChange(id: string, caption: string) {
    onChange(
      photos.map((item) =>
        item.id === id ? { ...item, caption: caption.slice(0, 250) } : item,
      ),
    );
  }

  const canAddMore = photos.length < maxCount && !disabled;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label className="block text-sm font-medium text-slate-700">
            {label}
          </label>
          <p className="text-xs text-slate-500">{helperText}</p>
        </div>

        <button
          type="button"
          disabled={!canAddMore}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <ImagePlus className="h-4 w-4" />
          Add Photos ({photos.length}/{maxCount})
        </button>

        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          disabled={!canAddMore}
          onChange={(e) => {
            handleFilesSelected(e.target.files);
            e.target.value = "";
          }}
          className="sr-only"
        />
      </div>

      {validationError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
        >
          {validationError}
        </div>
      )}

      {photos.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {photos.map((photo) => (
            <div
              key={photo.id}
              className="overflow-hidden rounded-lg border border-slate-200 bg-white"
            >
              <div className="relative h-28 bg-slate-100">
                <img
                  src={photo.previewUrl}
                  alt={photo.file.name}
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => handleRemove(photo.id)}
                  aria-label={`Remove ${photo.file.name}`}
                  className="absolute top-1.5 right-1.5 rounded-full bg-slate-950/75 p-1 text-white transition hover:bg-slate-950 disabled:opacity-60"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="space-y-1.5 p-2.5">
                <p
                  className="truncate text-xs font-medium text-slate-800"
                  title={photo.file.name}
                >
                  {photo.file.name}
                </p>
                <p className="text-[11px] text-slate-500">
                  {formatPhotoSize(photo.file.size)}
                </p>
                <input
                  type="text"
                  maxLength={250}
                  disabled={disabled}
                  value={photo.caption}
                  onChange={(e) =>
                    handleCaptionChange(photo.id, e.target.value)
                  }
                  placeholder="Optional caption"
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 outline-none focus:border-slate-900"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
