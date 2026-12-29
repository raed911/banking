"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/owner";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/action";
import { addDays, localDay, localToUtc } from "@/lib/appointments/time";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, METHODS } from "./constants";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const tnd = z.string().trim().transform((s) => Number(s.replace(/\s/g, "").replace(",", "."))).pipe(z.number().positive().max(100_000_000));
const opt = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));

export async function saveEntry(entryId: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId, user } = await requireOwner();
  const kind = z.enum(["income", "expense"]).safeParse(form.get("kind"));
  if (!kind.success) return { error: "validation" };
  const p = z.object({
    category: z.enum(kind.data === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES), amount: tnd, occurred_on: day,
    label: opt(120), note: opt(500), method: z.enum(METHODS).optional().or(z.literal("")),
    unpaid: z.string().optional(), due_on: day.optional().or(z.literal("")), attachment_path: opt(300),
  }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues.some((i) => i.path[0] === "amount") ? "invalid_amount" : "validation" };
  const v = p.data;
  if (v.attachment_path && !v.attachment_path.startsWith(`${merchantId}/`)) return { error: "validation" };
  const unpaid = kind.data === "expense" && v.unpaid === "on";
  const row = {
    category: v.category, amount_millimes: Math.round(v.amount * 1000), occurred_on: v.occurred_on, label: v.label || null, note: v.note || null,
    method: v.method || null, status: unpaid ? "unpaid" : "paid", due_on: unpaid ? v.due_on || null : null, paid_on: unpaid ? null : v.occurred_on,
    attachment_path: v.attachment_path || null,
  };
  const supabase = await createClient();
  const { error } = entryId
    ? await supabase.from("finance_entries").update(row).eq("id", z.uuid().parse(entryId))
    : await supabase.from("finance_entries").insert({ ...row, merchant_id: merchantId, kind: kind.data, created_by: user.id });
  if (error) return { error: "generic" };
  revalidatePath("/dashboard/finance");
  return { ok: true };
}

export async function markPaid(entryId: string, paidOn: string) {
  await requireOwner();
  const supabase = await createClient();
  await supabase.from("finance_entries").update({ status: "paid", paid_on: day.parse(paidOn) }).eq("id", z.uuid().parse(entryId));
  revalidatePath("/dashboard/finance");
}

export async function deleteEntry(entryId: string) {
  await requireOwner();
  const supabase = await createClient();
  const { data } = await supabase.from("finance_entries").select("attachment_path").eq("id", z.uuid().parse(entryId)).maybeSingle();
  const { error } = await supabase.from("finance_entries").delete().eq("id", entryId);
  if (!error && data?.attachment_path) await supabase.storage.from("finance-docs").remove([data.attachment_path]);
  revalidatePath("/dashboard/finance");
}

/** Short-lived link to view an invoice photo (private bucket). */
export async function attachmentUrl(path: string) {
  const { merchantId } = await requireOwner();
  if (!path.startsWith(`${merchantId}/`)) return null;
  const supabase = await createClient();
  const { data } = await supabase.storage.from("finance-docs").createSignedUrl(path, 120);
  return data?.signedUrl ?? null;
}

export async function saveRecurring(_: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId } = await requireOwner();
  const p = z.object({ label: z.string().trim().min(1).max(120), category: z.enum(EXPENSE_CATEGORIES), amount: tnd, day_of_month: z.coerce.number().int().min(1).max(28) }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("finance_recurring").insert({ merchant_id: merchantId, label: p.data.label, category: p.data.category, amount_millimes: Math.round(p.data.amount * 1000), day_of_month: p.data.day_of_month });
  if (error) return { error: "generic" };
  revalidatePath("/dashboard/finance");
  return { ok: true };
}

export async function setRecurringActive(id: string, active: boolean) {
  await requireOwner();
  const supabase = await createClient();
  await supabase.from("finance_recurring").update({ active }).eq("id", z.uuid().parse(id));
  revalidatePath("/dashboard/finance");
}

export async function deleteRecurring(id: string) {
  await requireOwner();
  const supabase = await createClient();
  await supabase.from("finance_recurring").delete().eq("id", z.uuid().parse(id));
  revalidatePath("/dashboard/finance");
}

// ───────── staff & salaries ─────────
const staffSchema = z.object({
  full_name: z.string().trim().min(1).max(120), job_title: opt(80), phone: opt(30), salary: tnd.or(z.literal("0").transform(() => 0)),
  pay_day: z.coerce.number().int().min(1).max(28), start_date: day, end_date: day.optional().or(z.literal("")), notes: opt(500),
  pointage: z.literal("on").optional(), daily_hours: z.coerce.number().min(1).max(24).optional(), rest_weekday: z.enum(["", "0", "1", "2", "3", "4", "5", "6"]).optional(),
});

