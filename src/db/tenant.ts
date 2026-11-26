import {
  pgSchema, serial, text, integer, numeric, boolean, timestamp, jsonb, varchar,
} from "drizzle-orm/pg-core";
import { eq } from "drizzle-orm";
import { db, sql } from "@/db";
import { restaurants } from "@/db/schema";

export function buildTenantSchemaName(restaurantId: number, code?: string | null): string {
  const cleanCode = String(code || "rest")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32) || "rest";
  return `tenant_${restaurantId}_${cleanCode}`;
}

export function buildTenantTables(schemaName: string) {
  const s = pgSchema(schemaName);

  const branches = s.table("branches", {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id").notNull(),
    code: varchar("code", { length: 40 }).notNull(),
    nameAr: text("name_ar").notNull(),
    nameEn: text("name_en").notNull(),
    governorate: varchar("governorate", { length: 60 }).notNull(),
    isCommissary: boolean("is_commissary").default(false).notNull(),
    blindCountEnabled: boolean("blind_count_enabled").default(true).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
  });

  const suppliers = s.table("suppliers", {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id").notNull(),
    code: varchar("code", { length: 40 }).notNull(),
    nameAr: text("name_ar").notNull(),
    nameEn: text("name_en").notNull(),
    leadTimeDays: integer("lead_time_days").default(1).notNull(),
    glAccountCode: varchar("gl_account_code", { length: 40 }).default("5100-FOOD"),
    contactPhone: varchar("contact_phone", { length: 40 }),
  });

  const companyProducts = s.table("company_products", {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id").notNull(),
    sku: varchar("sku", { length: 60 }).notNull(),
    barcode: varchar("barcode", { length: 80 }),
    nameAr: text("name_ar").notNull(),
    nameEn: text("name_en").notNull(),
    category: varchar("category", { length: 60 }).notNull(),
    glAccount: varchar("gl_account", { length: 50 }).default("5100-FOOD").notNull(),
    purchaseUnit: varchar("purchase_unit", { length: 30 }).notNull(),
    inventoryUnit: varchar("inventory_unit", { length: 30 }).notNull(),
    recipeUnit: varchar("recipe_unit", { length: 30 }).notNull(),
    conversionFactor: numeric("conversion_factor", { precision: 10, scale: 4 }).default("1.0000").notNull(),
    unitCostBhd: numeric("unit_cost_bhd", { precision: 10, scale: 3 }).notNull(),
    storageZone: varchar("storage_zone", { length: 60 }).notNull(),
    parLevel: numeric("par_level", { precision: 10, scale: 2 }).default("10.00"),
    preferredSupplierId: integer("preferred_supplier_id"),
  });

  const locationProducts = s.table("location_products", {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id").notNull(),
    productId: integer("product_id").notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    localUnitCostBhd: numeric("local_unit_cost_bhd", { precision: 10, scale: 3 }),
    localParLevel: numeric("local_par_level", { precision: 10, scale: 2 }),
    bookOnHandQty: numeric("book_on_hand_qty", { precision: 10, scale: 3 }).default("0.000").notNull(),
    inTransitQty: numeric("in_transit_qty", { precision: 10, scale: 3 }).default("0.000").notNull(),
  });

  const unitCostHistory = s.table("unit_cost_history", {
    id: serial("id").primaryKey(),
    productId: integer("product_id").notNull(),
    previousCostBhd: numeric("previous_cost_bhd", { precision: 10, scale: 3 }).notNull(),
    newCostBhd: numeric("new_cost_bhd", { precision: 10, scale: 3 }).notNull(),
    changedAt: timestamp("changed_at").defaultNow().notNull(),
  });

  const recipes = s.table("recipes", {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id").notNull(),
    code: varchar("code", { length: 50 }).notNull(),
    nameAr: text("name_ar").notNull(),
    nameEn: text("name_en").notNull(),
    isSubRecipe: boolean("is_sub_recipe").default(false).notNull(),
    yieldPct: numeric("yield_pct", { precision: 5, scale: 2 }).default("100.00").notNull(),
    batchSize: numeric("batch_size", { precision: 10, scale: 2 }).default("1.00").notNull(),
    portionCostBhd: numeric("portion_cost_bhd", { precision: 10, scale: 3 }).notNull(),
    sellingPriceBhd: numeric("selling_price_bhd", { precision: 10, scale: 3 }).default("0.000"),
    allergens: jsonb("allergens").$type<string[]>().default([]),
    caloriesKcal: integer("calories_kcal").default(0),
  });

  const recipeIngredients = s.table("recipe_ingredients", {
    id: serial("id").primaryKey(),
    recipeId: integer("recipe_id").notNull(),
    productId: integer("product_id").notNull(),
    quantity: numeric("quantity", { precision: 10, scale: 4 }).notNull(),
    unit: varchar("unit", { length: 30 }).notNull(),
  });

  const purchaseOrders = s.table("purchase_orders", {
    id: serial("id").primaryKey(),
    poNumber: varchar("po_number", { length: 50 }).notNull().unique(),
    branchId: integer("branch_id").notNull(),
    supplierId: integer("supplier_id").notNull(),
    status: varchar("status", { length: 30 }).default("DRAFT").notNull(),
    totalBhd: numeric("total_bhd", { precision: 12, scale: 3 }).notNull(),
    invoiceNumber: varchar("invoice_number", { length: 60 }),
    invoiceDate: varchar("invoice_date", { length: 20 }),
    invoiceTotalBhd: numeric("invoice_total_bhd", { precision: 12, scale: 3 }),
    invoiceVarianceBhd: numeric("invoice_variance_bhd", { precision: 12, scale: 3 }).default("0.000"),
    deliveryTempC: numeric("delivery_temp_c", { precision: 5, scale: 1 }),
    qualityScore: integer("quality_score"),
    notes: text("notes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  const purchaseOrderItems = s.table("purchase_order_items", {
    id: serial("id").primaryKey(),
    poId: integer("po_id").notNull(),
    productId: integer("product_id").notNull(),
    unit: varchar("unit", { length: 20 }).default("KG").notNull(),
    orderedQty: numeric("ordered_qty", { precision: 10, scale: 3 }).notNull(),
    receivedQty: numeric("received_qty", { precision: 10, scale: 3 }).default("0.000").notNull(),
    unitPriceBhd: numeric("unit_price_bhd", { precision: 10, scale: 3 }).notNull(),
    invoiceUnitPriceBhd: numeric("invoice_unit_price_bhd", { precision: 10, scale: 3 }),
  });

  const inventoryCounts = s.table("inventory_counts", {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id").notNull(),
    productId: integer("product_id").notNull(),
    countType: varchar("count_type", { length: 30 }).default("CYCLE").notNull(),
    bookQty: numeric("book_qty", { precision: 10, scale: 3 }).notNull(),
    physicalQty: numeric("physical_qty", { precision: 10, scale: 3 }).notNull(),
    varianceQty: numeric("variance_qty", { precision: 10, scale: 3 }).notNull(),
    varianceValueBhd: numeric("variance_value_bhd", { precision: 10, scale: 3 }).notNull(),
    countedAt: timestamp("counted_at").defaultNow().notNull(),
  });

  const prepBatches = s.table("prep_batches", {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id").notNull(),
    recipeId: integer("recipe_id").notNull(),
    batchCount: numeric("batch_count", { precision: 10, scale: 2 }).notNull(),
    totalCostBhd: numeric("total_cost_bhd", { precision: 10, scale: 3 }).notNull(),
    executedAt: timestamp("executed_at").defaultNow().notNull(),
  });

  const wasteLogs = s.table("waste_logs", {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id").notNull(),
    productId: integer("product_id").notNull(),
    reasonCode: varchar("reason_code", { length: 40 }).notNull(),
    quantity: numeric("quantity", { precision: 10, scale: 3 }).notNull(),
    costImpactBhd: numeric("cost_impact_bhd", { precision: 10, scale: 3 }).notNull(),
    loggedAt: timestamp("logged_at").defaultNow().notNull(),
  });

  const transfers = s.table("transfers", {
    id: serial("id").primaryKey(),
    fromBranchId: integer("from_branch_id").notNull(),
    toBranchId: integer("to_branch_id").notNull(),
    productId: integer("product_id").notNull(),
    orderWeightKg: numeric("order_weight_kg", { precision: 10, scale: 3 }).notNull(),
    fillWeightKg: numeric("fill_weight_kg", { precision: 10, scale: 3 }).notNull(),
    status: varchar("status", { length: 20 }).default("APPROVED").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  const posIntegrations = s.table("pos_integrations", {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id").notNull(),
    provider: varchar("provider", { length: 60 }).notNull(),
    connectionMode: varchar("connection_mode", { length: 30 }).notNull(),
    apiBaseUrl: text("api_base_url"),
    webhookSecret: varchar("webhook_secret", { length: 120 }),
    agentApiKey: varchar("agent_api_key", { length: 120 }),
    syncIntervalMinutes: integer("sync_interval_minutes").default(15).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    lastSyncAt: timestamp("last_sync_at"),
    lastSyncStatus: varchar("last_sync_status", { length: 20 }).default("SUCCESS"),
  });

  const posItemMappings = s.table("pos_item_mappings", {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id").notNull(),
    posSku: varchar("pos_sku", { length: 80 }).notNull(),
    posItemName: text("pos_item_name").notNull(),
    posCategory: varchar("pos_category", { length: 80 }),
    recipeId: integer("recipe_id"),
    portionMultiplier: numeric("portion_multiplier", { precision: 6, scale: 2 }).default("1.00").notNull(),
    status: varchar("status", { length: 20 }).default("UNMAPPED").notNull(),
  });

  const posCsvTemplates = s.table("pos_csv_templates", {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id").notNull(),
    templateName: text("template_name").notNull(),
    columnMap: jsonb("column_map").$type<Record<string, string>>().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  const posSyncLogs = s.table("pos_sync_logs", {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id").notNull(),
    source: varchar("source", { length: 40 }).notNull(),
    recordsProcessed: integer("records_processed").default(0).notNull(),
    unmappedItemsCount: integer("unmapped_items_count").default(0).notNull(),
    grossSalesBhd: numeric("gross_sales_bhd", { precision: 12, scale: 3 }).default("0.000"),
    status: varchar("status", { length: 20 }).notNull(),
    detailsJson: jsonb("details_json"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  const laborShifts = s.table("labor_shifts", {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id").notNull(),
    userId: integer("user_id").notNull(),
    station: varchar("station", { length: 50 }).notNull(),
    shiftDate: varchar("shift_date", { length: 20 }).notNull(),
    startTime: varchar("start_time", { length: 10 }).notNull(),
    endTime: varchar("end_time", { length: 10 }).notNull(),
    scheduledCostBhd: numeric("scheduled_cost_bhd", { precision: 10, scale: 3 }).notNull(),
    status: varchar("status", { length: 20 }).default("PUBLISHED").notNull(),
  });

  const shiftRequests = s.table("shift_requests", {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id").notNull(),
    userId: integer("user_id").notNull(),
    requestType: varchar("request_type", { length: 30 }).notNull(),
    details: text("details").notNull(),
    status: varchar("status", { length: 20 }).default("PENDING").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  const checklists = s.table("checklists", {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id").notNull(),
    titleAr: text("title_ar").notNull(),
    titleEn: text("title_en").notNull(),
    type: varchar("type", { length: 30 }).notNull(),
    status: varchar("status", { length: 20 }).default("PENDING").notNull(),
    tempReadingC: numeric("temp_reading_c", { precision: 5, scale: 1 }),
    correctiveAction: text("corrective_action"),
    completedAt: timestamp("completed_at"),
  });

  const kdsTickets = s.table("kds_tickets", {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id").notNull(),
    orderNumber: varchar("order_number", { length: 40 }).notNull(),
    channel: varchar("channel", { length: 30 }).notNull(),
    station: varchar("station", { length: 30 }).notNull(),
    itemsJson: jsonb("items_json").$type<{ name: string; qty: number; notes?: string }[]>().notNull(),
    status: varchar("status", { length: 20 }).default("IN_PROGRESS").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  const guestSmsLogs = s.table("guest_sms_logs", {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id").notNull(),
    guestPhone: varchar("guest_phone", { length: 40 }).notNull(),
    direction: varchar("direction", { length: 20 }).notNull(),
    message: text("message").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  const lmsCourses = s.table("lms_courses", {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id").notNull(),
    titleAr: text("title_ar").notNull(),
    titleEn: text("title_en").notNull(),
    scormVersion: varchar("scorm_version", { length: 30 }).default("SCORM 1.2"),
    assignedRole: varchar("assigned_role", { length: 50 }).default("KITCHEN_STOCK_STAFF"),
    passingScorePct: integer("passing_score_pct").default(80).notNull(),
    qrStationCode: varchar("qr_station_code", { length: 60 }),
  });

  const safeLogs = s.table("safe_logs", {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id").notNull(),
    businessDate: varchar("business_date", { length: 20 }).notNull(),
    openingBalanceBhd: numeric("opening_balance_bhd", { precision: 10, scale: 3 }).notNull(),
    cashDropsBhd: numeric("cash_drops_bhd", { precision: 10, scale: 3 }).default("0.000"),
    payoutsBhd: numeric("payouts_bhd", { precision: 10, scale: 3 }).default("0.000"),
    closingBalanceBhd: numeric("closing_balance_bhd", { precision: 10, scale: 3 }).notNull(),
    varianceBhd: numeric("variance_bhd", { precision: 10, scale: 3 }).default("0.000"),
  });

  const apiKeys = s.table("api_keys", {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id").notNull(),
    label: text("label").notNull(),
    keyPrefix: varchar("key_prefix", { length: 40 }).notNull(),
    scopes: jsonb("scopes").$type<string[]>().default(["sales:read", "inventory:read"]),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  const salesForecastBuckets = s.table("sales_forecast_buckets", {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id").notNull(),
    businessDate: varchar("business_date", { length: 20 }).notNull(),
    dayOfWeek: integer("day_of_week").notNull(),
    hourSlot: integer("hour_slot").notNull(),
    minuteSlot: integer("minute_slot").default(0).notNull(),
    actualSalesBhd: numeric("actual_sales_bhd", { precision: 10, scale: 3 }).notNull(),
    guestCount: integer("guest_count").default(0).notNull(),
    checkCount: integer("check_count").default(0).notNull(),
    channel: varchar("channel", { length: 30 }).default("Dine-In").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  const forecastEvents = s.table("forecast_events", {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id").notNull(),
    nameAr: text("name_ar").notNull(),
    nameEn: text("name_en").notNull(),
    eventDate: varchar("event_date", { length: 20 }).notNull(),
    liftMultiplier: numeric("lift_multiplier", { precision: 5, scale: 2 }).default("1.15").notNull(),
  });

  const staffEmployees = s.table("staff_employees", {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id").notNull(),
    branchId: integer("branch_id"),
    fullNameAr: text("full_name_ar").notNull(),
    fullNameEn: text("full_name_en").notNull(),
    jobTitle: varchar("job_title", { length: 80 }).notNull(),
    basicSalaryBhd: numeric("basic_salary_bhd", { precision: 10, scale: 3 }).notNull(),
    allowancesBhd: numeric("allowances_bhd", { precision: 10, scale: 3 }).default("0.000").notNull(),
    overtimeHours: numeric("overtime_hours", { precision: 6, scale: 2 }).default("0.00").notNull(),
    bonusesBhd: numeric("bonuses_bhd", { precision: 10, scale: 3 }).default("0.000").notNull(),
    advancesBhd: numeric("advances_bhd", { precision: 10, scale: 3 }).default("0.000").notNull(),
    sioDeductionBhd: numeric("sio_deduction_bhd", { precision: 10, scale: 3 }).default("0.000").notNull(),
    payrollStartDay: integer("payroll_start_day").default(1).notNull(),
    payrollEndDay: integer("payroll_end_day").default(30).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    createdBy: varchar("created_by", { length: 100 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  const staffAbsences = s.table("staff_absences", {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id").notNull(),
    employeeId: integer("employee_id").notNull(),
    absenceDate: varchar("absence_date", { length: 20 }).notNull(),
    daysCount: numeric("days_count", { precision: 4, scale: 1 }).default("1.0").notNull(),
    reason: text("reason").default("Unexcused Absence"),
    deductionBhd: numeric("deduction_bhd", { precision: 10, scale: 3 }).notNull(),
    recordedBy: varchar("recorded_by", { length: 100 }).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  const manualDailySales = s.table("manual_daily_sales", {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id").notNull(),
    branchId: integer("branch_id").notNull(),
    businessDate: varchar("business_date", { length: 20 }).notNull(),
    totalSalesBhd: numeric("total_sales_bhd", { precision: 12, scale: 3 }).notNull(),
    totalGuests: integer("total_guests").default(0).notNull(),
    talabatBhd: numeric("talabat_bhd", { precision: 10, scale: 3 }).default("0.000").notNull(),
    talabatGuests: integer("talabat_guests").default(0).notNull(),
    keetaBhd: numeric("keeta_bhd", { precision: 10, scale: 3 }).default("0.000").notNull(),
    keetaGuests: integer("keeta_guests").default(0).notNull(),
    jahezBhd: numeric("jahez_bhd", { precision: 10, scale: 3 }).default("0.000").notNull(),
    jahezGuests: integer("jahez_guests").default(0).notNull(),
    ahlanBhd: numeric("ahlan_bhd", { precision: 10, scale: 3 }).default("0.000").notNull(),
    ahlanGuests: integer("ahlan_guests").default(0).notNull(),
    cardBhd: numeric("card_bhd", { precision: 10, scale: 3 }).default("0.000").notNull(),
    cardGuests: integer("card_guests").default(0).notNull(),
    cashBhd: numeric("cash_bhd", { precision: 10, scale: 3 }).default("0.000").notNull(),
    cashGuests: integer("cash_guests").default(0).notNull(),
    recordedBy: varchar("recorded_by", { length: 100 }).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  const itemizedSales = s.table("itemized_sales", {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id").notNull(),
    branchId: integer("branch_id").notNull(),
    businessDate: varchar("business_date", { length: 20 }).notNull(),
    recipeId: integer("recipe_id").notNull(),
    quantitySold: numeric("quantity_sold", { precision: 10, scale: 2 }).notNull(),
    unitSellingPriceBhd: numeric("unit_selling_price_bhd", { precision: 10, scale: 3 }).notNull(),
    totalSalesBhd: numeric("total_sales_bhd", { precision: 12, scale: 3 }).notNull(),
    theoreticalCostBhd: numeric("theoretical_cost_bhd", { precision: 12, scale: 3 }).notNull(),
    channel: varchar("channel", { length: 40 }).default("Dine-In").notNull(),
    recordedBy: varchar("recorded_by", { length: 100 }).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  const payrollApprovals = s.table("payroll_approvals", {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id").notNull(),
    payrollMonth: varchar("payroll_month", { length: 10 }).notNull(),
    employeeCount: integer("employee_count").notNull(),
    totalBasicBhd: numeric("total_basic_bhd", { precision: 12, scale: 3 }).notNull(),
    totalDeductionsBhd: numeric("total_deductions_bhd", { precision: 12, scale: 3 }).notNull(),
    totalNetPayableBhd: numeric("total_net_payable_bhd", { precision: 12, scale: 3 }).notNull(),
    status: varchar("status", { length: 20 }).default("APPROVED").notNull(),
    approvedBy: varchar("approved_by", { length: 100 }).notNull(),
    approvedAt: timestamp("approved_at").defaultNow().notNull(),
  });

  const inventoryPeriods = s.table("inventory_periods", {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id").notNull(),
    branchId: integer("branch_id").notNull(),
    periodMonth: varchar("period_month", { length: 10 }).notNull(),
    openingValueBhd: numeric("opening_value_bhd", { precision: 12, scale: 3 }).default("0.000").notNull(),
    purchasesValueBhd: numeric("purchases_value_bhd", { precision: 12, scale: 3 }).default("0.000").notNull(),
    closingValueBhd: numeric("closing_value_bhd", { precision: 12, scale: 3 }).default("0.000").notNull(),
    actualCogsBhd: numeric("actual_cogs_bhd", { precision: 12, scale: 3 }).default("0.000").notNull(),
    status: varchar("status", { length: 20 }).default("CLOSED").notNull(),
    closedBy: varchar("closed_by", { length: 100 }).notNull(),
    closedAt: timestamp("closed_at").defaultNow().notNull(),
  });

  const operatingExpenses = s.table("operating_expenses", {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id").notNull(),
    branchId: integer("branch_id"),
    expenseMonth: varchar("expense_month", { length: 10 }).notNull(),
    costType: varchar("cost_type", { length: 20 }).notNull(),
    category: varchar("category", { length: 60 }).notNull(),
    description: text("description").default(""),
    amountBhd: numeric("amount_bhd", { precision: 12, scale: 3 }).notNull(),
    recordedBy: varchar("recorded_by", { length: 100 }).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  });

  const deliveryCommissionSettings = s.table("delivery_commission_settings", {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id").notNull().unique(),
    talabatPct: numeric("talabat_pct", { precision: 5, scale: 2 }).default("25.00").notNull(),
    keetaPct: numeric("keeta_pct", { precision: 5, scale: 2 }).default("20.00").notNull(),
    jahezPct: numeric("jahez_pct", { precision: 5, scale: 2 }).default("22.00").notNull(),
    ahlanPct: numeric("ahlan_pct", { precision: 5, scale: 2 }).default("20.00").notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  });

  return {
    schemaName,
    branches,
    suppliers,
    companyProducts,
    locationProducts,
    unitCostHistory,
    recipes,
    recipeIngredients,
    purchaseOrders,
    purchaseOrderItems,
    inventoryCounts,
    prepBatches,
    wasteLogs,
    transfers,
    posIntegrations,
    posItemMappings,
    posCsvTemplates,
    posSyncLogs,
    laborShifts,
    shiftRequests,
    checklists,
    kdsTickets,
    guestSmsLogs,
    lmsCourses,
    safeLogs,
    apiKeys,
    salesForecastBuckets,
    forecastEvents,
    staffEmployees,
    staffAbsences,
    manualDailySales,
    itemizedSales,
    payrollApprovals,
    inventoryPeriods,
    operatingExpenses,
    deliveryCommissionSettings,
  };
}

export type TenantTables = ReturnType<typeof buildTenantTables>;

function rawSql(stmt: string) {
  return sql(Object.assign([stmt], { raw: [stmt] }) as unknown as TemplateStringsArray);
}

const provisionedSchemas = new Set<string>();
const tableCache = new Map<string, TenantTables>();
let coreColumnsEnsured = false;

export async function ensureCoreRestaurantColumns() {
  if (coreColumnsEnsured) return;
  try {
    await rawSql(`ALTER TABLE public.restaurants ADD COLUMN IF NOT EXISTS logo_url text;`);
    await rawSql(`ALTER TABLE public.restaurants ADD COLUMN IF NOT EXISTS schema_name varchar(80);`);
    coreColumnsEnsured = true;
  } catch (err) {
    console.error("[ensureCoreRestaurantColumns]:", err);
  }
}

export async function provisionTenantSchema(restaurantId: number, schemaName: string): Promise<TenantTables> {
  if (!/^[a-z0-9_]+$/.test(schemaName)) {
    throw new Error(`Invalid tenant schema identifier: ${schemaName}`);
  }

  let tables = tableCache.get(schemaName);
  if (!tables) {
    tables = buildTenantTables(schemaName);
    tableCache.set(schemaName, tables);
  }

  if (provisionedSchemas.has(schemaName)) {
    return tables;
  }

  const q = `"${schemaName}"`;
  const ddlStatements = [
    `CREATE SCHEMA IF NOT EXISTS ${q};`,
    `CREATE TABLE IF NOT EXISTS ${q}."branches" ("id" serial PRIMARY KEY, "restaurant_id" integer NOT NULL, "code" varchar(40) NOT NULL, "name_ar" text NOT NULL, "name_en" text NOT NULL, "governorate" varchar(60) NOT NULL, "is_commissary" boolean DEFAULT false NOT NULL, "blind_count_enabled" boolean DEFAULT true NOT NULL, "is_active" boolean DEFAULT true NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."suppliers" ("id" serial PRIMARY KEY, "restaurant_id" integer NOT NULL, "code" varchar(40) NOT NULL, "name_ar" text NOT NULL, "name_en" text NOT NULL, "lead_time_days" integer DEFAULT 1 NOT NULL, "gl_account_code" varchar(40) DEFAULT '5100-FOOD', "contact_phone" varchar(40));`,
    `CREATE TABLE IF NOT EXISTS ${q}."company_products" ("id" serial PRIMARY KEY, "restaurant_id" integer NOT NULL, "sku" varchar(60) NOT NULL, "barcode" varchar(80), "name_ar" text NOT NULL, "name_en" text NOT NULL, "category" varchar(60) NOT NULL, "gl_account" varchar(50) DEFAULT '5100-FOOD' NOT NULL, "purchase_unit" varchar(30) NOT NULL, "inventory_unit" varchar(30) NOT NULL, "recipe_unit" varchar(30) NOT NULL, "conversion_factor" numeric(10, 4) DEFAULT '1.0000' NOT NULL, "unit_cost_bhd" numeric(10, 3) NOT NULL, "storage_zone" varchar(60) NOT NULL, "par_level" numeric(10, 2) DEFAULT '10.00', "preferred_supplier_id" integer);`,
    `CREATE TABLE IF NOT EXISTS ${q}."location_products" ("id" serial PRIMARY KEY, "branch_id" integer NOT NULL, "product_id" integer NOT NULL, "is_active" boolean DEFAULT true NOT NULL, "local_unit_cost_bhd" numeric(10, 3), "local_par_level" numeric(10, 2), "book_on_hand_qty" numeric(10, 3) DEFAULT '0.000' NOT NULL, "in_transit_qty" numeric(10, 3) DEFAULT '0.000' NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."unit_cost_history" ("id" serial PRIMARY KEY, "product_id" integer NOT NULL, "previous_cost_bhd" numeric(10, 3) NOT NULL, "new_cost_bhd" numeric(10, 3) NOT NULL, "changed_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."recipes" ("id" serial PRIMARY KEY, "restaurant_id" integer NOT NULL, "code" varchar(50) NOT NULL, "name_ar" text NOT NULL, "name_en" text NOT NULL, "is_sub_recipe" boolean DEFAULT false NOT NULL, "yield_pct" numeric(5, 2) DEFAULT '100.00' NOT NULL, "batch_size" numeric(10, 2) DEFAULT '1.00' NOT NULL, "portion_cost_bhd" numeric(10, 3) NOT NULL, "selling_price_bhd" numeric(10, 3) DEFAULT '0.000', "allergens" jsonb DEFAULT '[]'::jsonb, "calories_kcal" integer DEFAULT 0);`,
    `CREATE TABLE IF NOT EXISTS ${q}."recipe_ingredients" ("id" serial PRIMARY KEY, "recipe_id" integer NOT NULL, "product_id" integer NOT NULL, "quantity" numeric(10, 4) NOT NULL, "unit" varchar(30) NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."purchase_orders" ("id" serial PRIMARY KEY, "po_number" varchar(50) NOT NULL UNIQUE, "branch_id" integer NOT NULL, "supplier_id" integer NOT NULL, "status" varchar(30) DEFAULT 'DRAFT' NOT NULL, "total_bhd" numeric(12, 3) NOT NULL, "invoice_number" varchar(60), "invoice_date" varchar(20), "invoice_total_bhd" numeric(12, 3), "invoice_variance_bhd" numeric(12, 3) DEFAULT '0.000', "delivery_temp_c" numeric(5, 1), "quality_score" integer, "notes" text, "created_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."purchase_order_items" ("id" serial PRIMARY KEY, "po_id" integer NOT NULL, "product_id" integer NOT NULL, "unit" varchar(20) DEFAULT 'KG' NOT NULL, "ordered_qty" numeric(10, 3) NOT NULL, "received_qty" numeric(10, 3) DEFAULT '0.000' NOT NULL, "unit_price_bhd" numeric(10, 3) NOT NULL, "invoice_unit_price_bhd" numeric(10, 3));`,
    `CREATE TABLE IF NOT EXISTS ${q}."inventory_counts" ("id" serial PRIMARY KEY, "branch_id" integer NOT NULL, "product_id" integer NOT NULL, "count_type" varchar(30) DEFAULT 'CYCLE' NOT NULL, "book_qty" numeric(10, 3) NOT NULL, "physical_qty" numeric(10, 3) NOT NULL, "variance_qty" numeric(10, 3) NOT NULL, "variance_value_bhd" numeric(10, 3) NOT NULL, "counted_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."prep_batches" ("id" serial PRIMARY KEY, "branch_id" integer NOT NULL, "recipe_id" integer NOT NULL, "batch_count" numeric(10, 2) NOT NULL, "total_cost_bhd" numeric(10, 3) NOT NULL, "executed_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."waste_logs" ("id" serial PRIMARY KEY, "branch_id" integer NOT NULL, "product_id" integer NOT NULL, "reason_code" varchar(40) NOT NULL, "quantity" numeric(10, 3) NOT NULL, "cost_impact_bhd" numeric(10, 3) NOT NULL, "logged_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."transfers" ("id" serial PRIMARY KEY, "from_branch_id" integer NOT NULL, "to_branch_id" integer NOT NULL, "product_id" integer NOT NULL, "order_weight_kg" numeric(10, 3) NOT NULL, "fill_weight_kg" numeric(10, 3) NOT NULL, "status" varchar(20) DEFAULT 'APPROVED' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."pos_integrations" ("id" serial PRIMARY KEY, "branch_id" integer NOT NULL, "provider" varchar(60) NOT NULL, "connection_mode" varchar(30) NOT NULL, "api_base_url" text, "webhook_secret" varchar(120), "agent_api_key" varchar(120), "sync_interval_minutes" integer DEFAULT 15 NOT NULL, "is_active" boolean DEFAULT true NOT NULL, "last_sync_at" timestamp, "last_sync_status" varchar(20) DEFAULT 'SUCCESS');`,
    `CREATE TABLE IF NOT EXISTS ${q}."pos_item_mappings" ("id" serial PRIMARY KEY, "branch_id" integer NOT NULL, "pos_sku" varchar(80) NOT NULL, "pos_item_name" text NOT NULL, "pos_category" varchar(80), "recipe_id" integer, "portion_multiplier" numeric(6, 2) DEFAULT '1.00' NOT NULL, "status" varchar(20) DEFAULT 'UNMAPPED' NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."pos_csv_templates" ("id" serial PRIMARY KEY, "branch_id" integer NOT NULL, "template_name" text NOT NULL, "column_map" jsonb NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."pos_sync_logs" ("id" serial PRIMARY KEY, "branch_id" integer NOT NULL, "source" varchar(40) NOT NULL, "records_processed" integer DEFAULT 0 NOT NULL, "unmapped_items_count" integer DEFAULT 0 NOT NULL, "gross_sales_bhd" numeric(12, 3) DEFAULT '0.000', "status" varchar(20) NOT NULL, "details_json" jsonb, "created_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."labor_shifts" ("id" serial PRIMARY KEY, "branch_id" integer NOT NULL, "user_id" integer NOT NULL, "station" varchar(50) NOT NULL, "shift_date" varchar(20) NOT NULL, "start_time" varchar(10) NOT NULL, "end_time" varchar(10) NOT NULL, "scheduled_cost_bhd" numeric(10, 3) NOT NULL, "status" varchar(20) DEFAULT 'PUBLISHED' NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."shift_requests" ("id" serial PRIMARY KEY, "branch_id" integer NOT NULL, "user_id" integer NOT NULL, "request_type" varchar(30) NOT NULL, "details" text NOT NULL, "status" varchar(20) DEFAULT 'PENDING' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."checklists" ("id" serial PRIMARY KEY, "branch_id" integer NOT NULL, "title_ar" text NOT NULL, "title_en" text NOT NULL, "type" varchar(30) NOT NULL, "status" varchar(20) DEFAULT 'PENDING' NOT NULL, "temp_reading_c" numeric(5, 1), "corrective_action" text, "completed_at" timestamp);`,
    `CREATE TABLE IF NOT EXISTS ${q}."kds_tickets" ("id" serial PRIMARY KEY, "branch_id" integer NOT NULL, "order_number" varchar(40) NOT NULL, "channel" varchar(30) NOT NULL, "station" varchar(30) NOT NULL, "items_json" jsonb NOT NULL, "status" varchar(20) DEFAULT 'IN_PROGRESS' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."guest_sms_logs" ("id" serial PRIMARY KEY, "branch_id" integer NOT NULL, "guest_phone" varchar(40) NOT NULL, "direction" varchar(20) NOT NULL, "message" text NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."lms_courses" ("id" serial PRIMARY KEY, "restaurant_id" integer NOT NULL, "title_ar" text NOT NULL, "title_en" text NOT NULL, "scorm_version" varchar(30) DEFAULT 'SCORM 1.2', "assigned_role" varchar(50) DEFAULT 'KITCHEN_STOCK_STAFF', "passing_score_pct" integer DEFAULT 80 NOT NULL, "qr_station_code" varchar(60));`,
    `CREATE TABLE IF NOT EXISTS ${q}."safe_logs" ("id" serial PRIMARY KEY, "branch_id" integer NOT NULL, "business_date" varchar(20) NOT NULL, "opening_balance_bhd" numeric(10, 3) NOT NULL, "cash_drops_bhd" numeric(10, 3) DEFAULT '0.000', "payouts_bhd" numeric(10, 3) DEFAULT '0.000', "closing_balance_bhd" numeric(10, 3) NOT NULL, "variance_bhd" numeric(10, 3) DEFAULT '0.000');`,
    `CREATE TABLE IF NOT EXISTS ${q}."api_keys" ("id" serial PRIMARY KEY, "restaurant_id" integer NOT NULL, "label" text NOT NULL, "key_prefix" varchar(40) NOT NULL, "scopes" jsonb DEFAULT '["sales:read","inventory:read"]'::jsonb, "is_active" boolean DEFAULT true NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."sales_forecast_buckets" ("id" serial PRIMARY KEY, "branch_id" integer NOT NULL, "business_date" varchar(20) NOT NULL, "day_of_week" integer NOT NULL, "hour_slot" integer NOT NULL, "minute_slot" integer DEFAULT 0 NOT NULL, "actual_sales_bhd" numeric(10, 3) NOT NULL, "guest_count" integer DEFAULT 0 NOT NULL, "check_count" integer DEFAULT 0 NOT NULL, "channel" varchar(30) DEFAULT 'Dine-In' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."forecast_events" ("id" serial PRIMARY KEY, "restaurant_id" integer NOT NULL, "name_ar" text NOT NULL, "name_en" text NOT NULL, "event_date" varchar(20) NOT NULL, "lift_multiplier" numeric(5, 2) DEFAULT '1.15' NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."staff_employees" ("id" serial PRIMARY KEY, "restaurant_id" integer NOT NULL, "branch_id" integer, "full_name_ar" text NOT NULL, "full_name_en" text NOT NULL, "job_title" varchar(80) NOT NULL, "basic_salary_bhd" numeric(10, 3) NOT NULL, "allowances_bhd" numeric(10, 3) DEFAULT '0.000' NOT NULL, "overtime_hours" numeric(6, 2) DEFAULT '0.00' NOT NULL, "bonuses_bhd" numeric(10, 3) DEFAULT '0.000' NOT NULL, "advances_bhd" numeric(10, 3) DEFAULT '0.000' NOT NULL, "sio_deduction_bhd" numeric(10, 3) DEFAULT '0.000' NOT NULL, "payroll_start_day" integer DEFAULT 1 NOT NULL, "payroll_end_day" integer DEFAULT 30 NOT NULL, "is_active" boolean DEFAULT true NOT NULL, "created_by" varchar(100), "created_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."staff_absences" ("id" serial PRIMARY KEY, "restaurant_id" integer NOT NULL, "employee_id" integer NOT NULL, "absence_date" varchar(20) NOT NULL, "days_count" numeric(4, 1) DEFAULT '1.0' NOT NULL, "reason" text DEFAULT 'Unexcused Absence', "deduction_bhd" numeric(10, 3) NOT NULL, "recorded_by" varchar(100) NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."manual_daily_sales" ("id" serial PRIMARY KEY, "restaurant_id" integer NOT NULL, "branch_id" integer NOT NULL, "business_date" varchar(20) NOT NULL, "total_sales_bhd" numeric(12, 3) NOT NULL, "total_guests" integer DEFAULT 0 NOT NULL, "talabat_bhd" numeric(10, 3) DEFAULT '0.000' NOT NULL, "talabat_guests" integer DEFAULT 0 NOT NULL, "keeta_bhd" numeric(10, 3) DEFAULT '0.000' NOT NULL, "keeta_guests" integer DEFAULT 0 NOT NULL, "jahez_bhd" numeric(10, 3) DEFAULT '0.000' NOT NULL, "jahez_guests" integer DEFAULT 0 NOT NULL, "ahlan_bhd" numeric(10, 3) DEFAULT '0.000' NOT NULL, "ahlan_guests" integer DEFAULT 0 NOT NULL, "card_bhd" numeric(10, 3) DEFAULT '0.000' NOT NULL, "card_guests" integer DEFAULT 0 NOT NULL, "cash_bhd" numeric(10, 3) DEFAULT '0.000' NOT NULL, "cash_guests" integer DEFAULT 0 NOT NULL, "recorded_by" varchar(100) NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."itemized_sales" ("id" serial PRIMARY KEY, "restaurant_id" integer NOT NULL, "branch_id" integer NOT NULL, "business_date" varchar(20) NOT NULL, "recipe_id" integer NOT NULL, "quantity_sold" numeric(10, 2) NOT NULL, "unit_selling_price_bhd" numeric(10, 3) NOT NULL, "total_sales_bhd" numeric(12, 3) NOT NULL, "theoretical_cost_bhd" numeric(12, 3) NOT NULL, "channel" varchar(40) DEFAULT 'Dine-In' NOT NULL, "recorded_by" varchar(100) NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."payroll_approvals" ("id" serial PRIMARY KEY, "restaurant_id" integer NOT NULL, "payroll_month" varchar(10) NOT NULL, "employee_count" integer NOT NULL, "total_basic_bhd" numeric(12, 3) NOT NULL, "total_deductions_bhd" numeric(12, 3) NOT NULL, "total_net_payable_bhd" numeric(12, 3) NOT NULL, "status" varchar(20) DEFAULT 'APPROVED' NOT NULL, "approved_by" varchar(100) NOT NULL, "approved_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."inventory_periods" ("id" serial PRIMARY KEY, "restaurant_id" integer NOT NULL, "branch_id" integer NOT NULL, "period_month" varchar(10) NOT NULL, "opening_value_bhd" numeric(12, 3) DEFAULT '0.000' NOT NULL, "purchases_value_bhd" numeric(12, 3) DEFAULT '0.000' NOT NULL, "closing_value_bhd" numeric(12, 3) DEFAULT '0.000' NOT NULL, "actual_cogs_bhd" numeric(12, 3) DEFAULT '0.000' NOT NULL, "status" varchar(20) DEFAULT 'CLOSED' NOT NULL, "closed_by" varchar(100) NOT NULL, "closed_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."operating_expenses" ("id" serial PRIMARY KEY, "restaurant_id" integer NOT NULL, "branch_id" integer, "expense_month" varchar(10) NOT NULL, "cost_type" varchar(20) NOT NULL, "category" varchar(60) NOT NULL, "description" text DEFAULT '', "amount_bhd" numeric(12, 3) NOT NULL, "recorded_by" varchar(100) NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS ${q}."delivery_commission_settings" ("id" serial PRIMARY KEY, "restaurant_id" integer NOT NULL UNIQUE, "talabat_pct" numeric(5, 2) DEFAULT '25.00' NOT NULL, "keeta_pct" numeric(5, 2) DEFAULT '20.00' NOT NULL, "jahez_pct" numeric(5, 2) DEFAULT '22.00' NOT NULL, "ahlan_pct" numeric(5, 2) DEFAULT '20.00' NOT NULL, "updated_at" timestamp DEFAULT now() NOT NULL);`,
  ];

  await sql.transaction((tx) =>
    ddlStatements.map((s) =>
      tx(Object.assign([s], { raw: [s] }) as unknown as TemplateStringsArray)
    )
  );

  try {
    const existingBranchCountRows = await rawSql(`SELECT COUNT(*)::int AS cnt FROM ${q}."branches"`);
    const existingStaffCountRows = await rawSql(`SELECT COUNT(*)::int AS cnt FROM ${q}."staff_employees"`);
    const existingProdCountRows = await rawSql(`SELECT COUNT(*)::int AS cnt FROM ${q}."company_products"`);
    const alreadyPopulated =
      Number(existingBranchCountRows?.[0]?.cnt || 0) > 0 ||
      Number(existingStaffCountRows?.[0]?.cnt || 0) > 0 ||
      Number(existingProdCountRows?.[0]?.cnt || 0) > 0;

    if (!alreadyPopulated) {
      const branchSub = `SELECT id FROM public."branches" WHERE restaurant_id = ${restaurantId}`;
      const prodSub = `SELECT id FROM public."company_products" WHERE restaurant_id = ${restaurantId}`;
      const recSub = `SELECT id FROM public."recipes" WHERE restaurant_id = ${restaurantId}`;
      const poSub = `SELECT id FROM public."purchase_orders" WHERE branch_id IN (${branchSub})`;

      const copyPairs: [string, string][] = [
        ["branches", `restaurant_id = ${restaurantId}`],
        ["suppliers", `restaurant_id = ${restaurantId}`],
        ["company_products", `restaurant_id = ${restaurantId}`],
        ["location_products", `branch_id IN (${branchSub})`],
        ["unit_cost_history", `product_id IN (${prodSub})`],
        ["recipes", `restaurant_id = ${restaurantId}`],
        ["recipe_ingredients", `recipe_id IN (${recSub})`],
        ["purchase_orders", `branch_id IN (${branchSub})`],
        ["purchase_order_items", `po_id IN (${poSub})`],
        ["inventory_counts", `branch_id IN (${branchSub})`],
        ["prep_batches", `branch_id IN (${branchSub})`],
        ["waste_logs", `branch_id IN (${branchSub})`],
        ["transfers", `to_branch_id IN (${branchSub})`],
        ["pos_integrations", `branch_id IN (${branchSub})`],
        ["pos_item_mappings", `branch_id IN (${branchSub})`],
        ["pos_csv_templates", `branch_id IN (${branchSub})`],
        ["pos_sync_logs", `branch_id IN (${branchSub})`],
        ["labor_shifts", `branch_id IN (${branchSub})`],
        ["shift_requests", `branch_id IN (${branchSub})`],
        ["checklists", `branch_id IN (${branchSub})`],
        ["kds_tickets", `branch_id IN (${branchSub})`],
        ["guest_sms_logs", `branch_id IN (${branchSub})`],
        ["lms_courses", `restaurant_id = ${restaurantId}`],
        ["safe_logs", `branch_id IN (${branchSub})`],
        ["api_keys", `restaurant_id = ${restaurantId}`],
        ["sales_forecast_buckets", `branch_id IN (${branchSub})`],
        ["forecast_events", `restaurant_id = ${restaurantId}`],
        ["staff_employees", `restaurant_id = ${restaurantId}`],
        ["staff_absences", `restaurant_id = ${restaurantId}`],
        ["manual_daily_sales", `restaurant_id = ${restaurantId}`],
        ["itemized_sales", `restaurant_id = ${restaurantId}`],
        ["payroll_approvals", `restaurant_id = ${restaurantId}`],
        ["inventory_periods", `restaurant_id = ${restaurantId}`],
        ["operating_expenses", `restaurant_id = ${restaurantId}`],
        ["delivery_commission_settings", `restaurant_id = ${restaurantId}`],
      ];

      for (const [tbl, whereClause] of copyPairs) {
        try {
          await rawSql(
            `INSERT INTO ${q}."${tbl}" SELECT * FROM public."${tbl}" WHERE ${whereClause} ON CONFLICT DO NOTHING;`
          );
          await rawSql(
            `SELECT setval(pg_get_serial_sequence('${q}."${tbl}"', 'id'), COALESCE((SELECT MAX(id) FROM ${q}."${tbl}"), 1), (SELECT COUNT(*) > 0 FROM ${q}."${tbl}"));`
          );
        } catch {
          // Ignore empty or missing legacy table
        }
      }
    }
  } catch (migrationErr) {
    console.error(`[tenant migration ${schemaName}]:`, migrationErr);
  }

  provisionedSchemas.add(schemaName);
  return tables;
}

export async function getTenantForRestaurantId(restaurantId: number) {
  await ensureCoreRestaurantColumns();
  const [rest] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);

  if (!rest) return null;

  const schemaName = rest.schemaName || buildTenantSchemaName(rest.id, rest.code);
  if (!rest.schemaName) {
    await db
      .update(restaurants)
      .set({ schemaName })
      .where(eq(restaurants.id, rest.id));
  }

  const tables = await provisionTenantSchema(rest.id, schemaName);
  return {
    restaurant: { ...rest, schemaName },
    schemaName,
    tables,
  };
}
