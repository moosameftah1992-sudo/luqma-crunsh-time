import {
  pgTable, serial, text, integer, numeric, boolean, timestamp, jsonb, varchar,
} from "drizzle-orm/pg-core";

// 1. RBAC, USERS & IMMUTABLE AUDIT LOGS
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: varchar("username", { length: 100 }).notNull().unique(),
  email: varchar("email", { length: 180 }).notNull(),
  fullNameAr: text("full_name_ar").notNull(),
  fullNameEn: text("full_name_en").notNull(),
  passwordHash: text("password_hash").notNull(),
  posPin: varchar("pos_pin", { length: 20 }),
  role: varchar("role", { length: 50 }).notNull(),
  isProtectedSuperAdmin: boolean("is_protected_super_admin").default(false).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  restaurantId: integer("restaurant_id"),
  branchIds: jsonb("branch_ids").$type<number[]>().default([]),
  hourlyWageBhd: numeric("hourly_wage_bhd", { precision: 10, scale: 3 }).default("0.000"),
  primaryStation: varchar("primary_station", { length: 60 }),
  secondaryStations: jsonb("secondary_stations").$type<string[]>().default([]),
  hireDate: varchar("hire_date", { length: 20 }),
  permissions: jsonb("permissions").$type<{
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
  }>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const auditLogs = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  actorUserId: integer("actor_user_id"),
  actorUsername: varchar("actor_username", { length: 100 }).notNull(),
  entityType: varchar("entity_type", { length: 80 }).notNull(),
  entityId: varchar("entity_id", { length: 80 }).notNull(),
  actionType: varchar("action_type", { length: 60 }).notNull(),
  restaurantId: integer("restaurant_id"),
  branchId: integer("branch_id"),
  summaryAr: text("summary_ar").notNull(),
  summaryEn: text("summary_en").notNull(),
  beforeSnapshot: jsonb("before_snapshot"),
  afterSnapshot: jsonb("after_snapshot"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 2. SAAS SUBSCRIPTIONS, BILLING, PAYMENTS & INVOICES
export const subscriptionPlans = pgTable("subscription_plans", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 60 }).notNull().unique(),
  nameAr: text("name_ar").notNull(),
  nameEn: text("name_en").notNull(),
  descriptionAr: text("description_ar").notNull(),
  descriptionEn: text("description_en").notNull(),
  monthlyPriceBhd: numeric("monthly_price_bhd", { precision: 10, scale: 3 }).notNull(),
  annualPriceBhd: numeric("annual_price_bhd", { precision: 10, scale: 3 }).notNull(),
  annualDiscountPct: numeric("annual_discount_pct", { precision: 5, scale: 2 }).default("15.00"),
  setupFeeBhd: numeric("setup_fee_bhd", { precision: 10, scale: 3 }).default("0.000"),
  includedBranches: integer("included_branches").notNull(),
  extraBranchPriceBhd: numeric("extra_branch_price_bhd", { precision: 10, scale: 3 }).notNull(),
  maxEmployees: integer("max_employees").notNull(),
  trialDays: integer("trial_days").default(14).notNull(),
  entitlements: jsonb("entitlements").$type<{
    Inventory: boolean; Labor: boolean; OpsExecution: boolean; KDS: boolean;
    GuestManagement: boolean; LMS: boolean; Insights: boolean; APIs: boolean; LivePOS: boolean;
  }>().notNull(),
  isArchived: boolean("is_archived").default(false).notNull(),
});