export async function saveStaff(staffId: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId } = await requireOwner();
  const p = staffSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues.some((i) => i.path[0] === "salary") ? "invalid_amount" : "validation" };
  const v = p.data;
  if (v.end_date && v.end_date < v.start_date) return { error: "invalid_dates" };
  const row = { full_name: v.full_name, job_title: v.job_title || null, phone: v.phone || null, monthly_salary_millimes: Math.round(v.salary * 1000), pay_day: v.pay_day,
    start_date: v.start_date, end_date: v.end_date || null, notes: v.notes || null,
    pointage: v.pointage === "on", daily_hours: v.daily_hours ?? 8, rest_weekday: v.rest_weekday ? Number(v.rest_weekday) : null };
  const supabase = await createClient();
  const { error } = staffId
    ? await supabase.from("finance_staff").update(row).eq("id", z.uuid().parse(staffId))
    : await supabase.from("finance_staff").insert({ ...row, merchant_id: merchantId });
  if (error) return { error: "generic" };
  revalidatePath("/dashboard/finance/staff");
  return { ok: true };
}

/** The owner clocks a worker in or out, now. */
export async function clockStaff(staffId: string, action: "in" | "out"): Promise<ActionState> {
  const { merchantId } = await requireOwner();
  const id = z.uuid().parse(staffId);
  const supabase = await createClient();
  const now = new Date();
  if (action === "in") {
    const { data: mer } = await supabase.from("merchants").select("timezone").eq("id", merchantId).single();
    const { error } = await supabase.from("finance_attendance").insert({ merchant_id: merchantId, staff_id: id, work_date: localDay(now, mer?.timezone ?? "Africa/Tunis"), clock_in: now.toISOString() });
    if (error) return { error: error.code === "23505" ? "already_in" : "generic" };
  } else {
    const { data: open } = await supabase.from("finance_attendance").select("id, clock_in").eq("staff_id", id).is("clock_out", null).maybeSingle();
    if (!open) return { error: "not_in" };
    // a shift left open for more than a day is closed at 24 h: the owner then corrects it by hand
    const out = Math.min(now.getTime(), Date.parse(open.clock_in) + 24 * 3600_000);
    const { error } = await supabase.from("finance_attendance").update({ clock_out: new Date(out).toISOString() }).eq("id", open.id);
    if (error) return { error: "generic" };
  }
  revalidatePath("/dashboard/finance/staff");
  revalidatePath("/dashboard");
  return { ok: true };
}

const shiftSchema = z.object({ work_date: day, time_in: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), time_out: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) });
/** A forgotten day added by hand (leaving before the arrival time means the next morning). */
export async function addShift(staffId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId } = await requireOwner();
  const p = shiftSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { data: mer } = await supabase.from("merchants").select("timezone").eq("id", merchantId).single();
  const tz = mer?.timezone ?? "Africa/Tunis";
  if (p.data.work_date > localDay(new Date(), tz)) return { error: "future_day" };
  const cin = localToUtc(p.data.work_date, p.data.time_in, tz);
  let cout = localToUtc(p.data.work_date, p.data.time_out, tz);
  if (cout <= cin) cout = localToUtc(addDays(p.data.work_date, 1), p.data.time_out, tz);
  const { error } = await supabase.from("finance_attendance").insert({ merchant_id: merchantId, staff_id: z.uuid().parse(staffId), work_date: p.data.work_date, clock_in: cin.toISOString(), clock_out: cout.toISOString() });
  if (error) return { error: "generic" };
  revalidatePath("/dashboard/finance/staff");
  return { ok: true };
}

export async function deleteShift(shiftId: string) {
  await requireOwner();
  const supabase = await createClient();
  await supabase.from("finance_attendance").delete().eq("id", z.uuid().parse(shiftId));
  revalidatePath("/dashboard/finance/staff");
}

export async function deleteStaff(staffId: string) {
  await requireOwner();
  const supabase = await createClient();
  await supabase.from("finance_staff").delete().eq("id", z.uuid().parse(staffId)); // past salary entries stay in the books
  revalidatePath("/dashboard/finance/staff");
}

