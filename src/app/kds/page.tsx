"use client";
import React, { useState, useEffect } from "react";
import { AppShell } from "@/components/AppShell";
import { useLocale } from "@/components/LocaleProvider";
import { ChefHat, Flame, CheckCircle2, RotateCcw } from "lucide-react";

export default function LuqmaKdsPage() {
  const { isAr } = useLocale();
  const [tickets, setTickets] = useState<{ id: number; orderNumber: string; channel: string; station: string; itemsJson: { name: string; qty: number; notes?: string }[]; status: string }[]>([]);
  const [stationFilter, setStationFilter] = useState("ALL");
  const [rushMode, setRushMode] = useState(false);

  async function refresh() {
    const res = await fetch("/api/operations/overview").catch(() => null);
    if (res && res.ok) {
      const j = await res.json();
      if (j.kdsTickets) setTickets(j.kdsTickets);
    }
  }
  useEffect(() => { refresh(); }, []);

  async function bumpTicket(ticketId: number, recall = false) {
    await fetch("/api/operations/actions", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "BUMP_KDS", ticketId, recall }),
    });
    refresh();
  }

  const filtered = tickets.filter((t) => stationFilter === "ALL" || t.station === stationFilter);

  return (
    <AppShell>
      <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
        <h1 className="text-xl font-bold text-[#091E36] flex items-center gap-2">
          <ChefHat className="w-5 h-5 text-[#009B4D]" />
          {isAr ? "شاشة المطبخ الذكية (Luqma Kitchen KDS)" : "Luqma Kitchen Display System (KDS)"}
        </h1>
        <div className="flex flex-wrap gap-2 text-xs">
          {["ALL", "Grill", "Fry", "Cold", "Prep"].map((st) => (
            <button key={st} onClick={() => setStationFilter(st)} className={`px-3 py-1.5 rounded-lg font-bold border ${stationFilter === st ? "bg-[#091E36] text-white" : "bg-white"}`}>{st}</button>
          ))}
          <button onClick={() => setRushMode(!rushMode)} className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-bold ${rushMode ? "bg-red-600 text-white" : "bg-amber-100 text-amber-900"}`}>
            <Flame className="w-3.5 h-3.5" /> {isAr ? "وضع الذروة" : "Rush Mode"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {filtered.map((t) => (
          <div key={t.id} className={`rounded-xl border-2 p-4 space-y-3 bg-white ${t.status === "BUMPED" ? "opacity-60 border-slate-200" : rushMode ? "border-red-500" : "border-[#091E36]"}`}>
            <div className="flex justify-between items-center border-b pb-2">
              <span className="font-bold text-sm">{t.orderNumber} · {t.channel}</span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-xs font-bold">{t.station}</span>
            </div>
            <ul className="space-y-1.5 text-xs">
              {(t.itemsJson || []).map((it, idx) => (
                <li key={idx} className="flex justify-between">
                  <span className="font-bold">{it.qty}× {it.name}</span>
                  {it.notes && <span className="text-amber-700">{it.notes}</span>}
                </li>
              ))}
            </ul>
            {t.status !== "BUMPED" ? (
              <button onClick={() => bumpTicket(t.id, false)} className="w-full py-2 rounded-lg bg-[#009B4D] text-white text-xs font-bold inline-flex items-center justify-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> {isAr ? "جاهز (Bump)" : "Bump Order"}
              </button>
            ) : (
              <button onClick={() => bumpTicket(t.id, true)} className="w-full py-2 rounded-lg bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1">
                <RotateCcw className="w-4 h-4" /> {isAr ? "استرجاع (Recall)" : "Recall"}
              </button>
            )}
          </div>
        ))}
      </div>
    </AppShell>
  );
}
