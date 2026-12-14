import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const adminClient = () => createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } });

async function authorize() {
  const session = await createClient();
  const { data: { user }, error } = await session.auth.getUser();
  if (error || !user) return { response: NextResponse.json({ error: "Please sign in." }, { status: 401 }) };
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || !process.env.SUPABASE_SERVICE_ROLE_KEY) return { response: NextResponse.json({ error: "Student import is not configured on the server." }, { status: 503 }) };
  const admin = adminClient();
  const { data: profile } = await admin.from("profiles").select("id,role,is_active").eq("id", user.id).maybeSingle();
  if (!profile || profile.role !== "admin" || !profile.is_active) return { response: NextResponse.json({ error: "Administrator access is required." }, { status: 403 }) };
  return { user, admin };
}

function parseCsv(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some(value => value.trim())) rows.push(row);
      row = [];
    } else field += char;
  }
  row.push(field);
  if (row.some(value => value.trim())) rows.push(row);
  return rows;
}

const normalizeHeader = (value: unknown) => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
const aliases: Record<string, string[]> = {
  admission_number: ["admissionnumber", "admissionno", "admno", "registrationnumber", "studentnumber"],
  full_name: ["fullname", "studentname", "name"],
  email: ["email", "emailaddress", "officialemail"],
  phone: ["phone", "phonenumber", "mobile", "telephone"],
  course: ["course", "programme", "program", "courseprogramme"],
  department: ["department", "departmentname", "departmentcode"],
  academic_year: ["academicyear", "year", "intakeyear"],
};
function mapRows(matrix: string[][]) {
  if (!matrix.length) throw new Error("The selected file is empty.");
  const headers = matrix[0].map(normalizeHeader);
  const indexes: Record<string, number> = {};
  for (const [field, names] of Object.entries(aliases)) {
    const index = headers.findIndex(header => names.includes(header));
    if (index >= 0) indexes[field] = index;
  }
  const missing = ["admission_number", "full_name", "email", "course"].filter(field => indexes[field] === undefined);
  if (missing.length) throw new Error("Missing required columns: " + missing.map(field => ({ admission_number: "Admission Number", full_name: "Full Name", email: "Email", course: "Course / Programme" }[field])).join(", ") + ".");
  return matrix.slice(1).map((cells, index) => {
    const value = (field: string) => indexes[field] === undefined ? "" : String(cells[indexes[field]] ?? "").trim();
    return { rowNumber: index + 2, admission_number: value("admission_number"), full_name: value("full_name"), email: value("email").toLowerCase(), phone: value("phone"), course: value("course"), department: value("department"), academic_year: value("academic_year") || "2026/2027" };
  }).filter(row => Object.values(row).some(value => String(value).trim()));
}