export async function giveAdvance(staffId: string, month: string, _: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId, user } = await requireOwner();
  const p = z.object({ amount: tnd, given_on: day, method: z.enum(METHODS).optional().or(z.literal("")), note: opt(200) }).safeParse(Object.fromEntries(form));
  if (!p.success || !/^\d{4}-\d{2}$/.test(month)) return { error: "invalid_amount" };
  const supabase = await createClient();
  const { data: s } = await supabase.from("finance_staff").select("full_name").eq("id", z.uuid().parse(staffId)).single();
  if (!s) return { error: "generic" };
  const { error } = await supabase.from("finance_entries").insert({
    merchant_id: merchantId, kind: "expense", category: "salaries", amount_millimes: Math.round(p.data.amount * 1000), occurred_on: p.data.given_on, paid_on: p.data.given_on,
    label: `Avance · ${s.full_name}`, note: p.data.note || null, method: p.data.method || "cash", staff_id: staffId, salary_month: `${month}-01`, salary_kind: "advance", created_by: user.id,
  });
  if (error) return { error: "generic" };
  revalidatePath("/dashboard/finance", "layout");
  return { ok: true };
}

export async function paySalary(staffId: string, month: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireOwner();
  const p = z.object({ amount: tnd, paid_on: day, method: z.enum(METHODS) }).safeParse(Object.fromEntries(form));
  if (!p.success || !/^\d{4}-\d{2}$/.test(month)) return { error: "invalid_amount" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("pay_salary", { p_staff_id: z.uuid().parse(staffId), p_month: `${month}-01`, p_amount_millimes: Math.round(p.data.amount * 1000), p_method: p.data.method, p_paid_on: p.data.paid_on });
  if (error) return { error: "generic" };
  const r = data as { ok: boolean; error?: string };
  if (!r.ok) return { error: r.error ?? "generic" };
  revalidatePath("/dashboard/finance", "layout");
  return { ok: true };
}

// ───────── products & stock ─────────
export async function saveProduct(productId: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId } = await requireOwner();
  const money0 = z.string().trim().transform((s) => (s === "" ? 0 : Number(s.replace(/\s/g, "").replace(",", ".")))).pipe(z.number().min(0).max(100_000_000));
  const p = z.object({ name: z.string().trim().min(1).max(120), reference: opt(60), buy: money0, sell: money0, low: z.coerce.number().int().min(0).max(100000), initial: z.coerce.number().int().min(0).max(1000000).optional() }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "validation" };
  const v = p.data;
  const row = { name: v.name, reference: v.reference || null, buy_price_millimes: Math.round(v.buy * 1000), sell_price_millimes: Math.round(v.sell * 1000), low_stock_threshold: v.low };
  const supabase = await createClient();
  if (productId) {
    const { error } = await supabase.from("products").update(row).eq("id", z.uuid().parse(productId));
    if (error) return { error: "generic" };
  } else {
    const { data, error } = await supabase.from("products").insert({ ...row, merchant_id: merchantId }).select("id").single();
    if (error || !data) return { error: "generic" };
    if (v.initial) await supabase.rpc("adjust_stock", { p_product_id: data.id, p_new_qty: v.initial, p_note: "Stock initial" });
  }
  revalidatePath("/dashboard/finance/sales");
  return { ok: true };
}

export async function setProductActive(productId: string, active: boolean) {
  await requireOwner();
  const supabase = await createClient();
  await supabase.from("products").update({ active }).eq("id", z.uuid().parse(productId));
  revalidatePath("/dashboard/finance/sales");
}

export async function restock(productId: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireOwner();
  const p = z.object({ qty: z.coerce.number().int().min(1).max(100000), cost: tnd.or(z.literal("0").transform(() => 0)), supplier: opt(120), unpaid: z.string().optional(), due_on: day.optional().or(z.literal("")), method: z.enum(METHODS).optional().or(z.literal("")) }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_purchase", { p_product_id: z.uuid().parse(productId), p_qty: p.data.qty, p_unit_cost_millimes: Math.round(p.data.cost * 1000), p_supplier: p.data.supplier || undefined,
    p_paid: p.data.unpaid !== "on", p_due_on: p.data.due_on || undefined, p_method: p.data.method || "cash" });
  if (error || !(data as { ok: boolean }).ok) return { error: "generic" };
  revalidatePath("/dashboard/finance", "layout");
  return { ok: true };
}

