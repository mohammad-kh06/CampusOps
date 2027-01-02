import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import axios from "axios";
import { AlertTriangle } from "lucide-react";
import { PhotoUploadInput } from "./PhotoUploadInput";
import { api } from "../lib/api";
import { revokePendingPhotos } from "../types/photos";
import type { PendingPhoto } from "../types/photos";
import { ISSUE_TYPE_OPTIONS, URGENCY_LABELS } from "../types/requests";
import type {
  Asset,
  Building,
  CreateRequestPayload,
  Room,
  UrgencyLevel,
} from "../types/requests";

interface ServiceRequestFormProps {
  buildings: Building[];
  rooms: Room[];
  assets: Asset[];
  defaultContact: string;
  onCreated: (requestCode: string) => Promise<void>;
  onCancel: () => void;
}

const URGENCY_OPTIONS: UrgencyLevel[] = [
  "LOW",
  "MEDIUM",
  "HIGH",
  "SAFETY_CRITICAL",
];

export function ServiceRequestForm({
  buildings,
  rooms,
  assets,
  defaultContact,
  onCreated,
  onCancel,
}: ServiceRequestFormProps) {
  const [buildingId, setBuildingId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [assetId, setAssetId] = useState("");
  const [issueType, setIssueType] = useState<string>(ISSUE_TYPE_OPTIONS[0]);
  const [urgencyLevel, setUrgencyLevel] = useState<UrgencyLevel>("MEDIUM");
  const [preferredContact, setPreferredContact] = useState(defaultContact);
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<PendingPhoto[]>([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const photosRef = useRef<PendingPhoto[]>([]);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  useEffect(() => {
    return () => {
      revokePendingPhotos(photosRef.current);
    };
  }, []);

  const filteredRooms = rooms.filter((room) => room.building_id === buildingId);
  const filteredAssets = assets.filter((asset) => asset.room_id === roomId);

  function handleBuildingChange(nextBuildingId: string) {
    setBuildingId(nextBuildingId);
    setRoomId("");
    setAssetId("");
  }

  function handleRoomChange(nextRoomId: string) {
    setRoomId(nextRoomId);
    setAssetId("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!roomId) {
      setError("Please select a building and room.");
      return;
    }

    const trimmedDescription = description.trim();
    const trimmedContact = preferredContact.trim();

    setSubmitting(true);
    try {
      let requestCode: string;

      if (photos.length > 0) {
        const formData = new FormData();
        formData.append("room_id", roomId);
        if (assetId) {
          formData.append("asset_id", assetId);
        }
        formData.append("issue_type", issueType);
        formData.append("description", trimmedDescription);
        formData.append("preferred_contact", trimmedContact);
        formData.append("urgency_level", urgencyLevel);

        for (const photo of photos) {
          formData.append("photos", photo.file);
        }
        formData.append(
          "captions",
          JSON.stringify(photos.map((photo) => photo.caption.trim())),
        );

        const res = await api.post<{ request: { request_code: string } }>(
          "/api/requests",
          formData,
          { headers: { "Content-Type": "multipart/form-data" } },
        );
        requestCode = res.data.request.request_code;
      } else {
        const payload: CreateRequestPayload = {
          room_id: roomId,
          asset_id: assetId || null,
          issue_type: issueType,
          description: trimmedDescription,
          preferred_contact: trimmedContact,
          urgency_level: urgencyLevel,
        };

        const res = await api.post<{ request: { request_code: string } }>(
          "/api/requests",
          payload,
        );
        requestCode = res.data.request.request_code;
      }

      revokePendingPhotos(photos);
      photosRef.current = [];
      setPhotos([]);
      await onCreated(requestCode);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const message = err.response?.data?.error;
        setError(
          typeof message === "string"
            ? message
            : "Unable to submit request. Please try again.",
        );
      } else {
        setError("Unable to submit request. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="mb-5 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            New Service Request
          </h2>
          <p className="text-sm text-slate-600">
            Report a campus facility or equipment issue.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <label
            htmlFor="req-building"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Building
          </label>
          <select
            id="req-building"
            required
            value={buildingId}
            onChange={(e) => handleBuildingChange(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
          >
            <option value="">Select building...</option>
            {buildings.map((building) => (
              <option key={building.building_id} value={building.building_id}>
                {building.building_code} - {building.building_name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="req-room"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Room
          </label>
          <select
            id="req-room"
            required
            disabled={!buildingId}
            value={roomId}
            onChange={(e) => handleRoomChange(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
          >
            <option value="">
              {buildingId ? "Select room..." : "Select building first"}
            </option>
            {filteredRooms.map((room) => (
              <option key={room.room_id} value={room.room_id}>
                {room.room_number} ({room.room_type})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="req-asset"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Asset (optional)
          </label>
          <select
            id="req-asset"
            disabled={!roomId || filteredAssets.length === 0}
            value={assetId}
            onChange={(e) => setAssetId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
          >
            <option value="">
              {!roomId
                ? "Select room first"
                : filteredAssets.length === 0
                  ? "No registered assets"
                  : "General room issue"}
            </option>
            {filteredAssets.map((asset) => (
              <option key={asset.asset_id} value={asset.asset_id}>
                {asset.asset_name} ({asset.category})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <label
            htmlFor="req-issue-type"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Issue Type
          </label>
          <select
            id="req-issue-type"
            required
            value={issueType}
            onChange={(e) => setIssueType(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
          >
            {ISSUE_TYPE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="req-urgency"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Urgency Level
          </label>
          <select
            id="req-urgency"
            required
            value={urgencyLevel}
            onChange={(e) => setUrgencyLevel(e.target.value as UrgencyLevel)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
          >
            {URGENCY_OPTIONS.map((level) => (
              <option key={level} value={level}>
                {URGENCY_LABELS[level]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="req-contact"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Preferred Contact
          </label>
          <input
            id="req-contact"
            type="text"
            required
            maxLength={120}
            value={preferredContact}
            onChange={(e) => setPreferredContact(e.target.value)}
            placeholder="Email or phone number"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
          />
        </div>
      </div>

      {urgencyLevel === "SAFETY_CRITICAL" && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Submitting a Safety Critical request automatically creates an
            immediate escalation alert for facilities staff.
          </span>
        </div>
      )}

      <div className="mt-4">
        <div className="mb-1 flex items-center justify-between">
          <label
            htmlFor="req-description"
            className="text-sm font-medium text-slate-700"
          >
            Description
          </label>
          <span className="text-xs text-slate-500">
            {description.length}/2000
          </span>
        </div>
        <textarea
          id="req-description"
          required
          rows={3}
          maxLength={2000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe what happened and where inside the room it is located..."
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
        />
      </div>

      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
        <PhotoUploadInput
          photos={photos}
          onChange={setPhotos}
          disabled={submitting}
          label="Issue Photos (optional)"
        />
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      <div className="mt-5 flex justify-end">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? "Submitting..." : "Submit Request"}
        </button>
      </div>
    </form>
  );
}
