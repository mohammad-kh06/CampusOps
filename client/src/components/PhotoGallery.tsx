import { useEffect, useState } from "react";
import { Camera, ImageOff, Loader2, X } from "lucide-react";
import { api } from "../lib/api";
import { formatPhotoSize } from "../types/photos";
import type { PhotoEvidence } from "../types/photos";
import { formatAmmanDateTime } from "../types/requests";

interface PhotoThumbnailProps {
  photo: PhotoEvidence;
  fallbackLabel: string;
  onOpen: (photo: PhotoEvidence, src: string) => void;
}

function PhotoThumbnail({ photo, fallbackLabel, onOpen }: PhotoThumbnailProps) {
  const [state, setState] = useState<{ src: string | null; failed: boolean }>({
    src: null,
    failed: false,
  });

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;

    api
      .get<Blob>(photo.url, { responseType: "blob" })
      .then((res) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(res.data);
        setState({ src: objectUrl, failed: false });
      })
      .catch(() => {
        if (cancelled) return;
        setState({ src: null, failed: true });
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [photo.url]);

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      {state.failed ? (
        <div className="flex h-28 flex-col items-center justify-center gap-1 bg-slate-50 px-2 text-center text-xs text-slate-500">
          <ImageOff className="h-4 w-4 text-slate-400" />
          <span>Unable to load photo</span>
        </div>
      ) : !state.src ? (
        <div className="flex h-28 items-center justify-center bg-slate-50 text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            if (state.src) onOpen(photo, state.src);
          }}
          className="group relative block h-28 w-full overflow-hidden bg-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
          aria-label={`View photo: ${photo.caption || fallbackLabel}`}
        >
          <img
            src={state.src}
            alt={photo.caption || fallbackLabel}
            className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
          />
        </button>
      )}

      <div className="space-y-0.5 px-2.5 py-1.5 text-xs">
        {photo.caption ? (
          <p className="truncate font-medium text-slate-800">{photo.caption}</p>
        ) : (
          <p className="truncate text-slate-500">
            {formatPhotoSize(photo.file_size_bytes)}
          </p>
        )}
        <p className="text-[11px] text-slate-400 tabular-nums">
          {formatAmmanDateTime(photo.captured_at)}
        </p>
      </div>
    </div>
  );
}

interface PhotoGalleryProps {
  title: string;
  photos: PhotoEvidence[];
}

export function PhotoGallery({ title, photos }: PhotoGalleryProps) {
  const [activePhoto, setActivePhoto] = useState<{
    photo: PhotoEvidence;
    src: string;
  } | null>(null);

  useEffect(() => {
    if (!activePhoto) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setActivePhoto(null);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activePhoto]);

  if (!photos || photos.length === 0) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="mb-2.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
        <Camera className="h-3.5 w-3.5" />
        <span>
          {title} ({photos.length})
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
        {photos.map((photo) => (
          <PhotoThumbnail
            key={photo.photo_id}
            photo={photo}
            fallbackLabel={title}
            onOpen={(selected, src) => setActivePhoto({ photo: selected, src })}
          />
        ))}
      </div>

      {activePhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activePhoto.photo.caption || title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-[1px]"
          onClick={(e) => {
            e.stopPropagation();
            setActivePhoto(null);
          }}
        >
          <div
            className="relative w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {activePhoto.photo.caption || title}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {formatAmmanDateTime(activePhoto.photo.captured_at)} ·{" "}
                  {formatPhotoSize(activePhoto.photo.file_size_bytes)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActivePhoto(null)}
                aria-label="Close photo preview"
                className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex max-h-[75vh] items-center justify-center bg-slate-950 p-2">
              <img
                src={activePhoto.src}
                alt={activePhoto.photo.caption || title}
                className="max-h-[72vh] w-auto rounded object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