async function readRows(file: File) {
  const extension = file.name.toLowerCase().split(".").pop();
  if (!["csv", "xlsx"].includes(extension || "")) throw new Error("Upload a .csv or .xlsx Excel file.");
  if (file.size > 5 * 1024 * 1024) throw new Error("The file must be 5 MB or smaller.");
  const buffer = Buffer.from(await file.arrayBuffer());
  if (extension === "csv") return mapRows(parseCsv(buffer.toString("utf8").replace(/^\uFEFF/, "")));
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as any);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("The Excel workbook has no worksheet.");
  const matrix: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, row => {
    const values: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
      values[columnNumber - 1] = cell.text || String(cell.value ?? "");
    });
    matrix.push(values);
  });
  return mapRows(matrix);
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authorize();
    if ("response" in auth) return auth.response;
    const form = await request.formData();
    const file = form.get("file");
    const mode = form.get("mode");
    if (!(file instanceof File) || !["preview", "import"].includes(String(mode))) return NextResponse.json({ error: "Choose a CSV or Excel file and preview it before importing." }, { status: 400 });
    const rows = await readRows(file);
    if (!rows.length) return NextResponse.json({ error: "No student records were found below the header row." }, { status: 400 });
    if (rows.length > 500) return NextResponse.json({ error: "Import is limited to 500 students per file. Split the file into smaller batches." }, { status: 400 });

    const admissionNumbers = rows.map(row => row.admission_number.trim()).filter(Boolean);
    const { data: existing, error: lookupError } = await auth.admin.from("students").select("admission_number").in("admission_number", [...new Set(admissionNumbers)]);
    if (lookupError) return NextResponse.json({ error: "Could not check existing admission numbers. No records were imported." }, { status: 500 });
    const existingSet = new Set((existing || []).map(row => row.admission_number.toLowerCase()));
    const departmentNames = [...new Set(rows.map(row => row.department.toLowerCase()).filter(Boolean))];
    const { data: departments, error: departmentError } = await auth.admin.from("departments").select("id,name,code");
    if (departmentError) return NextResponse.json({ error: "Could not validate departments. No records were imported." }, { status: 500 });
    const departmentMap = new Map<string, string>();
    for (const department of departments || []) {
      departmentMap.set(department.name.trim().toLowerCase(), department.id);
      if (department.code) departmentMap.set(department.code.trim().toLowerCase(), department.id);
    }
    const seenAdmissions = new Set<string>();
    const seenEmails = new Set<string>();
    const checked = rows.map(row => {
      const errors: string[] = [];
      const admission = row.admission_number.trim().toLowerCase();
      const email = row.email.trim().toLowerCase();
      if (!row.admission_number || row.admission_number.length > 80) errors.push("Valid admission number is required.");
      else if (row.admission_number.length < 6) errors.push("Admission number is shorter than 6 characters. Create this student individually and set an initial password of at least 6 characters.");
      if (!row.full_name || row.full_name.length > 160) errors.push("Valid full name is required.");
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("Valid email address is required.");
      if (!row.course || row.course.length > 160) errors.push("Course / programme is required.");
      if (existingSet.has(admission)) errors.push("Admission number already exists in the database.");
      if (seenAdmissions.has(admission)) errors.push("Admission number is duplicated in this file.");
      if (email && seenEmails.has(email)) errors.push("Email is duplicated in this file.");
      if (row.department && !departmentMap.has(row.department.toLowerCase())) errors.push("Department was not found. Use an existing department name or code.");
      if (admission) seenAdmissions.add(admission);
      if (email) seenEmails.add(email);
      return { ...row, department_id: row.department ? departmentMap.get(row.department.toLowerCase()) || null : null, errors, status: errors.length ? "Needs correction" : "Ready" };
    });
    const ready = checked.filter(row => row.errors.length === 0);
    if (mode === "preview") return NextResponse.json({ rows: checked, total: checked.length, ready: ready.length, rejected: checked.length - ready.length, preview: true });

    if (!ready.length) return NextResponse.json({ error: "No valid rows are ready to import. Correct the flagged rows and upload the file again.", rows: checked, total: checked.length, ready: 0, imported: 0, rejected: checked.length }, { status: 400 });
    const imported: number[] = [];
    const failed: Array<{ rowNumber: number; error: string }> = [];
    for (const row of ready) {
      const { data: student, error: insertError } = await auth.admin.from("students").insert({
        admission_number: row.admission_number.trim(), full_name: row.full_name.trim(), email: row.email.trim().toLowerCase(),
        phone: row.phone.trim() || null, course: row.course.trim(), department_id: row.department_id,
        academic_year: row.academic_year.trim() || "2026/2027",
      }).select("id").single();
      if (insertError || !student) {
        failed.push({ rowNumber: row.rowNumber, error: insertError?.code === "23505" ? "Admission number already exists." : "Database rejected this student record." });
        continue;
      }

      const { data: created, error: authError } = await auth.admin.auth.admin.createUser({
        email: row.email.trim().toLowerCase(),
        password: row.admission_number.trim(),
        email_confirm: true,
        user_metadata: { username: row.admission_number.trim(), full_name: row.full_name.trim() },
      });
      if (authError || !created.user) {
        await auth.admin.from("students").delete().eq("id", student.id);
        const reason = authError?.code === "email_exists"
          ? "Email already exists in Supabase Auth; no student record was kept."
          : "Login account creation failed; no student record was kept.";
        failed.push({ rowNumber: row.rowNumber, error: reason });
        continue;
      }

      const { data: linked } = await auth.admin.from("students").select("profile_id").eq("id", student.id).maybeSingle();
      if (linked?.profile_id !== created.user.id) {
        await auth.admin.auth.admin.deleteUser(created.user.id);
        await auth.admin.from("students").delete().eq("id", student.id);
        failed.push({ rowNumber: row.rowNumber, error: "Student login could not be linked; both incomplete records were rolled back." });
        continue;
      }
      imported.push(row.rowNumber);
    }
    if (imported.length) await auth.admin.from("audit_logs").insert({ actor_id: auth.user.id, action: "students_bulk_imported_with_accounts", entity_table: "students", metadata: { imported_count: imported.length, failed_count: failed.length, source_file: file.name } });
    return NextResponse.json({ ok: failed.length === 0, total: checked.length, ready: ready.length, imported: imported.length, rejected: checked.length - imported.length, importedRows: imported, failedRows: failed, message: imported.length + " student account(s) created. Username and initial password are each student's admission number." }, { status: failed.length ? 207 : 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Student import failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
