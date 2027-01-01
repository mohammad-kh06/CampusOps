import { useState } from "react";
import type { FormEvent } from "react";
import axios from "axios";
import {
  Building2,
  CalendarClock,
  Pause,
  Play,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import type { Building, Room } from "../types/requests";
import {
  ASSET_CONDITION_OPTIONS,
  SCHEDULE_FREQUENCY_OPTIONS,
} from "../types/manager";
import type { MaintenanceSchedule, ManagerAsset } from "../types/manager";

function getApiError(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const message = err.response?.data?.error;
    if (typeof message === "string") return message;
  }
  return fallback;
}

interface ManagerSchedulesTabProps {
  schedules: MaintenanceSchedule[];
  assets: ManagerAsset[];
  onRefresh: () => Promise<void>;
  onNotice: (message: string) => void;
}

export function ManagerSchedulesTab({
  schedules,
  assets,
  onRefresh,
  onNotice,
}: ManagerSchedulesTabProps) {
  const activeAssets = assets.filter((asset) => asset.is_active);

  const [showForm, setShowForm] = useState(false);
  const [assetId, setAssetId] = useState("");
  const [frequency, setFrequency] = useState<string>("Monthly");
  const [nextDate, setNextDate] = useState("");
  const [notes, setNotes] = useState("");

  const [rescheduleId, setRescheduleId] = useState<string | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");

  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function handleCreateSchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!assetId || !nextDate) {
      setError("Please select an asset and checkup date.");
      return;
    }

    setError("");
    setBusyId("CREATE");
    try {
      await api.post("/api/manager/schedules", {
        asset_id: assetId,
        frequency,
        next_checkup_date: nextDate,
        notes: notes.trim() || null,
      });
      setAssetId("");
      setFrequency("Monthly");
      setNextDate("");
      setNotes("");
      setShowForm(false);
      await onRefresh();
      onNotice("Preventive maintenance schedule created.");
    } catch (err) {
      setError(getApiError(err, "Unable to create maintenance schedule."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleTogglePause(schedule: MaintenanceSchedule) {
    setError("");
    setBusyId(`PAUSE_${schedule.schedule_id}`);
    try {
      await api.patch(`/api/manager/schedules/${schedule.schedule_id}`, {
        is_paused: !schedule.is_paused,
      });
      await onRefresh();
      onNotice(
        schedule.is_paused
          ? `Resumed schedule for ${schedule.asset_name}.`
          : `Paused schedule for ${schedule.asset_name}.`,
      );
    } catch (err) {
      setError(getApiError(err, "Unable to update schedule status."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveReschedule(schedule: MaintenanceSchedule) {
    if (!rescheduleDate) {
      setError("Please pick a valid checkup date.");
      return;
    }

    setError("");
    setBusyId(`DATE_${schedule.schedule_id}`);
    try {
      await api.patch(`/api/manager/schedules/${schedule.schedule_id}`, {
        next_checkup_date: rescheduleDate,
      });
      setRescheduleId(null);
      await onRefresh();
      onNotice(
        `Updated next checkup date for ${schedule.asset_name} to ${rescheduleDate}.`,
      );
    } catch (err) {
      setError(getApiError(err, "Unable to reschedule checkup."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(schedule: MaintenanceSchedule) {
    setError("");
    setBusyId(`DEL_${schedule.schedule_id}`);
    try {
      await api.delete(`/api/manager/schedules/${schedule.schedule_id}`);
      await onRefresh();
      onNotice(`Deleted schedule for ${schedule.asset_name}.`);
    } catch (err) {
      setError(getApiError(err, "Unable to delete schedule."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-5 w-5 text-slate-600" />
          <h2 className="text-base font-semibold text-slate-900">
            Preventive Maintenance Schedules ({schedules.length})
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
        >
          {showForm ? (
            <>
              <X className="h-4 w-4" />
              Close
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" />
              New Schedule
            </>
          )}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mx-6 mt-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            aria-label="Dismiss error"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleCreateSchedule}
          className="grid grid-cols-1 gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4 sm:grid-cols-12"
        >
          <select
            required
            aria-label="Select asset"
            value={assetId}
            onChange={(e) => setAssetId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900 sm:col-span-4"
          >
            <option value="">Select active asset...</option>
            {activeAssets.map((asset) => (
              <option key={asset.asset_id} value={asset.asset_id}>
                {asset.asset_name} ({asset.building_code} - {asset.room_number})
              </option>
            ))}
          </select>

          <select
            aria-label="Frequency"
            value={frequency}
            onChange={(e) => setFrequency(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900 sm:col-span-2"
          >
            {SCHEDULE_FREQUENCY_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>

          <input
            type="date"
            required
            aria-label="Next checkup date"
            value={nextDate}
            onChange={(e) => setNextDate(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900 sm:col-span-3"
          />

          <input
            type="text"
            maxLength={1000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes (optional)"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900 sm:col-span-10"
          />

          <button
            type="submit"
            disabled={busyId !== null}
            className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 sm:col-span-2"
          >
            {busyId === "CREATE" ? "Saving..." : "Save"}
          </button>
        </form>
      )}

      {schedules.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">
          No preventive maintenance schedules yet. Create one to start tracking
          checkups.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Asset & Location</th>
                <th className="px-4 py-3">Frequency</th>
                <th className="px-4 py-3">Next Checkup</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Notes</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {schedules.map((schedule) => {
                const isRescheduling = rescheduleId === schedule.schedule_id;
                return (
                  <tr key={schedule.schedule_id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {schedule.asset_name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {schedule.building_code} - Room {schedule.room_number} ·{" "}
                        {schedule.category}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {schedule.frequency}
                    </td>
                    <td className="px-4 py-3">
                      {isRescheduling ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="date"
                            value={rescheduleDate}
                            onChange={(e) => setRescheduleDate(e.target.value)}
                            className="rounded border border-slate-300 px-2 py-1 text-xs"
                          />
                          <button
                            type="button"
                            disabled={busyId !== null}
                            onClick={() => handleSaveReschedule(schedule)}
                            className="rounded bg-slate-900 px-2 py-1 text-xs font-medium text-white"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setRescheduleId(null)}
                            className="text-xs text-slate-500 hover:text-slate-800"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setRescheduleId(schedule.schedule_id);
                            setRescheduleDate(schedule.next_checkup_date);
                          }}
                          className="font-medium text-slate-800 underline-offset-2 hover:underline"
                          title="Click to reschedule"
                        >
                          {schedule.next_checkup_date}
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {schedule.is_paused ? (
                        <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                          Paused
                        </span>
                      ) : schedule.is_overdue ? (
                        <span className="inline-flex rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
                          Overdue
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                          Active
                        </span>
                      )}
                    </td>
                    <td className="max-w-xs truncate px-4 py-3 text-xs text-slate-600">
                      {schedule.notes || "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => handleTogglePause(schedule)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                        >
                          {schedule.is_paused ? (
                            <>
                              <Play className="h-3 w-3" />
                              Resume
                            </>
                          ) : (
                            <>
                              <Pause className="h-3 w-3" />
                              Pause
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => handleDelete(schedule)}
                          aria-label={`Delete schedule for ${schedule.asset_name}`}
                          className="rounded border border-red-200 bg-white p-1 text-red-700 hover:bg-red-50 disabled:opacity-60"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

interface ManagerAssetsTabProps {
  assets: ManagerAsset[];
  buildings: Building[];
  rooms: Room[];
  onRefresh: () => Promise<void>;
  onNotice: (message: string) => void;
}

export function ManagerAssetsTab({
  assets,
  buildings,
  rooms,
  onRefresh,
  onNotice,
}: ManagerAssetsTabProps) {
  const [showForm, setShowForm] = useState(false);
  const [buildingId, setBuildingId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [assetName, setAssetName] = useState("");
  const [category, setCategory] = useState("");
  const [condition, setCondition] = useState<string>("GOOD");
  const [warrantyExpiry, setWarrantyExpiry] = useState("");

  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const filteredRooms = buildingId
    ? rooms.filter((room) => room.building_id === buildingId)
    : [];

  async function handleCreateAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!roomId || !assetName.trim() || !category.trim()) {
      setError("Room, asset name, and category are required.");
      return;
    }

    setError("");
    setBusyId("CREATE_ASSET");
    try {
      await api.post("/api/manager/assets", {
        room_id: roomId,
        asset_name: assetName.trim(),
        category: category.trim(),
        condition,
        warranty_expiry: warrantyExpiry || null,
      });
      setBuildingId("");
      setRoomId("");
      setAssetName("");
      setCategory("");
      setCondition("GOOD");
      setWarrantyExpiry("");
      setShowForm(false);
      await onRefresh();
      onNotice(`Registered asset "${assetName.trim()}".`);
    } catch (err) {
      setError(getApiError(err, "Unable to register asset."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleUpdateCondition(
    asset: ManagerAsset,
    nextCondition: string,
  ) {
    setError("");
    setBusyId(`COND_${asset.asset_id}`);
    try {
      await api.patch(`/api/manager/assets/${asset.asset_id}`, {
        condition: nextCondition,
      });
      await onRefresh();
      onNotice(
        `Updated condition for ${asset.asset_name} to ${nextCondition}.`,
      );
    } catch (err) {
      setError(getApiError(err, "Unable to update asset condition."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleActive(asset: ManagerAsset) {
    setError("");
    setBusyId(`ACT_${asset.asset_id}`);
    try {
      await api.patch(`/api/manager/assets/${asset.asset_id}`, {
        is_active: !asset.is_active,
      });
      await onRefresh();
      onNotice(
        asset.is_active
          ? `Deactivated ${asset.asset_name}.`
          : `Reactivated ${asset.asset_name}.`,
      );
    } catch (err) {
      setError(getApiError(err, "Unable to update asset status."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
        <div className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-slate-600" />
          <h2 className="text-base font-semibold text-slate-900">
            Campus Assets ({assets.length})
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
        >
          {showForm ? (
            <>
              <X className="h-4 w-4" />
              Close
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" />
              Register Asset
            </>
          )}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mx-6 mt-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            aria-label="Dismiss error"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleCreateAsset}
          className="grid grid-cols-1 gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4 sm:grid-cols-12"
        >
          <select
            required
            aria-label="Building"
            value={buildingId}
            onChange={(e) => {
              setBuildingId(e.target.value);
              setRoomId("");
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900 sm:col-span-3"
          >
            <option value="">Select building...</option>
            {buildings.map((b) => (
              <option key={b.building_id} value={b.building_id}>
                {b.building_code} — {b.building_name}
              </option>
            ))}
          </select>

          <select
            required
            aria-label="Room"
            disabled={!buildingId}
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900 disabled:bg-slate-100 sm:col-span-3"
          >
            <option value="">
              {buildingId ? "Select room..." : "Select building first"}
            </option>
            {filteredRooms.map((r) => (
              <option key={r.room_id} value={r.room_id}>
                Room {r.room_number} ({r.room_type})
              </option>
            ))}
          </select>

          <input
            type="text"
            required
            maxLength={150}
            value={assetName}
            onChange={(e) => setAssetName(e.target.value)}
            placeholder="Asset name"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900 sm:col-span-3"
          />

          <input
            type="text"
            required
            maxLength={80}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Category (e.g., HVAC)"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900 sm:col-span-3"
          />

          <select
            aria-label="Condition"
            value={condition}
            onChange={(e) => setCondition(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900 sm:col-span-4"
          >
            {ASSET_CONDITION_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option.replace(/_/g, " ")}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Warranty expiry date"
            value={warrantyExpiry}
            onChange={(e) => setWarrantyExpiry(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900 sm:col-span-5"
          />

          <button
            type="submit"
            disabled={busyId !== null}
            className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 sm:col-span-3"
          >
            {busyId === "CREATE_ASSET" ? "Saving..." : "Save Asset"}
          </button>
        </form>
      )}

      {assets.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">
          No assets registered yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Asset</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Condition</th>
                <th className="px-4 py-3">Warranty Expiry</th>
                <th className="px-4 py-3">Schedules</th>
                <th className="px-4 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {assets.map((asset) => (
                <tr key={asset.asset_id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">
                      {asset.asset_name}
                    </p>
                    <p className="text-xs text-slate-500">{asset.category}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {asset.building_code} - Room {asset.room_number}
                  </td>
                  <td className="px-4 py-3">
                    <select
                      aria-label={`Condition for ${asset.asset_name}`}
                      disabled={busyId !== null}
                      value={asset.condition}
                      onChange={(e) =>
                        handleUpdateCondition(asset, e.target.value)
                      }
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs outline-none focus:border-slate-900 disabled:opacity-60"
                    >
                      {!ASSET_CONDITION_OPTIONS.includes(
                        asset.condition as (typeof ASSET_CONDITION_OPTIONS)[number],
                      ) && (
                        <option value={asset.condition}>
                          {asset.condition}
                        </option>
                      )}
                      {ASSET_CONDITION_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {option.replace(/_/g, " ")}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {asset.warranty_expiry || "—"}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {asset.active_schedule_count} active
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => handleToggleActive(asset)}
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset disabled:opacity-60 ${
                        asset.is_active
                          ? "bg-emerald-50 text-emerald-700 ring-emerald-200 hover:bg-emerald-100"
                          : "bg-slate-100 text-slate-600 ring-slate-300 hover:bg-slate-200"
                      }`}
                    >
                      {asset.is_active ? "Active" : "Inactive"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