export const restaurants = pgTable("restaurants", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 40 }).notNull().unique(),
  nameAr: text("name_ar").notNull(),
  nameEn: text("name_en").notNull(),
  crNumber: varchar("cr_number", { length: 60 }),
  vatNumber: varchar("vat_number", { length: 60 }),
  logoUrl: text("logo_url"),
  schemaName: varchar("schema_name", { length: 80 }),
  status: varchar("status", { length: 30 }).default("ACTIVE").notNull(),
  baseCurrency: varchar("base_currency", { length: 10 }).default("BHD").notNull(),
  periodCycle: varchar("period_cycle", { length: 20 }).default("WEEKLY").notNull(),
  timezone: varchar("timezone", { length: 50 }).default("Asia/Bahrain").notNull(),
  preferences: jsonb("preferences").$type<{
    parMode: "STATIC" | "DYNAMIC";
    blindCountDefault: boolean;
    overtimeDailyHours: number;
    overtimeWeeklyHours: number;
    mandatoryBreakMinutes: number;
    posSyncIntervalMinutes: number;
  }>().default({
    parMode: "DYNAMIC", blindCountDefault: true, overtimeDailyHours: 8,
    overtimeWeeklyHours: 48, mandatoryBreakMinutes: 30, posSyncIntervalMinutes: 15,
  }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const tenantSubscriptions = pgTable("tenant_subscriptions", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull(),
  planId: integer("plan_id").references(() => subscriptionPlans.id).notNull(),
  billingCycle: varchar("billing_cycle", { length: 20 }).default("MONTHLY").notNull(),
  status: varchar("status", { length: 30 }).default("ACTIVE").notNull(),
  startDate: timestamp("start_date").notNull(),
  nextRenewalDate: timestamp("next_renewal_date").notNull(),
  frozenAt: timestamp("frozen_at"),
  preservedRemainingDays: integer("preserved_remaining_days"),
  autoRenew: boolean("auto_renew").default(true).notNull(),
  extraBranchesCount: integer("extra_branches_count").default(0).notNull(),
});

export const paymentSettings = pgTable("payment_settings", {
  id: serial("id").primaryKey(),
  methodCode: varchar("method_code", { length: 40 }).notNull().unique(),
  nameAr: text("name_ar").notNull(),
  nameEn: text("name_en").notNull(),
  isEnabled: boolean("is_enabled").default(true).notNull(),
  mode: varchar("mode", { length: 20 }).default("SANDBOX").notNull(),
  configJson: jsonb("config_json").$type<Record<string, string>>().default({}),
});

export const saasInvoices = pgTable("saas_invoices", {
  id: serial("id").primaryKey(),
  invoiceNumber: varchar("invoice_number", { length: 50 }).notNull().unique(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull(),
  subscriptionId: integer("subscription_id").references(() => tenantSubscriptions.id).notNull(),
  subtotalBhd: numeric("subtotal_bhd", { precision: 10, scale: 3 }).notNull(),
  vatRatePct: numeric("vat_rate_pct", { precision: 5, scale: 2 }).default("10.00").notNull(),
  vatAmountBhd: numeric("vat_amount_bhd", { precision: 10, scale: 3 }).notNull(),
  totalBhd: numeric("total_bhd", { precision: 10, scale: 3 }).notNull(),
  status: varchar("status", { length: 20 }).default("UNPAID").notNull(),
  dueDate: timestamp("due_date").notNull(),
  paidAt: timestamp("paid_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const subscriptionPayments = pgTable("subscription_payments", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull(),
  invoiceId: integer("invoice_id").references(() => saasInvoices.id),
  methodCode: varchar("method_code", { length: 40 }).notNull(),
  amountBhd: numeric("amount_bhd", { precision: 10, scale: 3 }).notNull(),
  referenceNumber: varchar("reference_number", { length: 120 }).notNull(),
  receiptUrl: text("receipt_url"),
  status: varchar("status", { length: 30 }).default("UNDER_REVIEW").notNull(),
  adminNotes: text("admin_notes"),
  paidAt: timestamp("paid_at").defaultNow().notNull(),
});

// 3. HIERARCHY, SUPPLIERS, PRODUCTS, RECIPES & INVENTORY
export const branches = pgTable("branches", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull(),
  code: varchar("code", { length: 40 }).notNull(),
  nameAr: text("name_ar").notNull(),
  nameEn: text("name_en").notNull(),
  governorate: varchar("governorate", { length: 60 }).notNull(),
  isCommissary: boolean("is_commissary").default(false).notNull(),
  blindCountEnabled: boolean("blind_count_enabled").default(true).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
});

export const suppliers = pgTable("suppliers", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull(),
  code: varchar("code", { length: 40 }).notNull(),
  nameAr: text("name_ar").notNull(),
  nameEn: text("name_en").notNull(),
  leadTimeDays: integer("lead_time_days").default(1).notNull(),
  glAccountCode: varchar("gl_account_code", { length: 40 }).default("5100-FOOD"),
  contactPhone: varchar("contact_phone", { length: 40 }),
});

