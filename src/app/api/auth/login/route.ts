export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { verifyPassword, createSessionToken } from "@/lib/auth";

export async function POST(req: Request) {
  const { username, password } = await req.json();
  const [user] = await db.select().from(users).where(eq(users.username, String(username || "").trim())).limit(1);
  if (!user || !user.isActive) {
    return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
  }
  const ok = await verifyPassword(String(password || ""), user.passwordHash);
  if (!ok) {
    return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
  }

  const token = await createSessionToken({ id: user.id, username: user.username, role: user.role });
  const res = NextResponse.json({ ok: true, user: { id: user.id, username: user.username, role: user.role } });
  res.cookies.set("luqma_session", token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
