"use client";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { LuqmaLogo } from "@/components/LuqmaLogo";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (res.ok) {
        router.push("/");
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "بيانات الدخول غير صحيحة / Invalid credentials");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#091E36] p-4">
      <form onSubmit={onSubmit} className="w-full max-w-md bg-white rounded-2xl p-8 shadow-2xl space-y-5">
        <div className="flex justify-center">
          <LuqmaLogo variant="main" />
        </div>
        <h1 className="text-center text-lg font-bold text-[#091E36]">
          تسجيل الدخول — لقمة - عمليات التشغيل
        </h1>
        {error && (
          <div className="p-3 rounded-lg bg-red-50 text-red-700 text-xs font-semibold">
            {error}
          </div>
        )}
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            اسم المستخدم / Username
          </label>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="أدخل اسم المستخدم"
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            required
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            كلمة المرور / Password
          </label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            required
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 rounded-lg bg-[#009B4D] text-white font-bold text-sm hover:bg-emerald-700 disabled:opacity-60"
        >
          {loading ? "جاري الدخول..." : "دخول / Sign In"}
        </button>
      </form>
    </div>
  );
}
