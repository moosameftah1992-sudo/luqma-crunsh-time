import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";

export interface UserPermissions {
  canViewUnitCost: boolean;
  canViewBookQtyInCount: boolean;
  canApprovePO: boolean;
  canPostPeriod: boolean;
  canBulkPost: boolean;
  canOverrideAlerts: boolean;
  canManageUsers: boolean;
  canManageRestaurants: boolean;
  canManageBilling: boolean;
  canManagePOS: boolean;
}

const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || "luqma-super-secret-jwt-key-change-in-production"
);

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function createSessionToken(payload: {
  id: number;
  username: string;
  role: string;
}): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(JWT_SECRET);
}

export async function verifySessionToken(
  token: string
): Promise<{ id: number; username: string; role: string } | null> {
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    return {
      id: Number(payload.id),
      username: String(payload.username),
      role: String(payload.role),
    };
  } catch {
    return null;
  }
}

export function assertNotProtectedSuperAdminMutation(
  username: string,
  action: "DELETE" | "ROLE_CHANGE" | "DEACTIVATE"
) {
  if (username.toLowerCase() === "moosameftah") {
    return {
      allowed: false,
      errorAr: `مرفوض (403): الحساب الجذري للمنصة (Moosameftah) محمي ولا يمكن تنفيذ (${action}) عليه.`,
      errorEn: `403 Forbidden: Protected Platform Root Account (Moosameftah) cannot undergo (${action}).`,
    };
  }
  return { allowed: true };
}