export const companyProducts = pgTable("company_products", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull(),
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

export const locationProducts = pgTable("location_products", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
  productId: integer("product_id").references(() => companyProducts.id).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  localUnitCostBhd: numeric("local_unit_cost_bhd", { precision: 10, scale: 3 }),
  localParLevel: numeric("local_par_level", { precision: 10, scale: 2 }),
  bookOnHandQty: numeric("book_on_hand_qty", { precision: 10, scale: 3 }).default("0.000").notNull(),
  inTransitQty: numeric("in_transit_qty", { precision: 10, scale: 3 }).default("0.000").notNull(),
});

export const unitCostHistory = pgTable("unit_cost_history", {
  id: serial("id").primaryKey(),
  productId: integer("product_id").references(() => companyProducts.id).notNull(),
  previousCostBhd: numeric("previous_cost_bhd", { precision: 10, scale: 3 }).notNull(),
  newCostBhd: numeric("new_cost_bhd", { precision: 10, scale: 3 }).notNull(),
  changedAt: timestamp("changed_at").defaultNow().notNull(),
});

export const recipes = pgTable("recipes", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull(),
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

export const recipeIngredients = pgTable("recipe_ingredients", {
  id: serial("id").primaryKey(),
  recipeId: integer("recipe_id").references(() => recipes.id).notNull(),
  productId: integer("product_id").references(() => companyProducts.id).notNull(),
  quantity: numeric("quantity", { precision: 10, scale: 4 }).notNull(),
  unit: varchar("unit", { length: 30 }).notNull(),
});

export const purchaseOrders = pgTable("purchase_orders", {
  id: serial("id").primaryKey(),
  poNumber: varchar("po_number", { length: 50 }).notNull().unique(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
  supplierId: integer("supplier_id").references(() => suppliers.id).notNull(),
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

export const purchaseOrderItems = pgTable("purchase_order_items", {
  id: serial("id").primaryKey(),
  poId: integer("po_id").references(() => purchaseOrders.id).notNull(),
  productId: integer("product_id").references(() => companyProducts.id).notNull(),
  unit: varchar("unit", { length: 20 }).default("KG").notNull(),
  orderedQty: numeric("ordered_qty", { precision: 10, scale: 3 }).notNull(),
  receivedQty: numeric("received_qty", { precision: 10, scale: 3 }).default("0.000").notNull(),
  unitPriceBhd: numeric("unit_price_bhd", { precision: 10, scale: 3 }).notNull(),
  invoiceUnitPriceBhd: numeric("invoice_unit_price_bhd", { precision: 10, scale: 3 }),
});

export const inventoryCounts = pgTable("inventory_counts", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
  productId: integer("product_id").references(() => companyProducts.id).notNull(),
  countType: varchar("count_type", { length: 30 }).default("CYCLE").notNull(),
  bookQty: numeric("book_qty", { precision: 10, scale: 3 }).notNull(),
  physicalQty: numeric("physical_qty", { precision: 10, scale: 3 }).notNull(),
  varianceQty: numeric("variance_qty", { precision: 10, scale: 3 }).notNull(),
  varianceValueBhd: numeric("variance_value_bhd", { precision: 10, scale: 3 }).notNull(),
  countedAt: timestamp("counted_at").defaultNow().notNull(),
});

export const prepBatches = pgTable("prep_batches", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
  recipeId: integer("recipe_id").references(() => recipes.id).notNull(),
  batchCount: numeric("batch_count", { precision: 10, scale: 2 }).notNull(),
  totalCostBhd: numeric("total_cost_bhd", { precision: 10, scale: 3 }).notNull(),
  executedAt: timestamp("executed_at").defaultNow().notNull(),
});

export const wasteLogs = pgTable("waste_logs", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
  productId: integer("product_id").references(() => companyProducts.id).notNull(),
  reasonCode: varchar("reason_code", { length: 40 }).notNull(),
  quantity: numeric("quantity", { precision: 10, scale: 3 }).notNull(),
  costImpactBhd: numeric("cost_impact_bhd", { precision: 10, scale: 3 }).notNull(),
  loggedAt: timestamp("logged_at").defaultNow().notNull(),
});

export const transfers = pgTable("transfers", {
  id: serial("id").primaryKey(),
  fromBranchId: integer("from_branch_id").references(() => branches.id).notNull(),
  toBranchId: integer("to_branch_id").references(() => branches.id).notNull(),
  productId: integer("product_id").references(() => companyProducts.id).notNull(),
  orderWeightKg: numeric("order_weight_kg", { precision: 10, scale: 3 }).notNull(),
  fillWeightKg: numeric("fill_weight_kg", { precision: 10, scale: 3 }).notNull(),
  status: varchar("status", { length: 20 }).default("APPROVED").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 4. POS INTEGRATION HUB
export const posIntegrations = pgTable("pos_integrations", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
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

export const posItemMappings = pgTable("pos_item_mappings", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
  posSku: varchar("pos_sku", { length: 80 }).notNull(),
  posItemName: text("pos_item_name").notNull(),
  posCategory: varchar("pos_category", { length: 80 }),
  recipeId: integer("recipe_id").references(() => recipes.id),
  portionMultiplier: numeric("portion_multiplier", { precision: 6, scale: 2 }).default("1.00").notNull(),
  status: varchar("status", { length: 20 }).default("UNMAPPED").notNull(),
});

export const posCsvTemplates = pgTable("pos_csv_templates", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
  templateName: text("template_name").notNull(),
  columnMap: jsonb("column_map").$type<Record<string, string>>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const posSyncLogs = pgTable("pos_sync_logs", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
  source: varchar("source", { length: 40 }).notNull(),
  recordsProcessed: integer("records_processed").default(0).notNull(),
  unmappedItemsCount: integer("unmapped_items_count").default(0).notNull(),
  grossSalesBhd: numeric("gross_sales_bhd", { precision: 12, scale: 3 }).default("0.000"),
  status: varchar("status", { length: 20 }).notNull(),
  detailsJson: jsonb("details_json"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 5. LABOR, OPS, KDS, GUEST, LMS, SAFE & API KEYS
export const laborShifts = pgTable("labor_shifts", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
  userId: integer("user_id").references(() => users.id).notNull(),
  station: varchar("station", { length: 50 }).notNull(),
  shiftDate: varchar("shift_date", { length: 20 }).notNull(),
  startTime: varchar("start_time", { length: 10 }).notNull(),
  endTime: varchar("end_time", { length: 10 }).notNull(),
  scheduledCostBhd: numeric("scheduled_cost_bhd", { precision: 10, scale: 3 }).notNull(),
  status: varchar("status", { length: 20 }).default("PUBLISHED").notNull(),
});

export const shiftRequests = pgTable("shift_requests", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
  userId: integer("user_id").references(() => users.id).notNull(),
  requestType: varchar("request_type", { length: 30 }).notNull(), // SWAP | TIME_OFF
  details: text("details").notNull(),
  status: varchar("status", { length: 20 }).default("PENDING").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const checklists = pgTable("checklists", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
  titleAr: text("title_ar").notNull(),
  titleEn: text("title_en").notNull(),
  type: varchar("type", { length: 30 }).notNull(),
  status: varchar("status", { length: 20 }).default("PENDING").notNull(),
  tempReadingC: numeric("temp_reading_c", { precision: 5, scale: 1 }),
  correctiveAction: text("corrective_action"),
  completedAt: timestamp("completed_at"),
});

export const kdsTickets = pgTable("kds_tickets", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
  orderNumber: varchar("order_number", { length: 40 }).notNull(),
  channel: varchar("channel", { length: 30 }).notNull(),
  station: varchar("station", { length: 30 }).notNull(),
  itemsJson: jsonb("items_json").$type<{ name: string; qty: number; notes?: string }[]>().notNull(),
  status: varchar("status", { length: 20 }).default("IN_PROGRESS").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const guestSmsLogs = pgTable("guest_sms_logs", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
  guestPhone: varchar("guest_phone", { length: 40 }).notNull(),
  direction: varchar("direction", { length: 20 }).notNull(), // OUTBOUND | INBOUND
  message: text("message").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const lmsCourses = pgTable("lms_courses", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull(),
  titleAr: text("title_ar").notNull(),
  titleEn: text("title_en").notNull(),
  scormVersion: varchar("scorm_version", { length: 30 }).default("SCORM 1.2"),
  assignedRole: varchar("assigned_role", { length: 50 }).default("KITCHEN_STOCK_STAFF"),
  passingScorePct: integer("passing_score_pct").default(80).notNull(),
  qrStationCode: varchar("qr_station_code", { length: 60 }),
});

export const safeLogs = pgTable("safe_logs", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
  businessDate: varchar("business_date", { length: 20 }).notNull(),
  openingBalanceBhd: numeric("opening_balance_bhd", { precision: 10, scale: 3 }).notNull(),
  cashDropsBhd: numeric("cash_drops_bhd", { precision: 10, scale: 3 }).default("0.000"),
  payoutsBhd: numeric("payouts_bhd", { precision: 10, scale: 3 }).default("0.000"),
  closingBalanceBhd: numeric("closing_balance_bhd", { precision: 10, scale: 3 }).notNull(),
  varianceBhd: numeric("variance_bhd", { precision: 10, scale: 3 }).default("0.000"),
});

export const apiKeys = pgTable("api_keys", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull(),
  label: text("label").notNull(),
  keyPrefix: varchar("key_prefix", { length: 40 }).notNull(),
  scopes: jsonb("scopes").$type<string[]>().default(["sales:read", "inventory:read"]),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});


// 6. AI DEMAND FORECASTING & SEASONALITY ENGINE
export const salesForecastBuckets = pgTable("sales_forecast_buckets", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
  businessDate: varchar("business_date", { length: 20 }).notNull(),
  dayOfWeek: integer("day_of_week").notNull(), // 0=Sun ... 6=Sat
  hourSlot: integer("hour_slot").notNull(), // 0-23
  minuteSlot: integer("minute_slot").default(0).notNull(), // 0, 15, 30, 45
  actualSalesBhd: numeric("actual_sales_bhd", { precision: 10, scale: 3 }).notNull(),
  guestCount: integer("guest_count").default(0).notNull(),
  checkCount: integer("check_count").default(0).notNull(),
  channel: varchar("channel", { length: 30 }).default("Dine-In").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const forecastEvents = pgTable("forecast_events", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull(),
  nameAr: text("name_ar").notNull(),
  nameEn: text("name_en").notNull(),
  eventDate: varchar("event_date", { length: 20 }).notNull(),
  liftMultiplier: numeric("lift_multiplier", { precision: 5, scale: 2 }).default("1.15").notNull(),
});


// 7. RESTAURANT STAFF PAYROLL, ABSENCES & CUSTOM SALARY CYCLES (ISOLATED PER RESTAURANT)
export const staffEmployees = pgTable("staff_employees", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull(),
  branchId: integer("branch_id").references(() => branches.id),
  fullNameAr: text("full_name_ar").notNull(),
  fullNameEn: text("full_name_en").notNull(),
  jobTitle: varchar("job_title", { length: 80 }).notNull(),
  basicSalaryBhd: numeric("basic_salary_bhd", { precision: 10, scale: 3 }).notNull(),
  allowancesBhd: numeric("allowances_bhd", { precision: 10, scale: 3 }).default("0.000").notNull(),
  overtimeHours: numeric("overtime_hours", { precision: 6, scale: 2 }).default("0.00").notNull(),
  bonusesBhd: numeric("bonuses_bhd", { precision: 10, scale: 3 }).default("0.000").notNull(),
  advancesBhd: numeric("advances_bhd", { precision: 10, scale: 3 }).default("0.000").notNull(),
  sioDeductionBhd: numeric("sio_deduction_bhd", { precision: 10, scale: 3 }).default("0.000").notNull(),
  payrollStartDay: integer("payroll_start_day").default(1).notNull(), // e.g., 1 or 25
  payrollEndDay: integer("payroll_end_day").default(30).notNull(),    // e.g., 30 or 24
  isActive: boolean("is_active").default(true).notNull(),
  createdBy: varchar("created_by", { length: 100 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const staffAbsences = pgTable("staff_absences", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull(),
  employeeId: integer("employee_id").references(() => staffEmployees.id).notNull(),
  absenceDate: varchar("absence_date", { length: 20 }).notNull(),
  daysCount: numeric("days_count", { precision: 4, scale: 1 }).default("1.0").notNull(),
  reason: text("reason").default("Unexcused Absence"),
  deductionBhd: numeric("deduction_bhd", { precision: 10, scale: 3 }).notNull(),
  recordedBy: varchar("recorded_by", { length: 100 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});


// 8. MANUAL DAILY SALES BY CHANNEL & GUEST COUNT (Talabat, Keeta, Jahez, Ahlan, Card, Cash)
export const manualDailySales = pgTable("manual_daily_sales", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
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


// 9. ITEMIZED DISH SALES (DEDUCTS RECIPE INGREDIENTS FROM INVENTORY AUTOMATICALLY)
export const itemizedSales = pgTable("itemized_sales", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
  businessDate: varchar("business_date", { length: 20 }).notNull(),
  recipeId: integer("recipe_id").references(() => recipes.id).notNull(),
  quantitySold: numeric("quantity_sold", { precision: 10, scale: 2 }).notNull(),
  unitSellingPriceBhd: numeric("unit_selling_price_bhd", { precision: 10, scale: 3 }).notNull(),
  totalSalesBhd: numeric("total_sales_bhd", { precision: 12, scale: 3 }).notNull(),
  theoreticalCostBhd: numeric("theoretical_cost_bhd", { precision: 12, scale: 3 }).notNull(),
  channel: varchar("channel", { length: 40 }).default("Dine-In").notNull(),
  recordedBy: varchar("recorded_by", { length: 100 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 10. MONTHLY PAYROLL APPROVALS (AUTO-DETECTED MONTH)
export const payrollApprovals = pgTable("payroll_approvals", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull(),
  payrollMonth: varchar("payroll_month", { length: 10 }).notNull(), // YYYY-MM
  employeeCount: integer("employee_count").notNull(),
  totalBasicBhd: numeric("total_basic_bhd", { precision: 12, scale: 3 }).notNull(),
  totalDeductionsBhd: numeric("total_deductions_bhd", { precision: 12, scale: 3 }).notNull(),
  totalNetPayableBhd: numeric("total_net_payable_bhd", { precision: 12, scale: 3 }).notNull(),
  status: varchar("status", { length: 20 }).default("APPROVED").notNull(),
  approvedBy: varchar("approved_by", { length: 100 }).notNull(),
  approvedAt: timestamp("approved_at").defaultNow().notNull(),
});


// 11. REAL INVENTORY PERIOD CLOSES (OPENING -> CLOSING ROLLOVER & LOCK)
export const inventoryPeriods = pgTable("inventory_periods", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull(),
  branchId: integer("branch_id").references(() => branches.id).notNull(),
  periodMonth: varchar("period_month", { length: 10 }).notNull(), // YYYY-MM
  openingValueBhd: numeric("opening_value_bhd", { precision: 12, scale: 3 }).default("0.000").notNull(),
  purchasesValueBhd: numeric("purchases_value_bhd", { precision: 12, scale: 3 }).default("0.000").notNull(),
  closingValueBhd: numeric("closing_value_bhd", { precision: 12, scale: 3 }).default("0.000").notNull(),
  actualCogsBhd: numeric("actual_cogs_bhd", { precision: 12, scale: 3 }).default("0.000").notNull(),
  status: varchar("status", { length: 20 }).default("CLOSED").notNull(),
  closedBy: varchar("closed_by", { length: 100 }).notNull(),
  closedAt: timestamp("closed_at").defaultNow().notNull(),
});

// 12. OPERATING EXPENSES (FIXED & VARIABLE COSTS FOR P&L)
export const operatingExpenses = pgTable("operating_expenses", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull(),
  branchId: integer("branch_id").references(() => branches.id),
  expenseMonth: varchar("expense_month", { length: 10 }).notNull(), // YYYY-MM
  costType: varchar("cost_type", { length: 20 }).notNull(), // FIXED | VARIABLE
  category: varchar("category", { length: 60 }).notNull(), // Rent | EWA | Internet | LMRA_SIO | Municipality | Packaging | Maintenance | Marketing | Other
  description: text("description").default(""),
  amountBhd: numeric("amount_bhd", { precision: 12, scale: 3 }).notNull(),
  recordedBy: varchar("recorded_by", { length: 100 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 13. DELIVERY AGGREGATOR COMMISSION RATES (PER RESTAURANT)
export const deliveryCommissionSettings = pgTable("delivery_commission_settings", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").references(() => restaurants.id).notNull().unique(),
  talabatPct: numeric("talabat_pct", { precision: 5, scale: 2 }).default("25.00").notNull(),
  keetaPct: numeric("keeta_pct", { precision: 5, scale: 2 }).default("20.00").notNull(),
  jahezPct: numeric("jahez_pct", { precision: 5, scale: 2 }).default("22.00").notNull(),
  ahlanPct: numeric("ahlan_pct", { precision: 5, scale: 2 }).default("20.00").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
