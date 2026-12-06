"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type PlacementRow = {
  id: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
  students?: { full_name?: string; admission_number?: string; course?: string } | null;
  organizations?: { name?: string; physical_address?: string } | null;
  contact?: { id: string; company_contact_name: string | null; company_contact_phone: string | null; institution_verified_at: string | null; verification_comment: string | null } | null;
};

export function PlacementVerificationPage() {
  const [rows, setRows] = useState<PlacementRow[]>([]);
  const [comments, setComments] = useState<Record<string, string>>({});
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
      setNotice("Placement records could not be loaded. Check administrator permissions.");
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
      setNotice("Supervisor submissions could not be loaded. Check administrator permissions.");
      setRows([]);
      setLoading(false);
      return;
    }
    const latest = new Map<string, any>();
    for (const item of confirmations || []) if (!latest.has(item.placement_id)) latest.set(item.placement_id, item);
    setRows((placements || []).map((p: any) => ({ ...p, contact: latest.get(p.id) || null })));
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function decide(row: PlacementRow, decision: "approve" | "reject") {
    const comment = comments[row.id] || "";
    if (decision === "reject" && comment.trim().length < 5) {
      setNotice("Add a correction note of at least five characters before returning a placement.");
      return;
    }
    setBusy(row.id);
    setNotice("");
    try {
      const response = await fetch("/api/admin/placement-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ placementId: row.id, decision, comment }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The request could not be completed.");
      setNotice(decision === "approve" ? "Placement verified and approved." : "Placement returned to the student for correction.");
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
    <div className="pageContent">
      <div className="pageHeading">
        <div><h1>Placement Verification</h1><p>Review placements sourced and submitted by students before approving workplace attachment.</p></div>
        <button className="secondary" onClick={() => void load()} disabled={loading}>Refresh</button>
      </div>
      <div className="statsGrid">
        <div className="statCard"><span>Awaiting review</span><strong>{rows.filter(r => r.status === "pending").length}</strong></div>
        <div className="statCard"><span>Returned for correction</span><strong>{rows.filter(r => r.status === "rejected").length}</strong></div>
        <div className="statCard"><span>Verified placements</span><strong>{verified.length}</strong></div>
      </div>
      {notice && <div className="notice" role="status">{notice}</div>}
      {loading ? <section className="panel">Loading placement submissions…</section> : pending.length === 0 ? (
        <section className="panel"><h3>No placements awaiting review</h3><p>New student submissions will appear here.</p></section>
      ) : pending.map(row => (
        <section className="panel" key={row.id}>
          <div className="panelHeader"><div><h3>{row.students?.full_name || "Student record"}</h3><p>{row.students?.admission_number || "No admission number"} · {row.students?.course || "Course not recorded"}</p></div><span className={row.status === "rejected" ? "statusBadge warning" : "statusBadge"}>{row.status === "rejected" ? "Returned for correction" : "Pending verification"}</span></div>
          <div className="detailGrid">
            <div><small>Attachment company</small><b>{row.organizations?.name || "Not provided"}</b></div>
            <div><small>Company location</small><b>{row.organizations?.physical_address || "Not provided"}</b></div>
            <div><small>Workplace supervisor</small><b>{row.contact?.company_contact_name || "Not provided"}</b></div>
            <div><small>Supervisor phone</small><b>{row.contact?.company_contact_phone || "Not provided"}</b></div>
            <div><small>Attachment period</small><b>{row.start_date || "—"} to {row.end_date || "—"}</b></div>
          </div>
          {row.contact?.verification_comment && <p className="reviewNote">Previous note: {row.contact.verification_comment}</p>}
          <label className="reviewComment">Verification note / correction reason<textarea value={comments[row.id] || ""} onChange={e => setComments(old => ({ ...old, [row.id]: e.target.value }))} placeholder="Record how the company and supervisor were contacted, or explain what the student must correct." rows={3}/></label>
          <div className="profileActions">
            <button className="primary" disabled={busy === row.id || !row.contact?.company_contact_name || !row.contact?.company_contact_phone} onClick={() => void decide(row, "approve")}>{busy === row.id ? "Saving…" : "Verify and approve"}</button>
            <button className="secondary" disabled={busy === row.id} onClick={() => void decide(row, "reject")}>Return for correction</button>
          </div>
          <p className="helpText">Before approval, independently contact the employer using reliable contact information. A phone number entered by the student is not proof of the supervisor’s identity.</p>
        </section>
      ))}
    </div>
  );
}
