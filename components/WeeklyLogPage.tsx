"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { createClient } from "@/lib/supabase/client";
import { BookOpen, CalendarDays, CheckCircle2, Clock3, QrCode, Save, Send, ShieldCheck } from "lucide-react";

type WeeklyEntry = {
  id: string; week_number: number; entry_date: string; time_in: string | null; time_out: string | null;
  activity: string; learnings: string | null; challenges: string | null; student_confirmed: boolean;
  status: "draft" | "submitted" | "approved" | "rejected"; supervisor_comment: string | null;
};
const dateInNairobi = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const weekFor = (date: string, start: string) => Math.floor((Date.parse(date + "T00:00:00Z") - Date.parse(start + "T00:00:00Z")) / 604800000) + 1;

export function WeeklyLogPage() {
  const [studentId, setStudentId] = useState("");
  const [placement, setPlacement] = useState<any>(null);
  const [rows, setRows] = useState<WeeklyEntry[]>([]);
  const [date, setDate] = useState(dateInNairobi());
  const [timeIn, setTimeIn] = useState("08:00");
  const [timeOut, setTimeOut] = useState("17:00");
  const [activity, setActivity] = useState("");
  const [learnings, setLearnings] = useState("");
  const [challenges, setChallenges] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [qrImage, setQrImage] = useState("");
  const [reviewUrl, setReviewUrl] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const db = createClient();
    const { data: auth } = await db.auth.getUser();
    if (!auth.user) { setNotice("Please sign in again."); setLoading(false); return; }
    let student: any = null;
    const resolved = await fetch("/api/student/resolve-account", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store" });
    const resolvedData = await resolved.json();
    if (resolved.ok && resolvedData.student) student = resolvedData.student;
    if (!student) {
      const { data } = await db.from("students").select("id").eq("profile_id", auth.user.id).maybeSingle();
      student = data;
    }
    if (!student?.id) { setNotice("Your student record is not linked to this account."); setLoading(false); return; }
    setStudentId(student.id);
    const { data: pl, error: plError } = await db.from("placements")
      .select("id,start_date,end_date,status,organizations(name,physical_address)")
      .eq("student_id", student.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (plError || !pl) { setPlacement(null); setRows([]); setNotice("Submit your attachment placement and wait for institutional approval before starting the weekly log."); setLoading(false); return; }
    setPlacement(pl);
    const { data: list, error } = await db.from("weekly_logs").select("*").eq("student_id", student.id).eq("placement_id", pl.id).order("entry_date", { ascending: true });
    if (error) setNotice("Weekly log records could not be loaded: " + error.message);
    setRows((list || []) as WeeklyEntry[]);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const week = useMemo(() => placement?.start_date ? weekFor(date, placement.start_date) : 0, [date, placement]);
  const currentWeekRows = rows.filter(row => row.week_number === week);
  const currentWeekStatus = currentWeekRows.some(row => row.status === "approved") ? "Approved"
    : currentWeekRows.some(row => row.status === "submitted") ? "Submitted"
    : currentWeekRows.some(row => row.status === "rejected") ? "Needs correction"
    : currentWeekRows.length ? "Draft" : "Not started";

  function editRow(row: WeeklyEntry) {
    setEditing(row.id); setDate(row.entry_date); setTimeIn(row.time_in || ""); setTimeOut(row.time_out || "");
    setActivity(row.activity); setLearnings(row.learnings || ""); setChallenges(row.challenges || ""); setConfirmed(row.student_confirmed);
  }

  async function saveDraft(event: React.FormEvent) {
    event.preventDefault();
    if (!studentId || !placement?.id) return;
    if (!activity.trim()) { setNotice("Describe the work you completed."); return; }
    if (week < 1 || week > 12 || date < placement.start_date || date > placement.end_date) { setNotice("Choose a date within your approved 12-week attachment period."); return; }
    if (timeIn && timeOut && timeOut <= timeIn) { setNotice("Time out must be later than time in."); return; }
    setBusy(true); setNotice("");
    const db = createClient();
    const payload = { student_id: studentId, placement_id: placement.id, entry_date: date, time_in: timeIn || null, time_out: timeOut || null, activity: activity.trim(), learnings: learnings.trim() || null, challenges: challenges.trim() || null, student_confirmed: confirmed, status: "draft" };
    const result = editing
      ? await db.from("weekly_logs").update(payload).eq("id", editing).select("id").maybeSingle()
      : await db.from("weekly_logs").insert(payload).select("id").maybeSingle();
    if (result.error) setNotice(result.error.message);
    else { setNotice("Daily training entry saved as a draft."); setEditing(null); setActivity(""); setLearnings(""); setChallenges(""); setConfirmed(false); await load(); }
    setBusy(false);
  }

  async function submitWeek(weekNumber: number) {
    if (!window.confirm("Submit all saved entries for this week? You will not be able to edit them unless the supervisor rejects them.")) return;
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/weekly-log/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ weekNumber }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || "Submission failed.");
      setNotice("Week " + weekNumber + " submitted for workplace supervisor review."); await load();
    } catch (error: any) { setNotice(error.message || "Could not submit this week."); }
    setBusy(false);
  }

  async function createSupervisorQr() {
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/weekly-log/qr", { method: "POST" });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || "Could not create supervisor link.");
      setReviewUrl(result.url); setQrImage(await QRCode.toDataURL(result.url, { width: 220, margin: 2 }));
      setNotice("Show this QR code to your workplace supervisor when the weekly report is ready for review.");
    } catch (error: any) { setNotice(error.message || "Could not create supervisor QR."); }
    setBusy(false);
  }

  if (loading) return <main className="loading">Loading your weekly training log…</main>;
  if (!placement) return <main className="pageShell"><section className="panel"><h1>Weekly Training Log</h1><p>{notice || "An approved placement is required."}</p></section></main>;
  if (placement.status !== "active") return <main className="pageShell"><section className="panel"><h1>Weekly Training Log</h1><p>Your placement is awaiting institutional approval. Weekly training entries become available after the ILO approves the placement.</p></section></main>;

  return <main className="pageShell weeklyLogPage">
    <header className="pageHeading"><div><h1>Weekly Training Log</h1><p>Record daily work and submit one weekly report for remote workplace verification.</p></div><span className={"pill " + (currentWeekStatus === "Approved" ? "green" : currentWeekStatus === "Submitted" ? "amber" : "neutral")}>{currentWeekStatus}</span></header>
    {notice && <div className="complianceNotice" role="status">{notice}</div>}
    <section className="panel">
      <div className="panelTitle"><div><b>{(placement as any).organizations?.name || "My attachment workplace"}</b><small>{placement.start_date} – {placement.end_date}</small></div><CalendarDays /></div>
      <div className="formGrid">
        <label>Week<select value={week || ""} onChange={e => { const next = Number(e.target.value); const d = new Date(placement.start_date + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + (next - 1) * 7); setDate(d.toISOString().slice(0,10)); }}><option value="">Select week</option>{Array.from({length:12},(_,i)=><option key={i+1} value={i+1}>Week {i+1}</option>)}</select></label>
        <label>Entry date<input type="date" min={placement.start_date} max={placement.end_date} value={date} onChange={e=>setDate(e.target.value)}/></label>
        <label>Time in<input type="time" value={timeIn} onChange={e=>setTimeIn(e.target.value)}/></label>
        <label>Time out<input type="time" value={timeOut} onChange={e=>setTimeOut(e.target.value)}/></label>
      </div>
      <form onSubmit={saveDraft} className="weeklyLogForm">
        <label>Daily activities<textarea rows={4} value={activity} onChange={e=>setActivity(e.target.value)} placeholder="Describe the tasks completed at the workstation…" required/></label>
        <label>What did you learn?<textarea rows={3} value={learnings} onChange={e=>setLearnings(e.target.value)} placeholder="Skills, tools and knowledge gained"/></label>
        <label>Challenges encountered<textarea rows={3} value={challenges} onChange={e=>setChallenges(e.target.value)} placeholder="Any challenges and how you handled them"/></label>
        <label className="checkLine"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I confirm this entry accurately describes work completed at my approved workstation.</label>
        <div className="buttonRow"><button className="primary" disabled={busy || currentWeekRows.some(r=>r.status==="submitted"||r.status==="approved")}><Save size={16}/>{busy?"Saving…":editing?"Update draft":"Save daily entry"}</button><button type="button" className="secondaryAction" onClick={()=>{setEditing(null);setActivity("");setLearnings("");setChallenges("");setConfirmed(false)}}>Clear form</button></div>
      </form>
    </section>
    <section className="panel">
      <div className="panelTitle"><div><b>Week {week || "—"} entries</b><small>Daily records are submitted together for weekly review.</small></div><BookOpen/></div>
      {currentWeekRows.length ? currentWeekRows.map(row=><article className="weeklyEntry" key={row.id}>
        <div><b>{row.entry_date}</b><small>{row.time_in || "—"} – {row.time_out || "—"}</small></div>
        <p>{row.activity}</p>{row.learnings&&<p><b>Learning:</b> {row.learnings}</p>}{row.challenges&&<p><b>Challenges:</b> {row.challenges}</p>}
        <div className="weeklyEntryFooter"><span className={"pill "+(row.status==="approved"?"green":row.status==="submitted"?"amber":row.status==="rejected"?"red":"neutral")}>{row.status}</span>{row.status==="rejected"&&row.supervisor_comment&&<small>Supervisor: {row.supervisor_comment}</small>}{["draft","rejected"].includes(row.status)&&<button className="textButton" onClick={()=>editRow(row)}>Edit</button>}</div>
      </article>) : <p className="empty">No entries saved for this week yet.</p>}
      <button className="primary" disabled={busy || !currentWeekRows.length || currentWeekRows.some(r=>r.status==="submitted"||r.status==="approved") || currentWeekRows.some(r=>!r.student_confirmed)} onClick={()=>void submitWeek(week)}><Send size={16}/>Submit Week {week}</button>
      {currentWeekRows.some(r=>!r.student_confirmed)&&<small className="formHint">Confirm each daily entry before submitting the week.</small>}
    </section>
    <section className="panel">
      <div className="panelTitle"><div><b>Workplace supervisor verification</b><small>No supervisor account is created. The supervisor opens a secure QR link for this placement.</small></div><ShieldCheck/></div>
      <p>Once you submit a week, show the QR code to your workplace supervisor. They can review and approve or return the weekly report from their phone.</p>
      <button className="secondaryAction" onClick={()=>void createSupervisorQr()} disabled={busy}><QrCode size={16}/>Generate supervisor QR</button>
      {qrImage&&<div className="qrPanel"><img src={qrImage} alt="Supervisor weekly review QR code"/><p>{reviewUrl}</p><button className="secondaryAction" onClick={()=>navigator.clipboard?.writeText(reviewUrl)}>Copy secure review link</button></div>}
    </section>
    <section className="panel"><div className="panelTitle"><div><b>All 12 weeks</b><small>Progress across your attachment period.</small></div><Clock3/></div>
      <div className="weekProgress">{Array.from({length:12},(_,i)=>{const n=i+1;const group=rows.filter(r=>r.week_number===n);const status=group.some(r=>r.status==="approved")?"Approved":group.some(r=>r.status==="submitted")?"Submitted":group.some(r=>r.status==="rejected")?"Rejected":group.length?"Draft":"Not started";return <button key={n} className="weekProgressItem" onClick={()=>{const d=new Date(placement.start_date+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+(n-1)*7);setDate(d.toISOString().slice(0,10));}}><b>Week {n}</b><span>{status}</span></button>})}</div>
    </section>
  </main>;
}