export async function setStock(productId: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireOwner();
  const p = z.object({ qty: z.coerce.number().int().min(0).max(1000000), note: opt(200) }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("adjust_stock", { p_product_id: z.uuid().parse(productId), p_new_qty: p.data.qty, p_note: p.data.note || undefined });
  if (error) return { error: "generic" };
  revalidatePath("/dashboard/finance/sales");
  return { ok: true };
}

export async function recordSale(input: { items: { productId: string; qty: number; price: number }[]; method: string; phone?: string; customerName?: string; note?: string }) {
  const { merchantId } = await requireOwner();
  const p = z.object({
    items: z.array(z.object({ productId: z.uuid(), qty: z.number().int().min(1).max(10000), price: z.number().min(0).max(100_000_000) })).min(1).max(50),
    method: z.enum(METHODS), phone: z.string().trim().max(30).optional(), customerName: z.string().trim().max(120).optional(), note: z.string().trim().max(300).optional(),
  }).safeParse(input);
  if (!p.success) return { ok: false as const, error: "validation" };
  const supabase = await createClient();
  let customerId: string | undefined;
  let customerName = p.data.customerName || undefined;
  if (p.data.phone) {
    const { normalizePhone } = await import("@/lib/phone");
    const phone = normalizePhone(p.data.phone);
    if (!phone) return { ok: false as const, error: "invalid_phone" };
    const { data: c } = await supabase.from("customers").select("id, first_name, last_name").eq("merchant_id", merchantId).eq("phone", phone).is("deleted_at", null).maybeSingle();
    if (!c) return { ok: false as const, error: "customer_not_found" };
    customerId = c.id;
    customerName ??= `${c.first_name} ${c.last_name ?? ""}`.trim();
  }
  const { data, error } = await supabase.rpc("record_sale", {
    p_merchant_id: merchantId, p_items: p.data.items.map((i) => ({ product_id: i.productId, qty: i.qty, unit_price_millimes: Math.round(i.price * 1000) })),
    p_method: p.data.method, p_customer_id: customerId, p_customer_name: customerName, p_note: p.data.note || undefined,
  });
  if (error) return { ok: false as const, error: "generic" };
  const r = data as { ok: boolean; error?: string; product?: string; stock?: number; number?: string; sale_id?: string };
  if (!r.ok) return { ok: false as const, error: r.error ?? "generic", product: r.product, stock: r.stock };
  revalidatePath("/dashboard/finance", "layout");
  return { ok: true as const, number: r.number!, saleId: r.sale_id! };
}

export async function cancelSale(saleId: string) {
  await requireOwner();
  const supabase = await createClient();
  await supabase.rpc("cancel_sale", { p_sale_id: z.uuid().parse(saleId) });
  revalidatePath("/dashboard/finance", "layout");
}

// ───────── equipment ─────────
export async function saveEquipment(equipmentId: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId, user } = await requireOwner();
  const money0 = z.string().trim().transform((s) => (s === "" ? 0 : Number(s.replace(/\s/g, "").replace(",", ".")))).pipe(z.number().min(0).max(100_000_000));
  const p = z.object({ name: z.string().trim().min(1).max(120), price: money0, purchased_on: day.optional().or(z.literal("")), supplier: opt(120), serial_number: opt(80),
    warranty_until: day.optional().or(z.literal("")), status: z.enum(["in_use", "repair", "retired"]), notes: opt(500), book: z.string().optional() }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "validation" };
  const v = p.data;
  const row = { name: v.name, purchase_price_millimes: Math.round(v.price * 1000), purchased_on: v.purchased_on || null, supplier: v.supplier || null, serial_number: v.serial_number || null,
    warranty_until: v.warranty_until || null, status: v.status, notes: v.notes || null };
  const supabase = await createClient();
  if (equipmentId) {
    const { error } = await supabase.from("equipment").update(row).eq("id", z.uuid().parse(equipmentId));
    if (error) return { error: "generic" };
  } else {
    let expenseId: string | null = null;
    if (v.book === "on" && row.purchase_price_millimes > 0) {
      const { data: e } = await supabase.from("finance_entries").insert({ merchant_id: merchantId, kind: "expense", category: "equipment", amount_millimes: row.purchase_price_millimes,
        occurred_on: row.purchased_on ?? new Date().toISOString().slice(0, 10), paid_on: row.purchased_on ?? new Date().toISOString().slice(0, 10), label: `Matériel · ${v.name}`.slice(0, 120), created_by: user.id }).select("id").single();
      expenseId = e?.id ?? null;
    }
    const { error } = await supabase.from("equipment").insert({ ...row, merchant_id: merchantId, expense_entry_id: expenseId });
    if (error) return { error: "generic" };
  }
  revalidatePath("/dashboard/finance", "layout");
  return { ok: true };
}

export async function deleteEquipment(equipmentId: string) {
  await requireOwner();
  const supabase = await createClient();
  await supabase.from("equipment").delete().eq("id", z.uuid().parse(equipmentId)); // the purchase expense stays in the books
  revalidatePath("/dashboard/finance/equipment");
}
