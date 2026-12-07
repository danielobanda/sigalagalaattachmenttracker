"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type ContactMethod = "phone_call" | "official_email" | "physical_visit" | "official_letter" | "other";
type ContactOutcome = "confirmed" | "not_reached" | "details_mismatch" | "employer_denied" | "pending";
type VerificationForm = {
  method: ContactMethod;
  outcome: ContactOutcome;
  contactedAt: string;
  contactName: string;
  contactPhone: string;
  notes: string;
};
type AuditRow = {
  id: string;
  placement_id: string;
  decision: "approve" | "reject";
  contact_method: ContactMethod;
  contact_outcome: ContactOutcome;
  contacted_at: string;
  employer_contact_name: string | null;
  employer_contact_phone: string | null;
  notes: string;
  verified_by: string;
  created_at: string;
};
type PlacementRow = {
  id: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
  students?: { full_name?: string; admission_number?: string; course?: string } | null;
  organizations?: { name?: string; physical_address?: string } | null;
  contact?: { id: string; company_contact_name: string | null; company_contact_phone: string | null; institution_verified_at: string | null; verification_comment: string | null } | null;
};

const newForm = (): VerificationForm => ({
  method: "phone_call",
  outcome: "pending",
  contactedAt: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16),
  contactName: "",
  contactPhone: "",
  notes: "",
});

