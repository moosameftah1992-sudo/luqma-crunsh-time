export async function sendSaaSRenewalAlert(params: {
  to: string;
  restaurantNameAr: string;
  restaurantNameEn: string;
  daysRemaining: number;
  amountBhd: string;
  type: "7_DAYS" | "3_DAYS" | "OVERDUE";
}) {
  if (!process.env.RESEND_API_KEY) {
    console.log("[Luqma Email Dry-Run]", params);
    return { ok: true, dryRun: true };
  }
  return { ok: true };
}
