"use client";
import React, { useState, useEffect, useCallback } from "react";
import { useLocale } from "@/components/LocaleProvider";
import { Truck, CheckCircle2, ArrowRightLeft, PackageCheck } from "lucide-react";

interface TransferRow {
  id: number;
  fromBranchId: number;
  toBranchId: number;
  productId: number;
  orderWeightKg: string;
  fillWeightKg: string;
  status: string;
  createdAt?: string;
}

export function CommissaryTransfersPanel() {
  const { isAr } = useLocale();
  const [rows, setRows] = useState<TransferRow[]>([]);
  const [branches, setBranches] = useState<{ id: number; nameAr: string; nameEn: string; isCommissary?: boolean }[]>([]);
  const [products, setProducts] = useState<{ id: number; nameAr: string; nameEn: string; inventoryUnit?: string }[]>([]);
  const [form, setForm] = useState({ fromBranchId: "", toBranchId: "", productId: "", orderWeightKg: "10.000" });
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/inventory/transfers").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (res?.transfers) {
      setRows(res.transfers);
      setBranches(res.branches || []);
      setProducts(res.products || []);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function requestTransfer(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    const res = await fetch("/api/inventory/transfers", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      setMsg(isAr ? "تم إرسال طلب التحويل إلى المطبخ المركزي بنجاح." : "Transfer request submitted to commissary.");
      setForm({ ...form, orderWeightKg: "10.000" });
      load();
    } else {
      const err = await res.json().catch(() => ({}));
      setMsg(isAr ? (err.errorAr || err.error || "تعذر إنشاء الطلب") : (err.errorEn || err.error || "Failed to request transfer"));
    }
  }

  async function advanceTransfer(tr: TransferRow, step: "APPROVE_DISPATCH" | "RECEIVE") {
    const promptMsg = step === "APPROVE_DISPATCH"
      ? (isAr ? "أدخل الكمية الفعلية المُرسَلة:" : "Enter actual dispatched quantity:")
      : (isAr ? "أدخل الكمية الفعلية المُستلَمة:" : "Enter actual received quantity:");
    const qty = prompt(promptMsg, tr.fillWeightKg || tr.orderWeightKg);
    if (!qty) return;

    const res = await fetch("/api/inventory/transfers", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        transferId: tr.id,
        step,
        fillWeightKg: step === "APPROVE_DISPATCH" ? Number(qty) : undefined,
        receivedWeightKg: step === "RECEIVE" ? Number(qty) : undefined,
      }),
    });
    if (res.ok) {
      setMsg(
        step === "APPROVE_DISPATCH"
          ? (isAr ? `تم اعتماد وإرسال التحويل #${tr.id} وخصمه من رصيد المرسل.` : `Dispatched transfer #${tr.id} and deducted sender stock.`)
          : (isAr ? `تم استلام التحويل #${tr.id} وإضافته لرصيد الفرع المستلم.` : `Received transfer #${tr.id} and added to destination stock.`)
      );
      load();
    }
  }

  return (
    <div className="space-y-4 text-xs">
      <div className="font-bold text-sm text-[#091E36] flex items-center gap-2">
        <ArrowRightLeft className="w-4 h-4 text-[#009B4D]" />
        {isAr ? "دورة تحويلات المطبخ المركزي والفروع (طلب ← اعتماد وإرسال ← استلام)" : "Commissary & Inter-Branch Transfer Workflow (Request → Dispatch → Receive)"}
      </div>

      {msg && <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 font-bold text-[#009B4D]">{msg}</div>}

      <form onSubmit={requestTransfer} className="p-4 rounded-xl border bg-slate-50 grid grid-cols-1 md:grid-cols-5 gap-2.5 items-end">
        <div>
          <label className="block font-bold mb-1 text-slate-600">{isAr ? "من (المطبخ المركزي / الفرع)" : "From Branch / Commissary"}</label>
          <select required value={form.fromBranchId} onChange={(e) => setForm({ ...form, fromBranchId: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white font-semibold">
            <option value="">-- {isAr ? "اختر المرسل" : "Select Source"} --</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{isAr ? b.nameAr : b.nameEn} {b.isCommissary ? "(Commissary)" : ""}</option>)}
          </select>
        </div>
        <div>
          <label className="block font-bold mb-1 text-slate-600">{isAr ? "إلى (الفرع المستلم)" : "To Destination Branch"}</label>
          <select required value={form.toBranchId} onChange={(e) => setForm({ ...form, toBranchId: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white font-semibold">
            <option value="">-- {isAr ? "اختر المستلم" : "Select Destination"} --</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{isAr ? b.nameAr : b.nameEn}</option>)}
          </select>
        </div>
        <div>
          <label className="block font-bold mb-1 text-slate-600">{isAr ? "الصنف" : "Product"}</label>
          <select required value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white font-semibold">
            <option value="">-- {isAr ? "اختر الصنف" : "Select Product"} --</option>
            {products.map((p) => <option key={p.id} value={p.id}>{isAr ? p.nameAr : p.nameEn} ({p.inventoryUnit || "KG"})</option>)}
          </select>
        </div>
        <div>
          <label className="block font-bold mb-1 text-slate-600">{isAr ? "الكمية المطلوبة" : "Requested Qty"}</label>
          <input required type="number" step="0.001" value={form.orderWeightKg} onChange={(e) => setForm({ ...form, orderWeightKg: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white font-bold" />
        </div>
        <button type="submit" className="h-[38px] rounded-lg bg-[#009B4D] text-white font-bold">
          + {isAr ? "إنشاء طلب تحويل" : "Request Transfer"}
        </button>
      </form>

      <div className="overflow-x-auto border rounded-xl">
        <table className="w-full text-xs text-right tabular-nums">
          <thead className="bg-slate-50 border-b">
            <tr>
              <th className="p-2">#</th>
              <th className="p-2">{isAr ? "من" : "From"}</th>
              <th className="p-2">{isAr ? "إلى" : "To"}</th>
              <th className="p-2">{isAr ? "الصنف" : "Product"}</th>
              <th className="p-2">{isAr ? "الكمية المطلوبة" : "Ordered"}</th>
              <th className="p-2">{isAr ? "الكمية الفعلية" : "Filled"}</th>
              <th className="p-2">{isAr ? "الحالة" : "Status"}</th>
              <th className="p-2">{isAr ? "الخطوة التالية" : "Next Step"}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((tr) => {
              const fromB = branches.find((b) => b.id === tr.fromBranchId);
              const toB = branches.find((b) => b.id === tr.toBranchId);
              const prod = products.find((p) => p.id === tr.productId);
              return (
                <tr key={tr.id}>
                  <td className="p-2 font-mono">#{tr.id}</td>
                  <td className="p-2 font-semibold">{fromB ? (isAr ? fromB.nameAr : fromB.nameEn) : `#${tr.fromBranchId}`}</td>
                  <td className="p-2 font-semibold">{toB ? (isAr ? toB.nameAr : toB.nameEn) : `#${tr.toBranchId}`}</td>
                  <td className="p-2 font-bold">{prod ? (isAr ? prod.nameAr : prod.nameEn) : `#${tr.productId}`}</td>
                  <td className="p-2">{tr.orderWeightKg}</td>
                  <td className="p-2 font-bold">{tr.fillWeightKg}</td>
                  <td className="p-2">
                    <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${tr.status === "RECEIVED" ? "bg-emerald-100 text-[#009B4D]" : tr.status === "IN_TRANSIT" ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-900"}`}>
                      {tr.status}
                    </span>
                  </td>
                  <td className="p-2">
                    {tr.status === "REQUESTED" && (
                      <button onClick={() => advanceTransfer(tr, "APPROVE_DISPATCH")} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#091E36] text-white font-bold">
                        <Truck className="w-3 h-3 text-[#F59500]" /> {isAr ? "اعتماد وإرسال" : "Approve & Dispatch"}
                      </button>
                    )}
                    {(tr.status === "IN_TRANSIT" || tr.status === "APPROVED") && (
                      <button onClick={() => advanceTransfer(tr, "RECEIVE")} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#009B4D] text-white font-bold">
                        <PackageCheck className="w-3 h-3" /> {isAr ? "تأكيد الاستلام" : "Confirm Receipt"}
                      </button>
                    )}
                    {tr.status === "RECEIVED" && (
                      <span className="inline-flex items-center gap-1 text-[#009B4D] font-bold"><CheckCircle2 className="w-3.5 h-3.5" /> {isAr ? "مكتمل" : "Done"}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
