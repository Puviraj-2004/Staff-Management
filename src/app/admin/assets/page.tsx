"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  History,
  Laptop,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useActionLock } from "@/lib/useActionLock";

interface AssetHistoryRow {
  id: number;
  assignedDate: string;
  conditionAtIssue: string;
  returnedDate: string | null;
  conditionAtReturn: string | null;
  remarks: string | null;
  staff: { id: number; name: string; staffCode: string } | null;
}

interface OfficeAssetRow {
  id: number;
  assetCode: string;
  name: string;
  category: string;
  serialNumber: string | null;
  condition: string;
  status: "AVAILABLE" | "ASSIGNED" | "MAINTENANCE" | "RETIRED";
  notes: string | null;
  holder: { id: number; name: string; staffCode: string; designation: string } | null;
  history: AssetHistoryRow[];
}

const ASSET_CATEGORIES = [
  "Laptop",
  "Charger / Adapter",
  "Monitor",
  "Mobile / Test Device",
  "Keyboard & Mouse",
  "ID Card / Access Tag",
  "Headset",
  "Other",
];

export default function AdminAssetsPage() {
  const [assets, setAssets] = useState<OfficeAssetRow[]>([]);
  const [staffList, setStaffList] = useState<
    { id: number; name: string; staffCode: string; designation: string }[]
  >([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const addDialogRef = useRef<HTMLDialogElement>(null);
  const assignDialogRef = useRef<HTMLDialogElement>(null);
  const returnDialogRef = useRef<HTMLDialogElement>(null);
  const historyDialogRef = useRef<HTMLDialogElement>(null);

  const [selectedAsset, setSelectedAsset] = useState<OfficeAssetRow | null>(null);
  const [assetToDelete, setAssetToDelete] = useState<OfficeAssetRow | null>(null);
  const { runLocked } = useActionLock();

  // Add form
  const [assetName, setAssetName] = useState("");
  const [assetCategory, setAssetCategory] = useState("Laptop");
  const [serialNumber, setSerialNumber] = useState("");
  const [condition, setCondition] = useState("New");
  const [notes, setNotes] = useState("");

  // Assign form
  const [assignUserId, setAssignUserId] = useState("");
  const [assignCondition, setAssignCondition] = useState("Good");
  const [assignRemarks, setAssignRemarks] = useState("");

  // Return form
  const [returnCondition, setReturnCondition] = useState("Good");
  const [returnNextStatus, setReturnNextStatus] = useState<
    "AVAILABLE" | "MAINTENANCE" | "RETIRED"
  >("AVAILABLE");
  const [returnRemarks, setReturnRemarks] = useState("");

  const loadAssets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/assets", { cache: "no-store" });
      const data = await res.json();
      if (data.assets) setAssets(data.assets);
      if (data.staffList) setStaffList(data.staffList);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAssets();
  }, [loadAssets]);

  async function handleCreateAsset(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_ASSET",
          name: assetName,
          category: assetCategory,
          serialNumber,
          condition,
          notes,
        }),
      });
      if (res.ok) {
        setAssetName("");
        setSerialNumber("");
        setNotes("");
        addDialogRef.current?.close();
        await loadAssets();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAssignAsset(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedAsset || !assignUserId) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ASSIGN_ASSET",
          assetId: selectedAsset.id,
          userId: Number(assignUserId),
          conditionAtIssue: assignCondition,
          remarks: assignRemarks,
        }),
      });
      if (res.ok) {
        setAssignRemarks("");
        assignDialogRef.current?.close();
        await loadAssets();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReturnAsset(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedAsset) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RETURN_ASSET",
          assetId: selectedAsset.id,
          conditionAtReturn: returnCondition,
          nextStatus: returnNextStatus,
          remarks: returnRemarks,
        }),
      });
      if (res.ok) {
        setReturnRemarks("");
        returnDialogRef.current?.close();
        await loadAssets();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function executeDeleteAsset() {
    if (!assetToDelete) return;
    const id = assetToDelete.id;
    await runLocked(`DEL_AST_${id}`, async () => {
      const res = await fetch("/api/admin/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DELETE_ASSET", assetId: id }),
      });
      if (res.ok) {
        setAssetToDelete(null);
        await loadAssets();
      }
    });
  }

  const counts = {
    total: assets.length,
    available: assets.filter((a) => a.status === "AVAILABLE").length,
    assigned: assets.filter((a) => a.status === "ASSIGNED").length,
    maintenance: assets.filter((a) => a.status === "MAINTENANCE").length,
  };

  const visibleAssets =
    statusFilter === "ALL" ? assets : assets.filter((a) => a.status === statusFilter);

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Laptop className="w-6 h-6 text-indigo-600" />
            Office Asset Management
          </h1>
          <p className="text-sm text-slate-600">
            Track laptops, chargers, monitors, test phones & ID cards with full staff handover
            history.
          </p>
        </div>

        <button
          type="button"
          onClick={() => addDialogRef.current?.showModal()}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 hover:bg-slate-800 self-start"
        >
          <Plus className="w-4 h-4" />
          Add Office Asset
        </button>
      </header>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500">Total Inventory</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{counts.total}</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4">
          <div className="text-xs text-emerald-700 font-medium">Available in Office</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">{counts.available}</div>
        </div>
        <div className="bg-white rounded-2xl border border-indigo-200 p-4">
          <div className="text-xs text-indigo-700 font-medium">Assigned to Staff</div>
          <div className="text-2xl font-bold text-indigo-700 mt-1">{counts.assigned}</div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4">
          <div className="text-xs text-amber-700 font-medium">In Maintenance</div>
          <div className="text-2xl font-bold text-amber-700 mt-1">{counts.maintenance}</div>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {["ALL", "AVAILABLE", "ASSIGNED", "MAINTENANCE", "RETIRED"].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
              statusFilter === st
                ? "bg-slate-900 text-white"
                : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-label="Office assets inventory table"
        className="table-region bg-white rounded-2xl border border-slate-200 shadow-2xs"
      >
        {loading ? (
          <div className="flex items-center gap-2 p-8 text-sm text-slate-600">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            Loading assets...
          </div>
        ) : visibleAssets.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No office assets found. Click &ldquo;Add Office Asset&rdquo; to register items.
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 text-xs uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4 font-semibold">Asset</th>
                <th className="py-3 px-4 font-semibold">Category & Serial</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Current Holder</th>
                <th className="py-3 px-4 font-semibold">Condition</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleAssets.map((asset) => (
                <tr key={asset.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{asset.name}</div>
                    <div className="text-xs font-mono text-slate-500">{asset.assetCode}</div>
                  </td>
                  <td className="py-3 px-4 text-xs">
                    <div className="font-medium text-slate-800">{asset.category}</div>
                    <div className="text-slate-500 font-mono">
                      SN: {asset.serialNumber || "—"}
                    </div>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        asset.status === "AVAILABLE"
                          ? "bg-emerald-100 text-emerald-800"
                          : asset.status === "ASSIGNED"
                          ? "bg-indigo-100 text-indigo-800"
                          : asset.status === "MAINTENANCE"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {asset.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-xs">
                    {asset.holder ? (
                      <div>
                        <div className="font-semibold text-slate-900">{asset.holder.name}</div>
                        <div className="text-slate-500">{asset.holder.staffCode}</div>
                      </div>
                    ) : (
                      <span className="text-slate-400">In Office Stock</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700">{asset.condition}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                    {asset.status === "AVAILABLE" && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAsset(asset);
                          setAssignCondition(asset.condition);
                          setAssignUserId(staffList[0]?.id ? String(staffList[0].id) : "");
                          assignDialogRef.current?.showModal();
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 text-white px-2.5 py-1.5 text-xs font-semibold hover:bg-indigo-700"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                        Assign
                      </button>
                    )}

                    {asset.status === "ASSIGNED" && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAsset(asset);
                          setReturnCondition(asset.condition);
                          returnDialogRef.current?.showModal();
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-600 text-white px-2.5 py-1.5 text-xs font-semibold hover:bg-amber-700"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Return
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAsset(asset);
                        historyDialogRef.current?.showModal();
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <History className="w-3.5 h-3.5" />
                      History ({asset.history.length})
                    </button>

                    {asset.status !== "ASSIGNED" && (
                      <button
                        type="button"
                        aria-label={`Delete asset ${asset.name}`}
                        onClick={() => setAssetToDelete(asset)}
                        className="inline-flex items-center p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Add Asset Dialog */}
      <dialog
        ref={addDialogRef}
        aria-labelledby="add-asset-title"
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-0 shadow-xl"
      >
        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h1 id="add-asset-title" className="text-lg font-bold text-slate-900">
              Register New Office Asset
            </h1>
            <button
              type="button"
              aria-label="Close modal"
              onClick={() => addDialogRef.current?.close()}
              className="p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form method="post" onSubmit={handleCreateAsset} className="space-y-3.5">
            <div className="space-y-1">
              <label htmlFor="ast-name" className="block text-xs font-semibold text-slate-700">
                Asset Name / Model *
              </label>
              <input
                id="ast-name"
                type="text"
                required
                placeholder='e.g. Dell Latitude 5430 i7 / MacBook Air M2'
                value={assetName}
                onChange={(e) => setAssetName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="ast-cat" className="block text-xs font-semibold text-slate-700">
                  Category
                </label>
                <select
                  id="ast-cat"
                  value={assetCategory}
                  onChange={(e) => setAssetCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {ASSET_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="ast-sn" className="block text-xs font-semibold text-slate-700">
                  Serial Number
                </label>
                <input
                  id="ast-sn"
                  type="text"
                  placeholder="Optional"
                  value={serialNumber}
                  onChange={(e) => setSerialNumber(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="ast-cond" className="block text-xs font-semibold text-slate-700">
                  Condition
                </label>
                <select
                  id="ast-cond"
                  value={condition}
                  onChange={(e) => setCondition(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="New">New</option>
                  <option value="Good">Good</option>
                  <option value="Fair">Fair</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="ast-notes" className="block text-xs font-semibold text-slate-700">
                  Notes
                </label>
                <input
                  id="ast-notes"
                  type="text"
                  placeholder="Specs / Charger included"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => addDialogRef.current?.close()}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-slate-900 text-white px-5 py-2 text-xs font-semibold"
              >
                Save Asset
              </button>
            </div>
          </form>
        </div>
      </dialog>

      {/* Assign Asset Dialog */}
      <dialog
        ref={assignDialogRef}
        aria-labelledby="assign-asset-title"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-0 shadow-xl"
      >
        {selectedAsset && (
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h1 id="assign-asset-title" className="text-base font-bold text-slate-900">
                Assign {selectedAsset.name} ({selectedAsset.assetCode})
              </h1>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => assignDialogRef.current?.close()}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form method="post" onSubmit={handleAssignAsset} className="space-y-3.5">
              <div className="space-y-1">
                <label htmlFor="asg-user" className="block text-xs font-semibold text-slate-700">
                  Select Staff Member *
                </label>
                <select
                  id="asg-user"
                  required
                  value={assignUserId}
                  onChange={(e) => setAssignUserId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.staffCode} — {s.designation})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="asg-cond" className="block text-xs font-semibold text-slate-700">
                  Condition at Handover
                </label>
                <input
                  id="asg-cond"
                  type="text"
                  value={assignCondition}
                  onChange={(e) => setAssignCondition(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="asg-rem" className="block text-xs font-semibold text-slate-700">
                  Handover Remarks
                </label>
                <input
                  id="asg-rem"
                  type="text"
                  placeholder="e.g. Issued with 65W Type-C Charger + Bag"
                  value={assignRemarks}
                  onChange={(e) => setAssignRemarks(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => assignDialogRef.current?.close()}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-indigo-600 text-white px-5 py-2 text-xs font-semibold"
                >
                  Confirm Handover
                </button>
              </div>
            </form>
          </div>
        )}
      </dialog>

      {/* Return Asset Dialog */}
      <dialog
        ref={returnDialogRef}
        aria-labelledby="return-asset-title"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-0 shadow-xl"
      >
        {selectedAsset && (
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h1 id="return-asset-title" className="text-base font-bold text-slate-900">
                Return {selectedAsset.name}
              </h1>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => returnDialogRef.current?.close()}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form method="post" onSubmit={handleReturnAsset} className="space-y-3.5">
              <div className="space-y-1">
                <label htmlFor="ret-cond" className="block text-xs font-semibold text-slate-700">
                  Condition Upon Return
                </label>
                <select
                  id="ret-cond"
                  value={returnCondition}
                  onChange={(e) => setReturnCondition(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="Good">Good</option>
                  <option value="Fair">Fair</option>
                  <option value="Damaged">Damaged</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="ret-st" className="block text-xs font-semibold text-slate-700">
                  Next Inventory Status
                </label>
                <select
                  id="ret-st"
                  value={returnNextStatus}
                  onChange={(e) =>
                    setReturnNextStatus(
                      e.target.value as "AVAILABLE" | "MAINTENANCE" | "RETIRED"
                    )
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="AVAILABLE">Available for Re-issue</option>
                  <option value="MAINTENANCE">Send to Maintenance / Repair</option>
                  <option value="RETIRED">Retired</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="ret-rem" className="block text-xs font-semibold text-slate-700">
                  Return Notes
                </label>
                <input
                  id="ret-rem"
                  type="text"
                  value={returnRemarks}
                  onChange={(e) => setReturnRemarks(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => returnDialogRef.current?.close()}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-amber-600 text-white px-5 py-2 text-xs font-semibold"
                >
                  Complete Return
                </button>
              </div>
            </form>
          </div>
        )}
      </dialog>

      {/* Asset Handover History Dialog */}
      <dialog
        ref={historyDialogRef}
        aria-labelledby="hist-asset-title"
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-0 shadow-xl"
      >
        {selectedAsset && (
          <div className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h1 id="hist-asset-title" className="text-base font-bold text-slate-900">
                Handover History — {selectedAsset.name} ({selectedAsset.assetCode})
              </h1>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => historyDialogRef.current?.close()}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {selectedAsset.history.length === 0 ? (
              <p className="text-sm text-slate-500">No assignments recorded yet.</p>
            ) : (
              <div className="space-y-3">
                {selectedAsset.history.map((h) => (
                  <div
                    key={h.id}
                    className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-1"
                  >
                    <div className="font-semibold text-slate-900">
                      {h.staff ? `${h.staff.name} (${h.staff.staffCode})` : "Staff"}
                    </div>
                    <div className="text-slate-600">
                      Issued: <strong>{h.assignedDate}</strong> ({h.conditionAtIssue}) → Returned:{" "}
                      <strong>{h.returnedDate || "Currently Held"}</strong>{" "}
                      {h.conditionAtReturn ? `(${h.conditionAtReturn})` : ""}
                    </div>
                    {h.remarks && <div className="text-slate-500">Note: {h.remarks}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </dialog>

      <ConfirmDialog
        open={assetToDelete !== null}
        title="Delete Office Asset?"
        description={`Are you sure you want to delete "${assetToDelete?.name}" (${assetToDelete?.assetCode}) from inventory?`}
        confirmLabel="Yes, Delete Asset"
        onConfirm={executeDeleteAsset}
        onCancel={() => setAssetToDelete(null)}
      />
    </div>
  );
}