export function PlacementVerificationPage() {
  const [rows, setRows] = useState<PlacementRow[]>([]);
  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [forms, setForms] = useState<Record<string, VerificationForm>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setNotice("");
    const supabase = createClient();
    const { data: placements, error } = await supabase.from("placements")
      .select("id,status,start_date,end_date,students(full_name,admission_number,course),organizations(name,physical_address)")
      .order("created_at", { ascending: false });
    if (error) {
      setNotice("Placement records could not be loaded. Check that your ILO account has placement verification access.");
      setRows([]);
      setLoading(false);
      return;
    }
    const ids = (placements || []).map((p: any) => p.id);
    const { data: confirmations, error: confirmationError } = ids.length
      ? await supabase.from("student_placement_confirmations")
          .select("id,placement_id,company_contact_name,company_contact_phone,institution_verified_at,verification_comment,created_at")
          .in("placement_id", ids).order("created_at", { ascending: false })
      : { data: [], error: null };
    if (confirmationError) {
      setNotice("Supervisor submissions could not be loaded. Check that your ILO account has placement verification access.");
      setRows([]);
      setLoading(false);
      return;
    }
    const latest = new Map<string, any>();
    for (const item of confirmations || []) if (!latest.has(item.placement_id)) latest.set(item.placement_id, item);
    const mapped = (placements || []).map((p: any) => ({ ...p, contact: latest.get(p.id) || null }));
    setRows(mapped);
    setForms(current => {
      const next = { ...current };
      for (const row of mapped) if (!next[row.id]) next[row.id] = newForm();
      return next;
    });
    try {
      const historyResponse = await fetch("/api/admin/placement-verification", { cache: "no-store" });
      if (historyResponse.ok) {
        const history = await historyResponse.json();
        setAuditRows(Array.isArray(history.records) ? history.records : []);
      } else {
        setNotice("Placement submissions loaded, but verification history could not be retrieved.");
      }
    } catch {
      setNotice("Placement submissions loaded, but verification history could not be retrieved.");
    }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  function updateForm(id: string, patch: Partial<VerificationForm>) {
    setForms(current => ({ ...current, [id]: { ...(current[id] || newForm()), ...patch } }));
  }

  async function decide(row: PlacementRow, decision: "approve" | "reject") {
    const form = forms[row.id] || newForm();
    if (!row.contact?.id) {
      setNotice("Supervisor details have not been submitted for this placement.");
      return;
    }
    if (form.notes.trim().length < 5) {
      setNotice("Enter a verification note of at least five characters.");
      return;
    }
    if (decision === "approve" && form.outcome !== "confirmed") {
      setNotice("The employer must confirm the placement before approval.");
      return;
    }
    setBusy(row.id);
    setNotice("");
    try {
      const response = await fetch("/api/admin/placement-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          placementId: row.id,
          confirmationId: row.contact.id,
          decision,
          contactMethod: form.method,
          contactOutcome: form.outcome,
          contactedAt: new Date(form.contactedAt).toISOString(),
          employerContactName: form.contactName,
          employerContactPhone: form.contactPhone,
          notes: form.notes,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The request could not be completed.");
      setNotice(decision === "approve" ? "Employer confirmation recorded. Placement approved." : "Verification outcome recorded. Placement returned for correction.");
      await load();
    } catch (error: any) {
      setNotice(error?.message || "Unable to update placement status.");
    } finally {
      setBusy(null);
    }
  }

  const pending = rows.filter(row => row.status === "pending" || row.status === "rejected");
  const verified = rows.filter(row => row.status === "active");

  return (
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",marginBottom:18}}>
        <div><h1>ILO Placement Verification</h1><p>As the college-based Industrial Liaison Officer, contact employers, document the verification and approve student-submitted attachment placements.</p></div>
        <button className="primary" onClick={() => void load()} disabled={loading}>Refresh</button>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:12,marginBottom:18}}>
        <div className="panel"><small>Awaiting review</small><h2>{rows.filter(r => r.status === "pending").length}</h2></div>
        <div className="panel"><small>Returned for correction</small><h2>{rows.filter(r => r.status === "rejected").length}</h2></div>
        <div className="panel"><small>Verified placements</small><h2>{verified.length}</h2></div>
      </div>
      {notice && <div className="panel" role="status" style={{marginBottom:12}}>{notice}</div>}
      {loading ? <section className="panel">Loading placement submissions…</section> : pending.length === 0 ? (
        <section className="panel"><h3>No placements awaiting review</h3><p>New student submissions will appear here.</p></section>
      ) : pending.map(row => {
        const form = forms[row.id] || newForm();
        return (
          <section className="panel" key={row.id}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:12,flexWrap:"wrap"}}>
              <div><h3>{row.students?.full_name || "Student record"}</h3><p>{row.students?.admission_number || "No admission number"} · {row.students?.course || "Course not recorded"}</p></div>
              <span className="pill">{row.status === "rejected" ? "Returned for correction" : "Pending verification"}</span>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12,margin:"16px 0"}}>
              <div><small>Attachment company</small><p><b>{row.organizations?.name || "Not provided"}</b></p></div>
              <div><small>Company location</small><p><b>{row.organizations?.physical_address || "Not provided"}</b></p></div>
              <div><small>Workplace supervisor</small><p><b>{row.contact?.company_contact_name || "Not provided"}</b></p></div>
              <div><small>Supervisor phone</small><p><b>{row.contact?.company_contact_phone || "Not provided"}</b></p></div>
              <div><small>Attachment period</small><p><b>{row.start_date || "—"} to {row.end_date || "—"}</b></p></div>
            </div>
            {row.contact?.verification_comment && <p className="reviewNote">Previous note: {row.contact.verification_comment}</p>}
            <h4>Employer verification record</h4>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12}}>
              <label>Contact method<select value={form.method} onChange={e => updateForm(row.id,{method:e.target.value as ContactMethod})}>
                <option value="phone_call">Official phone call</option><option value="official_email">Official company email</option><option value="physical_visit">Physical workplace visit</option><option value="official_letter">Official letter</option><option value="other">Other verified method</option>
              </select></label>
              <label>Contact outcome<select value={form.outcome} onChange={e => updateForm(row.id,{outcome:e.target.value as ContactOutcome})}>
                <option value="pending">Contact made — awaiting confirmation</option><option value="confirmed">Employer confirmed details</option><option value="not_reached">Employer not reached</option><option value="details_mismatch">Details did not match</option><option value="employer_denied">Employer denied placement</option>
              </select></label>
              <label>Date and time contacted<input type="datetime-local" value={form.contactedAt} onChange={e => updateForm(row.id,{contactedAt:e.target.value})}/></label>
              <label>Name of employer representative<input value={form.contactName} onChange={e => updateForm(row.id,{contactName:e.target.value})} placeholder="Person contacted at the company"/></label>
              <label>Official contact phone / email<input value={form.contactPhone} onChange={e => updateForm(row.id,{contactPhone:e.target.value})} placeholder="Employer's verified contact detail"/></label>
            </div>
            <label style={{display:"block",marginTop:12}}>Verification notes<textarea value={form.notes} onChange={e => updateForm(row.id,{notes:e.target.value})} placeholder="Record who you contacted, the response, and any checks performed." rows={3}/></label>
            <div className="profileActions">
              <button className="primary" disabled={busy === row.id || !row.contact?.id || form.outcome !== "confirmed"} onClick={() => void decide(row, "approve")}>{busy === row.id ? "Saving…" : "Confirm employer and approve"}</button>
              <button className="primary" disabled={busy === row.id || !row.contact?.id} onClick={() => void decide(row, "reject")}>Return / record failed verification</button>
            </div>
            <p style={{fontSize:13,opacity:.8,marginTop:12}}>Approval is blocked unless the employer outcome is confirmed. Each decision is saved with the contact method, date, outcome, representative and officer's notes. Do not rely solely on the phone number supplied by the student.</p>
          </section>
        );
      })}
      <section className="panel" style={{marginTop:20}}>
        <h2>Recent employer verification history</h2>
        <p>Latest 100 recorded decisions. This history is available to active ILO and administrator accounts.</p>
        {auditRows.length === 0 ? <p>No verification decisions have been recorded yet.</p> : (
          <div style={{display:"grid",gap:12}}>
            {auditRows.map(record => (
              <article key={record.id} style={{borderTop:"1px solid var(--border, #ddd)",paddingTop:12}}>
                <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}>
                  <b>{record.decision === "approve" ? "Placement approved" : "Placement returned"}</b>
                  <small>{new Date(record.created_at).toLocaleString()}</small>
                </div>
                <p><b>Contact:</b> {record.contact_method.replaceAll("_"," ")} · <b>Outcome:</b> {record.contact_outcome.replaceAll("_"," ")}</p>
                {record.employer_contact_name && <p><b>Employer representative:</b> {record.employer_contact_name}</p>}
                {record.employer_contact_phone && <p><b>Official contact detail:</b> {record.employer_contact_phone}</p>}
                <p><b>Officer notes:</b> {record.notes}</p>
                <small>Placement reference: {record.placement_id} · Officer account: {record.verified_by}</small>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
