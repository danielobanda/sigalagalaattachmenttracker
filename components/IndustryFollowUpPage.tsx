"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { CalendarClock, PhoneCall, RefreshCw, ShieldCheck, AlertTriangle, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Followup = Record<string, any>;

const ratingOptions: Record<string, [string, string][]> = {
  attendance_status: [["regular","Regular attendance"],["irregular","Irregular attendance"],["rarely","Rarely attends"],["unknown","Not established"]],
  punctuality: [["punctual","Punctual"],["sometimes_late","Sometimes late"],["often_late","Often late"],["unknown","Not established"]],
  task_performance: [["excellent","Excellent"],["good","Good"],["fair","Fair"],["poor","Poor"],["unknown","Not established"]],
  skills_progress: [["excellent","Excellent"],["good","Good"],["fair","Fair"],["needs_support","Needs support"],["unknown","Not established"]],
  conduct: [["excellent","Excellent"],["good","Good"],["fair","Fair"],["poor","Poor"],["unknown","Not established"]],
  overall_rating: [["excellent","Excellent"],["good","Good"],["fair","Fair"],["poor","Poor"],["needs_attention","Needs attention"]],
};

export function IndustryFollowUpPage() {
  const [rows, setRows] = useState<Followup[]>([]);
  const [user, setUser] = useState<Followup | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("search");
    if (requested) setSearch(requested);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const db: any = createClient();
      const { data: auth, error: authError } = await db.auth.getUser();
      if (authError || !auth.user) throw new Error("Sign in to access industry supervisor follow-ups.");
      const { data: profile, error: profileError } = await db.from("profiles").select("id,role,department_id,is_active").eq("id", auth.user.id).single();
      if (profileError || !profile?.is_active || !["admin","hod","industrial_supervisor"].includes(profile.role)) throw new Error("Only the Industrial Liaison Officer (ILO), Administrator and HOD can access this module.");
      setUser(profile);
      const { data, error } = await db.from("industry_supervisor_followups")
        .select("*, students(full_name,admission_number,course), placements(start_date,end_date,organizations(name,physical_address))")
        .order("scheduled_for", { ascending: true }).limit(500);
      if (error) throw error;
      setRows(data || []);
    } catch (e: any) { setNotice(e.message || "Could not load follow-up records."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function saveFollowup(event: FormEvent<HTMLFormElement>, row: Followup) {
    event.preventDefault();
    if (!user) return;
    const form = new FormData(event.currentTarget);
    const status = String(form.get("status") || "completed");
    const nextDate = String(form.get("next_followup_at") || "");
    const payload: any = {
      status,
      called_by: user.id,
      called_at: new Date().toISOString(),
      attendance_status: form.get("attendance_status") || null,
      punctuality: form.get("punctuality") || null,
      task_performance: form.get("task_performance") || null,
      skills_progress: form.get("skills_progress") || null,
      conduct: form.get("conduct") || null,
      overall_rating: form.get("overall_rating") || null,
      feedback: String(form.get("feedback") || "").trim() || null,
      next_followup_at: status === "unreachable" ? (nextDate || null) : null,
    };
    if (status === "completed" && (!payload.attendance_status || !payload.overall_rating)) {
      setNotice("For a completed call, record at least attendance and overall performance."); return;
    }
    setBusyId(row.id); setNotice("");
    try {
      const db: any = createClient();
      const { error } = await db.from("industry_supervisor_followups").update(payload).eq("id", row.id);
      if (error) throw error;
      if (status === "unreachable" && nextDate) {
        const { data: latest, error: latestError } = await db.from("industry_supervisor_followups")
          .select("followup_number").eq("placement_id", row.placement_id)
          .order("followup_number", { ascending: false }).limit(1).maybeSingle();
        if (latestError) throw latestError;
        const { error: scheduleError } = await db.from("industry_supervisor_followups").insert({
          placement_id: row.placement_id,
          student_id: row.student_id,
          followup_number: Number(latest?.followup_number || row.followup_number || 0) + 1,
          scheduled_for: nextDate,
          status: "scheduled",
          supervisor_name: row.supervisor_name,
          supervisor_phone: row.supervisor_phone,
          created_by: user.id,
        });
        if (scheduleError) throw scheduleError;
      }
      setNotice(status === "unreachable" ? "Call attempt recorded. " + (nextDate ? "A new follow-up has been scheduled." : "No automatic retry was scheduled.") : "Supervisor follow-up saved.");
      await load();
    } catch (e: any) { setNotice("Could not save follow-up: " + (e.message || "Please try again.")); }
    finally { setBusyId(""); }
  }

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
  const visible = rows.filter(r => {
    const student = r.students || {};
    const company = r.placements?.organizations || {};
    const term = search.trim().toLowerCase();
    const matchesSearch = !term || [student.full_name, student.admission_number, company.name, r.supervisor_name].some(value => String(value || "").toLowerCase().includes(term));
    const matchesStatus = filter === "all" || (filter === "due" ? r.status === "scheduled" && r.scheduled_for <= today : r.status === filter);
    return matchesSearch && matchesStatus;
  });
  const due = rows.filter(r => r.status === "scheduled" && r.scheduled_for <= today).length;
  const completed = rows.filter(r => r.status === "completed").length;
  const unreachable = rows.filter(r => r.status === "unreachable").length;

  if (loading) return <div className="loading">Loading ILO industry follow-ups…</div>;
  return <section className="industryFollowups">
    <div className="pageHeading"><div><h1>ILO Industry Follow-up</h1><p>College follow-up calls to workplace supervisors to check student attendance, conduct and attachment progress.</p></div><button className="smallAction" onClick={() => void load()}><RefreshCw size={14}/> Refresh</button></div>
    {notice && <div className="complianceNotice" role="status">{notice}</div>}
    <div className="statGrid">
      <div className="metric"><span>Scheduled / due today</span><div><b>{due}</b><i><CalendarClock/></i></div></div>
      <div className="metric"><span>Completed calls</span><div><b>{completed}</b><i><CheckCircle2/></i></div></div>
      <div className="metric"><span>Unreachable attempts</span><div><b>{unreachable}</b><i><AlertTriangle/></i></div></div>
      <div className="metric"><span>Total follow-ups</span><div><b>{rows.length}</b><i><PhoneCall/></i></div></div>
    </div>
    <div className="industryFollowupToolbar">
      <div><ShieldCheck size={17}/><span>The ILO coordinates college follow-up calls; HODs monitor students within their departments.</span></div>
      <input className="industryFollowupSearch" value={search} onChange={e => setSearch(e.target.value)} placeholder="Find student by name, admission number or workplace…"/>\n      <select value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="all">All follow-ups</option><option value="due">Due / overdue</option><option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="unreachable">Unreachable</option><option value="cancelled">Cancelled</option>
      </select>
    </div>
    {!visible.length && <div className="panel"><p className="empty">No follow-up records match this filter. Follow-ups are scheduled after a placement has been verified by the college.</p></div>}
    {visible.map(row => {
      const student = row.students || {};
      const company = row.placements?.organizations || {};
      return <article className="panel industryFollowupCard" key={row.id}>
        <div className="industryFollowupHead">
          <div><span className="industryFollowupKicker">FOLLOW-UP {row.followup_number}</span><h2>{student.full_name || "Student"} <small>{student.admission_number || ""}</small></h2><p>{student.course || "Course not recorded"} · {company.name || "Workplace not recorded"}</p></div>
          <span className={"industryFollowupStatus " + row.status}>{row.status}</span>
        </div>
        <div className="industryFollowupMeta"><span><CalendarClock size={14}/> Scheduled: {row.scheduled_for}</span><span><PhoneCall size={14}/> {row.supervisor_name || "Supervisor"} · {row.supervisor_phone || "No phone"}</span></div>
        {row.status === "completed" ? <div className="industryFollowupSummary">
          <b>Overall: {(row.overall_rating || "not rated").replaceAll("_"," ")}</b><p>{row.feedback || "No additional feedback recorded."}</p>
          <small>Call recorded {row.called_at ? new Date(row.called_at).toLocaleString("en-KE") : ""} by {row.called_by || "staff"}</small>
        </div> : row.status === "cancelled" ? <p className="empty">This follow-up was cancelled.</p> : <form className="industryFollowupForm" onSubmit={e => void saveFollowup(e,row)}>
          <div className="industryFollowupGrid">
            {Object.entries(ratingOptions).map(([key, options]) => <label key={key}>{key.replaceAll("_"," ")}<select name={key} defaultValue={row[key] || ""} ><option value="">Select response…</option>{options.map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></label>)}
            <label>Call outcome<select name="status" defaultValue={row.status}><option value="completed">Supervisor reached / completed</option><option value="unreachable">Supervisor not reached</option></select></label>
            <label>Next follow-up date (if needed)<input type="date" name="next_followup_at" min={today}/></label>
          </div>
          <label className="industryFollowupFeedback">Supervisor feedback / call notes<textarea name="feedback" rows={3} defaultValue={row.feedback || ""} maxLength={3000} placeholder="Record what the supervisor said, concerns, support required or next actions…"/></label>
          <button className="primary" type="submit" disabled={busyId === row.id}>{busyId === row.id ? "Saving…" : "Save call record"}</button>
        </form>}
      </article>;
    })}
    <p className="industryFollowupFootnote">A call marked unreachable is not treated as a negative student assessment. If a retry date is entered, the system creates another scheduled follow-up and preserves the failed attempt.</p>
  </section>;
}
