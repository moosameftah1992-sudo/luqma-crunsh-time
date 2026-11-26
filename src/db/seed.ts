import { db } from "./index";
import {
  users, subscriptionPlans, restaurants, tenantSubscriptions, paymentSettings,
  saasInvoices, subscriptionPayments, branches, suppliers, companyProducts,
  locationProducts, unitCostHistory, recipes, recipeIngredients, purchaseOrders,
  purchaseOrderItems, inventoryCounts, wasteLogs, transfers, posIntegrations,
  posItemMappings, posCsvTemplates, posSyncLogs, laborShifts, shiftRequests,
  checklists, kdsTickets, guestSmsLogs, lmsCourses, safeLogs, apiKeys, auditLogs, salesForecastBuckets, forecastEvents,
} from "./schema";
import { hashPassword } from "../lib/auth";

async function seed() {
  console.log("Seeding Luqma Operations v3.0 (100% End-to-End DB)...");
  const superHash = await hashPassword("Vsml3142");
  const staffHash = await hashPassword("Luqma@123");

  await db.insert(users).values({
    username: "Moosameftah",
    email: "moosa@luqma-ops.bh",
    fullNameAr: "موسى مفتاح — المدير العام للمنصة",
    fullNameEn: "Moosa Meftah — Platform Super Admin",
    passwordHash: superHash,
    role: "SUPER_ADMIN",
    isProtectedSuperAdmin: true,
    isActive: true,
    permissions: {
      canViewUnitCost: true, canViewBookQtyInCount: true, canApprovePO: true,
      canPostPeriod: true, canBulkPost: true, canOverrideAlerts: true,
      canManageUsers: true, canManageRestaurants: true, canManageBilling: true, canManagePOS: true,
    },
  }).onConflictDoNothing();

  const [starterPlan, proPlan, enterprisePlan] = await db.insert(subscriptionPlans).values([
    {
      code: "STARTER_INV", nameAr: "باقة المخزون والتكاليف", nameEn: "Starter / Inventory & Cost Control",
      descriptionAr: "حتى فرعين — لقمة أوبريشن للمخزون، الوصفات، الهدر، المشتريات، الاستلام، ومزامنة CSV",
      descriptionEn: "Up to 2 branches — Inventory, Recipes, Waste, Purchasing, Receiving & CSV Sync",
      monthlyPriceBhd: "45.000", annualPriceBhd: "459.000", includedBranches: 2, extraBranchPriceBhd: "18.000", maxEmployees: 30, trialDays: 14,
      entitlements: { Inventory: true, Labor: false, OpsExecution: false, KDS: false, GuestManagement: false, LMS: false, Insights: false, APIs: false, LivePOS: false },
    },
    {
      code: "PRO_FULL_OPS", nameAr: "باقة العمليات المتكاملة", nameEn: "Professional / Full Operations",
      descriptionAr: "حتى 5 فروع — المخزون + العمالة و Teamworx + قوائم الفحص + لقمة إنسايتس + ربط POS مباشر",
      descriptionEn: "Up to 5 branches — Inventory + Labor & Teamworx + Ops Execution + Insights + Live POS API",
      monthlyPriceBhd: "95.000", annualPriceBhd: "969.000", includedBranches: 5, extraBranchPriceBhd: "15.000", maxEmployees: 120, trialDays: 14,
      entitlements: { Inventory: true, Labor: true, OpsExecution: true, KDS: false, GuestManagement: false, LMS: false, Insights: true, APIs: false, LivePOS: true },
    },
    {
      code: "ENT_MULTI_UNIT", nameAr: "باقة السلاسل والمؤسسات", nameEn: "Enterprise / Multi-Unit Suite",
      descriptionAr: "فروع ومطابخ مركزية غير محدودة — جميع الوحدات السبع بما فيها KDS، إدارة الضيوف، التدريب، والـ APIs",
      descriptionEn: "Unlimited branches & commissaries — All 7 modules including KDS, Guest Management, LMS & APIs",
      monthlyPriceBhd: "185.000", annualPriceBhd: "1887.000", includedBranches: 999, extraBranchPriceBhd: "10.000", maxEmployees: 2000, trialDays: 30,
      entitlements: { Inventory: true, Labor: true, OpsExecution: true, KDS: true, GuestManagement: true, LMS: true, Insights: true, APIs: true, LivePOS: true },
    },
  ]).returning();

  await db.insert(paymentSettings).values([
    { methodCode: "BENEFITPAY", nameAr: "بنفت بي (BenefitPay — البحرين)", nameEn: "BenefitPay (Bahrain)", isEnabled: true, mode: "LIVE", configJson: { merchantId: "BH-LUQMA-001", ibanAlias: "LUQMA.OPS" } },
    { methodCode: "CARD_GATEWAY", nameAr: "البطاقات البنكية (Tap / Benefit PG)", nameEn: "Online Credit / Debit Card", isEnabled: true, mode: "SANDBOX", configJson: { provider: "Tap Payments" } },
    { methodCode: "BANK_TRANSFER", nameAr: "تحويل بنكي (IBAN البحرين)", nameEn: "Bank Transfer (BHD IBAN)", isEnabled: true, mode: "LIVE", configJson: { bankName: "NBB", iban: "BH67NBOB00000099123456" } },
    { methodCode: "CASH_MANUAL", nameAr: "دفع نقدي / تحصيل مباشر", nameEn: "Cash / Manual Collection", isEnabled: true, mode: "LIVE", configJson: {} },
  ]).onConflictDoNothing();

  const [jowdi, manamaGrill, muharraqCafe] = await db.insert(restaurants).values([
    { code: "JOWDI-BH", nameAr: "مطعم الجودي", nameEn: "Jowdi Restaurant", crNumber: "CR-145890-1", vatNumber: "200014589000002", status: "ACTIVE", baseCurrency: "BHD", periodCycle: "WEEKLY", timezone: "Asia/Bahrain" },
    { code: "MANAMA-GRL", nameAr: "مشويات المنامة الحديثة", nameEn: "Manama Modern Grills", crNumber: "CR-188421-2", vatNumber: "200018842100002", status: "TRIAL", baseCurrency: "BHD", periodCycle: "WEEKLY", timezone: "Asia/Bahrain" },
    { code: "MUHARRAQ-CF", nameAr: "مقهى ومخبز المحرق", nameEn: "Muharraq Roastery & Bakery", crNumber: "CR-192105-1", vatNumber: "200019210500002", status: "PAST_DUE", baseCurrency: "BHD", periodCycle: "MONTHLY", timezone: "Asia/Bahrain" },
  ]).returning();

  const now = new Date();
  const in30Days = new Date(now.getTime() + 30 * 86400000);
  const in10Days = new Date(now.getTime() + 10 * 86400000);
  const past3Days = new Date(now.getTime() - 3 * 86400000);

  const [jowdiSub, , muharraqSub] = await db.insert(tenantSubscriptions).values([
    { restaurantId: jowdi.id, planId: enterprisePlan.id, billingCycle: "MONTHLY", status: "ACTIVE", startDate: now, nextRenewalDate: in30Days, autoRenew: true },
    { restaurantId: manamaGrill.id, planId: proPlan.id, billingCycle: "MONTHLY", status: "TRIAL", startDate: now, nextRenewalDate: in10Days, autoRenew: true },
    { restaurantId: muharraqCafe.id, planId: starterPlan.id, billingCycle: "MONTHLY", status: "PAST_DUE", startDate: past3Days, nextRenewalDate: past3Days, autoRenew: false },
  ]).returning();

  const [inv1, inv2] = await db.insert(saasInvoices).values([
    { invoiceNumber: "LQ-INV-2026-0001", restaurantId: jowdi.id, subscriptionId: jowdiSub.id, subtotalBhd: "185.000", vatRatePct: "10.00", vatAmountBhd: "18.500", totalBhd: "203.500", status: "PAID", dueDate: in30Days, paidAt: now },
    { invoiceNumber: "LQ-INV-2026-0002", restaurantId: muharraqCafe.id, subscriptionId: muharraqSub.id, subtotalBhd: "45.000", vatRatePct: "10.00", vatAmountBhd: "4.500", totalBhd: "49.500", status: "OVERDUE", dueDate: past3Days },
  ]).returning();

  await db.insert(subscriptionPayments).values([
    { restaurantId: jowdi.id, invoiceId: inv1.id, methodCode: "BENEFITPAY", amountBhd: "203.500", referenceNumber: "BP-20261123-88412", status: "COMPLETED", adminNotes: "Verified via BenefitPay" },
    { restaurantId: muharraqCafe.id, invoiceId: inv2.id, methodCode: "BANK_TRANSFER", amountBhd: "49.500", referenceNumber: "NBB-TR-77410", status: "UNDER_REVIEW", adminNotes: "Receipt uploaded, pending Super Admin approval" },
  ]);

  const [tubliBranch, , commissary] = await db.insert(branches).values([
    { restaurantId: jowdi.id, code: "JWD-TUBLI-01", nameAr: "فرع توبلي الرئيسي", nameEn: "Tubli Flagship", governorate: "Capital", blindCountEnabled: true },
    { restaurantId: jowdi.id, code: "JWD-RIFFA-02", nameAr: "فرع الرفاع الشرقي", nameEn: "East Riffa Branch", governorate: "Southern", blindCountEnabled: true },
    { restaurantId: jowdi.id, code: "JWD-COMM-00", nameAr: "المطبخ المركزي — سترة", nameEn: "Sitra Central Commissary", governorate: "Capital", isCommissary: true, blindCountEnabled: false },
  ]).returning();

  const [branchMgr] = await db.insert(users).values({
    username: "ahmed.jowdi", email: "ahmed@jowdi.bh", fullNameAr: "أحمد علي — مدير فرع توبلي", fullNameEn: "Ahmed Ali — Tubli Branch Manager",
    passwordHash: staffHash, posPin: "1102", role: "BRANCH_MANAGER", restaurantId: jowdi.id, branchIds: [tubliBranch.id], hourlyWageBhd: "3.250", primaryStation: "Manager",
    permissions: { canViewUnitCost: true, canViewBookQtyInCount: false, canApprovePO: true, canPostPeriod: true, canBulkPost: false, canOverrideAlerts: false, canManageUsers: false, canManageRestaurants: false, canManageBilling: false, canManagePOS: true },
  }).returning();

  const [delmonSupplier] = await db.insert(suppliers).values({
    restaurantId: jowdi.id, code: "SUP-DELMON", nameAr: "شركة دلمون للدواجن والأغذية", nameEn: "Delmon Poultry & Foods", leadTimeDays: 1, glAccountCode: "5100-MEAT", contactPhone: "+973 1700 4422",
  }).returning();

  const [chicken, rice, oil] = await db.insert(companyProducts).values([
    { restaurantId: jowdi.id, sku: "PRD-CHICK-01", barcode: "6281001234567", nameAr: "صدور دجاج طازجة", nameEn: "Fresh Chicken Breast", category: "Meat & Poultry", glAccount: "5100-MEAT", purchaseUnit: "KG", inventoryUnit: "KG", recipeUnit: "G", conversionFactor: "1000.0000", unitCostBhd: "1.850", storageZone: "Walk-in Chiller", parLevel: "45.00", preferredSupplierId: delmonSupplier.id },
    { restaurantId: jowdi.id, sku: "PRD-RICE-01", barcode: "6281007654321", nameAr: "أرز بسمتي فاخر", nameEn: "Premium Basmati Rice", category: "Dry Goods", glAccount: "5110-DRY", purchaseUnit: "BAG-10KG", inventoryUnit: "KG", recipeUnit: "G", conversionFactor: "1000.0000", unitCostBhd: "0.920", storageZone: "Dry Store", parLevel: "100.00", preferredSupplierId: delmonSupplier.id },
    { restaurantId: jowdi.id, sku: "PRD-OIL-01", barcode: "6281009988776", nameAr: "زيت قلي نباتي 18 لتر", nameEn: "Frying Vegetable Oil 18L", category: "Oils & Sauces", glAccount: "5120-OIL", purchaseUnit: "TIN-18L", inventoryUnit: "L", recipeUnit: "ML", conversionFactor: "1000.0000", unitCostBhd: "0.680", storageZone: "Dry Store", parLevel: "36.00", preferredSupplierId: delmonSupplier.id },
  ]).returning();

  await db.insert(locationProducts).values([
    { branchId: tubliBranch.id, productId: chicken.id, bookOnHandQty: "22.000", inTransitQty: "15.000", localParLevel: "45.00" },
    { branchId: tubliBranch.id, productId: rice.id, bookOnHandQty: "107.500", inTransitQty: "0.000", localParLevel: "100.00" },
    { branchId: tubliBranch.id, productId: oil.id, bookOnHandQty: "18.000", inTransitQty: "18.000", localParLevel: "36.00" },
  ]);

  await db.insert(unitCostHistory).values({ productId: chicken.id, previousCostBhd: "1.720", newCostBhd: "1.850" });

  const [grilledRecipe] = await db.insert(recipes).values([
    { restaurantId: jowdi.id, code: "RCP-001", nameAr: "وجبة دجاج مشوي مع أرز", nameEn: "Grilled Chicken Platter with Rice", isSubRecipe: false, yieldPct: "95.00", portionCostBhd: "0.780", sellingPriceBhd: "2.800", allergens: ["Dairy"], caloriesKcal: 680 },
    { restaurantId: jowdi.id, code: "SUB-001", nameAr: "صلصة الثوم الخاصة (وصفة فرعية)", nameEn: "House Garlic Sauce (Sub-Recipe)", isSubRecipe: true, yieldPct: "98.00", batchSize: "5.00", portionCostBhd: "0.120", sellingPriceBhd: "0.000", allergens: ["Eggs"], caloriesKcal: 110 },
  ]).returning();

  await db.insert(recipeIngredients).values([
    { recipeId: grilledRecipe.id, productId: chicken.id, quantity: "250.0000", unit: "G" },
    { recipeId: grilledRecipe.id, productId: rice.id, quantity: "200.0000", unit: "G" },
  ]);

  const [po1] = await db.insert(purchaseOrders).values({
    poNumber: "PO-2026-1042", branchId: tubliBranch.id, supplierId: delmonSupplier.id,
    status: "AWAITING_INVOICE", totalBhd: "148.500", deliveryTempC: "3.2", qualityScore: 5,
    notes: "Received in Walk-in Chiller within temperature standard",
  }).returning();

  await db.insert(purchaseOrderItems).values([
    { poId: po1.id, productId: chicken.id, orderedQty: "50.000", receivedQty: "50.000", unitPriceBhd: "1.850", invoiceUnitPriceBhd: "1.890" },
    { poId: po1.id, productId: rice.id, orderedQty: "60.000", receivedQty: "60.000", unitPriceBhd: "0.920", invoiceUnitPriceBhd: "0.920" },
  ]);

  await db.insert(inventoryCounts).values({ branchId: tubliBranch.id, productId: chicken.id, countType: "CYCLE", bookQty: "22.000", physicalQty: "20.000", varianceQty: "-2.000", varianceValueBhd: "-3.700" });
  await db.insert(wasteLogs).values({ branchId: tubliBranch.id, productId: chicken.id, reasonCode: "Overproduction", quantity: "1.500", costImpactBhd: "2.775" });
  await db.insert(transfers).values({ fromBranchId: commissary.id, toBranchId: tubliBranch.id, productId: chicken.id, orderWeightKg: "25.000", fillWeightKg: "24.800", status: "APPROVED" });

  await db.insert(posIntegrations).values({
    branchId: tubliBranch.id, provider: "Foodics", connectionMode: "API_POLLING",
    apiBaseUrl: "https://api.foodics.com/v5", webhookSecret: "whsec_luqma_tubli_01", agentApiKey: "agk_tubli_99210",
    syncIntervalMinutes: 15, isActive: true, lastSyncAt: now, lastSyncStatus: "WARNING",
  });

  await db.insert(posCsvTemplates).values({
    branchId: tubliBranch.id, templateName: "Foodics Daily PMIX Template",
    columnMap: { posSku: "SKU", posItemName: "Item Name", quantitySold: "Qty", grossSalesBhd: "Gross BHD", netSalesBhd: "Net BHD", channel: "Channel" },
  });

  await db.insert(posItemMappings).values([
    { branchId: tubliBranch.id, posSku: "FDX-1001", posItemName: "Grilled Chicken Platter", posCategory: "Mains", recipeId: grilledRecipe.id, portionMultiplier: "1.00", status: "MAPPED" },
    { branchId: tubliBranch.id, posSku: "FDX-9001", posItemName: "Special Jowdi Shawarma Box (NEW)", posCategory: "Promos", recipeId: null, portionMultiplier: "1.00", status: "UNMAPPED" },
    { branchId: tubliBranch.id, posSku: "FDX-9002", posItemName: "Fresh Mango Mint Mojito", posCategory: "Beverages", recipeId: null, portionMultiplier: "1.00", status: "UNMAPPED" },
  ]);

  await db.insert(posSyncLogs).values({
    branchId: tubliBranch.id, source: "15-min Poll", recordsProcessed: 142, unmappedItemsCount: 2,
    grossSalesBhd: "842.500", status: "WARNING", detailsJson: { unmappedSkus: ["FDX-9001", "FDX-9002"] },
  });

  await db.insert(laborShifts).values({ branchId: tubliBranch.id, userId: branchMgr.id, station: "Manager", shiftDate: "2026-11-23", startTime: "09:00", endTime: "17:00", scheduledCostBhd: "26.000", status: "PUBLISHED" });
  await db.insert(shiftRequests).values({ branchId: tubliBranch.id, userId: branchMgr.id, requestType: "SWAP", details: "Swap Thursday Grill Shift with Ali Hassan", status: "PENDING" });

  await db.insert(checklists).values([
    { branchId: tubliBranch.id, titleAr: "فحص حرارة المبرد الرئيسي (Walk-in Chiller)", titleEn: "Walk-in Chiller Temp Check", type: "TEMP_LOG", status: "COMPLETED", tempReadingC: "2.8", completedAt: now },
    { branchId: tubliBranch.id, titleAr: "قائمة افتتاح خط الشواء والنظافة", titleEn: "Grill Line Opening & Sanitation", type: "OPENING", status: "PENDING" },
  ]);

  await db.insert(kdsTickets).values([
    { branchId: tubliBranch.id, orderNumber: "ORD-4082", channel: "Talabat", station: "Grill", itemsJson: [{ name: "Grilled Chicken Platter", qty: 2, notes: "Extra garlic" }, { name: "Special Jowdi Shawarma Box", qty: 1 }], status: "IN_PROGRESS" },
    { branchId: tubliBranch.id, orderNumber: "ORD-4083", channel: "Dine-In", station: "Fry", itemsJson: [{ name: "Crispy Fries Large", qty: 3 }], status: "IN_PROGRESS" },
  ]);

  await db.insert(guestSmsLogs).values([
    { branchId: tubliBranch.id, guestPhone: "+973 39001122", direction: "OUTBOUND", message: "مرحباً خالد، طاولتك لـ 4 أشخاص جاهزة في مطعم الجودي توبلي! رد بـ 1 للتأكيد." },
    { branchId: tubliBranch.id, guestPhone: "+973 39001122", direction: "INBOUND", message: "1 — قادمون خلال 3 دقائق" },
  ]);

  await db.insert(lmsCourses).values({
    restaurantId: jowdi.id, titleAr: "سلامة الغذاء ومعايير HACCP المستوى الثاني", titleEn: "Food Safety & HACCP Level 2", scormVersion: "SCORM 1.2", assignedRole: "KITCHEN_STOCK_STAFF", passingScorePct: 80, qrStationCode: "QR-GRILL-SOP-01",
  });

  await db.insert(safeLogs).values({ branchId: tubliBranch.id, businessDate: "2026-11-23", openingBalanceBhd: "250.000", cashDropsBhd: "420.000", payoutsBhd: "18.500", closingBalanceBhd: "651.500", varianceBhd: "0.000" });
  await db.insert(apiKeys).values({ restaurantId: jowdi.id, label: "Accounting GL & ERP Sync Key", keyPrefix: "lq_live_94a8f1...", scopes: ["sales:read", "inventory:read", "gl:export"] });
  await db.insert(auditLogs).values({
    actorUsername: "Moosameftah", entityType: "SYSTEM", entityId: "SEED-V3", actionType: "INITIALIZE",
    restaurantId: jowdi.id, branchId: tubliBranch.id,
    summaryAr: "تهيئة النسخة الكاملة 3.0 من لقمة أوبريشن مع كافة الوحدات السبع والجداول الحية",
    summaryEn: "Initialized Luqma Operations v3.0 with all 7 live DB-backed modules",
  });


  // 10. Seed 14 Days of Historical Sales Buckets for AI Demand Forecasting
  const histBuckets = [];
  for (let d = 14; d >= 1; d--) {
    const dt = new Date(now.getTime() - d * 86400000);
    const dow = dt.getDay();
    const weekendBoost = dow === 4 || dow === 5 || dow === 6 ? 1.22 : 0.94;
    const baseDaily = 790 * weekendBoost + (d % 3) * 18;
    histBuckets.push({
      branchId: tubliBranch.id,
      businessDate: dt.toISOString().slice(0, 10),
      dayOfWeek: dow,
      hourSlot: 13,
      minuteSlot: 0,
      actualSalesBhd: (baseDaily * 0.45).toFixed(3),
      guestCount: Math.round(92 * weekendBoost),
      checkCount: Math.round(62 * weekendBoost),
      channel: "Dine-In",
    });
    histBuckets.push({
      branchId: tubliBranch.id,
      businessDate: dt.toISOString().slice(0, 10),
      dayOfWeek: dow,
      hourSlot: 20,
      minuteSlot: 0,
      actualSalesBhd: (baseDaily * 0.55).toFixed(3),
      guestCount: Math.round(115 * weekendBoost),
      checkCount: Math.round(78 * weekendBoost),
      channel: "Talabat",
    });
  }
  await db.insert(salesForecastBuckets).values(histBuckets);

  await db.insert(forecastEvents).values([
    { restaurantId: jowdi.id, nameAr: "ذروة نهاية الأسبوع (البحرين)", nameEn: "Bahrain Weekend Peak", eventDate: "2026-11-27", liftMultiplier: "1.22" },
    { restaurantId: jowdi.id, nameAr: "أسبوع الرواتب", nameEn: "Salary Week Surge", eventDate: "2026-11-28", liftMultiplier: "1.15" },
    { restaurantId: jowdi.id, nameAr: "اليوم الوطني البحريني", nameEn: "Bahrain National Day", eventDate: "2026-12-16", liftMultiplier: "1.35" },
  ]);

  console.log("Luqma Operations v5.0 seed completed with AI Forecast history!");
}

seed().catch((err) => { console.error(err); process.exit(1); });
