import { useState } from "react";
import type { FormEvent } from "react";
import axios from "axios";
import { AlertTriangle, CheckCircle2, Package, Plus, X } from "lucide-react";
import { api } from "../lib/api";
import { formatAmmanDateTime } from "../types/requests";
import type { ManagerSparePart, PurchaseApproval } from "../types/manager";
import {
  WORK_ORDER_STATUS_LABELS,
  WORK_ORDER_STATUS_STYLES,
} from "../types/workOrders";

interface ManagerInventoryTabProps {
  parts: ManagerSparePart[];
  approvals: PurchaseApproval[];
  onRefresh: () => Promise<void>;
  onNotice: (message: string) => void;
}

function getApiError(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const message = err.response?.data?.error;
    if (typeof message === "string") return message;
  }
  return fallback;
}

export function ManagerInventoryTab({
  parts,
  approvals,
  onRefresh,
  onNotice,
}: ManagerInventoryTabProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  // Reject approval inline state
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  // Restock amounts keyed by part_id
  const [restockDrafts, setRestockDrafts] = useState<Record<string, string>>(
    {},
  );

  // Edit threshold / metadata state
  const [editingPartId, setEditingPartId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editCode, setEditCode] = useState("");
  const [editMin, setEditMin] = useState("5");

  // Add new spare part form
  const [showAddPart, setShowAddPart] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCode, setNewCode] = useState("");
  const [newStock, setNewStock] = useState("0");
  const [newMin, setNewMin] = useState("5");

  async function handleApprove(approval: PurchaseApproval) {
    setError("");
    const shortfall = Math.max(
      0,
      approval.quantity_reserved - approval.quantity_in_stock,
    );
    setBusyId(`APPROVE_${approval.usage_id}`);

    try {
      const res = await api.patch<{
        shortfall_procured: number;
        stock_after: number;
      }>(`/api/manager/purchase-approvals/${approval.usage_id}/approve`, {
        approve_shortfall_purchase: shortfall > 0,
      });

      await onRefresh();
      onNotice(
        res.data.shortfall_procured > 0
          ? `Approved ${approval.quantity_reserved}x ${approval.part_name} for ${approval.work_order_code} (procured ${res.data.shortfall_procured} shortfall; stock now ${res.data.stock_after}).`
          : `Approved ${approval.quantity_reserved}x ${approval.part_name} for ${approval.work_order_code} (stock now ${res.data.stock_after}).`,
      );
    } catch (err) {
      setError(getApiError(err, "Unable to approve purchase request."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleRejectSubmit(approval: PurchaseApproval) {
    const trimmed = rejectReason.trim();
    if (!trimmed) {
      setError("Please enter a reason before rejecting this purchase request.");
      return;
    }

    setError("");
    setBusyId(`REJECT_${approval.usage_id}`);
    try {
      await api.patch(
        `/api/manager/purchase-approvals/${approval.usage_id}/reject`,
        { reason: trimmed },
      );
      setRejectingId(null);
      setRejectReason("");
      await onRefresh();
      onNotice(
        `Rejected purchase request for ${approval.part_name} on ${approval.work_order_code}.`,
      );
    } catch (err) {
      setError(getApiError(err, "Unable to reject purchase request."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestock(part: ManagerSparePart) {
    const raw = restockDrafts[part.part_id] ?? "10";
    const amount = Number.parseInt(raw, 10);
    if (!Number.isInteger(amount) || amount < 1 || amount > 100000) {
      setError("Restock amount must be a whole number between 1 and 100000.");
      return;
    }

    setError("");
    setBusyId(`RESTOCK_${part.part_id}`);
    try {
      await api.patch(`/api/manager/parts/${part.part_id}`, {
        restock_amount: amount,
      });
      await onRefresh();
      onNotice(`Restocked ${part.part_name} (+${amount}).`);
    } catch (err) {
      setError(getApiError(err, "Unable to restock spare part."));
    } finally {
      setBusyId(null);
    }
  }

  function startEditPart(part: ManagerSparePart) {
    setEditingPartId(part.part_id);
    setEditName(part.part_name);
    setEditCode(part.part_code || "");
    setEditMin(String(part.minimum_threshold));
    setError("");
  }

  async function handleSavePartEdit(partId: string) {
    const trimmedName = editName.trim();
    const minThreshold = Number.parseInt(editMin, 10);
    if (!trimmedName) {
      setError("Part name cannot be empty.");
      return;
    }
    if (!Number.isInteger(minThreshold) || minThreshold < 0) {
      setError("Minimum threshold must be 0 or more.");
      return;
    }

    setError("");
    setBusyId(`EDIT_${partId}`);
    try {
      await api.patch(`/api/manager/parts/${partId}`, {
        part_name: trimmedName,
        part_code: editCode.trim() || null,
        minimum_threshold: minThreshold,
      });
      setEditingPartId(null);
      await onRefresh();
      onNotice(`Updated spare part "${trimmedName}".`);
    } catch (err) {
      setError(getApiError(err, "Unable to update spare part."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleAddPart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = newName.trim();
    const qty = Number.parseInt(newStock, 10);
    const min = Number.parseInt(newMin, 10);

    if (!trimmedName) {
      setError("Part name is required.");
      return;
    }
    if (!Number.isInteger(qty) || qty < 0) {
      setError("Initial stock must be a whole number of 0 or more.");
      return;
    }
    if (!Number.isInteger(min) || min < 0) {
      setError("Minimum threshold must be a whole number of 0 or more.");
      return;
    }

    setError("");
    setBusyId("ADD_PART");
    try {
      await api.post("/api/manager/parts", {
        part_name: trimmedName,
        part_code: newCode.trim() || null,
        quantity_in_stock: qty,
        minimum_threshold: min,
      });
      setNewName("");
      setNewCode("");
      setNewStock("0");
      setNewMin("5");
      setShowAddPart(false);
      await onRefresh();
      onNotice(`Added spare part "${trimmedName}".`);
    } catch (err) {
      setError(getApiError(err, "Unable to create spare part."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            aria-label="Dismiss error"
            className="text-red-700 hover:text-red-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Purchase Approvals Queue */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Pending Purchase Approvals ({approvals.length})
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            Approving with a shortfall records procurement and fulfills the work
            order.
          </span>
        </div>

        {approvals.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
            No pending spare-part purchase approvals.
          </div>
        ) : (
          <div className="space-y-3">
            {approvals.map((approval) => {
              const shortfall = Math.max(
                0,
                approval.quantity_reserved - approval.quantity_in_stock,
              );
              const isRejecting = rejectingId === approval.usage_id;

              return (
                <div
                  key={approval.usage_id}
                  className="rounded-lg border border-amber-200 bg-amber-50/40 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">
                          {approval.part_name}
                        </span>
                        {approval.part_code && (
                          <span className="text-xs text-slate-500">
                            ({approval.part_code})
                          </span>
                        )}
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${WORK_ORDER_STATUS_STYLES[approval.work_order_status]}`}
                        >
                          {WORK_ORDER_STATUS_LABELS[approval.work_order_status]}
                        </span>
                      </div>
                      <p className="text-slate-700">
                        {approval.work_order_code} · {approval.request_code} ·{" "}
                        {approval.issue_type}
                        {approval.technician_name
                          ? ` · Tech: ${approval.technician_name}`
                          : ""}
                      </p>
                      <p className="text-xs text-slate-600">
                        Reserved: <strong>{approval.quantity_reserved}</strong>{" "}
                        · In stock:{" "}
                        <strong>{approval.quantity_in_stock}</strong>
                        {shortfall > 0 && (
                          <span className="ml-2 font-semibold text-amber-800">
                            Shortfall: {shortfall} unit(s)
                          </span>
                        )}
                        <span className="ml-2">
                          · Requested {formatAmmanDateTime(approval.updated_at)}
                        </span>
                      </p>
                    </div>

                    {!isRejecting && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => handleApprove(approval)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {busyId === `APPROVE_${approval.usage_id}`
                            ? "Approving..."
                            : shortfall > 0
                              ? `Approve & Procure (+${shortfall})`
                              : "Approve & Fulfill"}
                        </button>
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => {
                            setRejectingId(approval.usage_id);
                            setRejectReason("");
                            setError("");
                          }}
                          className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>

                  {isRejecting && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-amber-200 pt-3">
                      <input
                        type="text"
                        maxLength={500}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Reason for rejecting this purchase request..."
                        className="min-w-[240px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 outline-none focus:border-slate-900"
                      />
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => handleRejectSubmit(approval)}
                        className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-60"
                      >
                        {busyId === `REJECT_${approval.usage_id}`
                          ? "Rejecting..."
                          : "Confirm Reject"}
                      </button>
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => {
                          setRejectingId(null);
                          setRejectReason("");
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Spare Parts Inventory Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <Package className="h-5 w-5 text-slate-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Spare Parts Inventory ({parts.length})
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setShowAddPart((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            {showAddPart ? (
              <>
                <X className="h-4 w-4" />
                Close
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Add Part
              </>
            )}
          </button>
        </div>

        {showAddPart && (
          <form
            onSubmit={handleAddPart}
            className="grid grid-cols-1 gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4 sm:grid-cols-12"
          >
            <input
              type="text"
              required
              maxLength={150}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Part name (e.g., LED Ceiling Tube)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900 sm:col-span-4"
            />
            <input
              type="text"
              maxLength={40}
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="Code (optional)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900 sm:col-span-2"
            />
            <input
              type="number"
              min={0}
              max={1000000}
              value={newStock}
              onChange={(e) => setNewStock(e.target.value)}
              placeholder="Stock"
              aria-label="Initial stock"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900 sm:col-span-2"
            />
            <input
              type="number"
              min={0}
              max={100000}
              value={newMin}
              onChange={(e) => setNewMin(e.target.value)}
              placeholder="Min."
              aria-label="Minimum threshold"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900 sm:col-span-2"
            />
            <button
              type="submit"
              disabled={busyId !== null}
              className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 sm:col-span-2"
            >
              {busyId === "ADD_PART" ? "Saving..." : "Create"}
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Part</th>
                <th className="px-4 py-3">In Stock</th>
                <th className="px-4 py-3">Min.</th>
                <th className="px-4 py-3">Reserved / Used</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Restock</th>
                <th className="px-4 py-3 text-right">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {parts.map((part) => {
                const isOut = part.quantity_in_stock === 0;
                const isLow = part.quantity_in_stock <= part.minimum_threshold;
                const isEditing = editingPartId === part.part_id;

                return (
                  <tr key={part.part_id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      {isEditing ? (
                        <div className="flex flex-col gap-1.5">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="rounded border border-slate-300 px-2 py-1 text-sm"
                          />
                          <input
                            type="text"
                            value={editCode}
                            onChange={(e) => setEditCode(e.target.value)}
                            placeholder="Part code"
                            className="rounded border border-slate-300 px-2 py-1 text-xs"
                          />
                        </div>
                      ) : (
                        <>
                          <p className="font-medium text-slate-900">
                            {part.part_name}
                          </p>
                          <p className="text-xs text-slate-500">
                            {part.part_code || "No code"} · Updated{" "}
                            {formatAmmanDateTime(part.updated_at)}
                          </p>
                        </>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {part.quantity_in_stock}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          max={100000}
                          value={editMin}
                          onChange={(e) => setEditMin(e.target.value)}
                          className="w-20 rounded border border-slate-300 px-2 py-1 text-sm"
                        />
                      ) : (
                        part.minimum_threshold
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {part.total_reserved} reserved · {part.total_used} used
                    </td>
                    <td className="px-4 py-3">
                      {isOut ? (
                        <span className="inline-flex rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
                          Out of stock
                        </span>
                      ) : isLow ? (
                        <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                          Low stock
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                          In stock
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={100000}
                          aria-label={`Restock amount for ${part.part_name}`}
                          value={restockDrafts[part.part_id] ?? "10"}
                          onChange={(e) =>
                            setRestockDrafts((prev) => ({
                              ...prev,
                              [part.part_id]: e.target.value,
                            }))
                          }
                          className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        />
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => handleRestock(part)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                        >
                          {busyId === `RESTOCK_${part.part_id}`
                            ? "..."
                            : "+ Add"}
                        </button>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId !== null}
                            onClick={() => handleSavePartEdit(part.part_id)}
                            className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingPartId(null)}
                            className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startEditPart(part)}
                          className="text-xs font-medium text-slate-700 underline hover:text-slate-900"
                        >
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
