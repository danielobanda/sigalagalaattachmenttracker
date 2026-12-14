"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, XCircle, ShieldCheck, Clock3, Building2, Smartphone, RefreshCw } from "lucide-react";

type Evidence = { name: string; url: string };
type Entry = { id: string; entry_date: string; tasks: string; skills: string[]; learning_reflection?: string | null; tools_used?: string | null; challenges?: string | null; hours_worked?: number | null; status: string; evidence: Evidence[] };
type ReviewData = {
  placement: { startDate: string; endDate: string; company: string; address: string };
  student: { name: string; admissionNumber: string; course?: string | null } | null;
  supervisor: { name: string; phoneMasked: string };
  entries: Entry[];
  expiresAt: string;
};

export function SupervisorWorkReview({ token }: { token: string }) {
  const [data, setData] = useState<ReviewData | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState("");
  const [phone, setPhone] = useState("");
  const [comment, setComment] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/supervisor-qr/" + encodeURIComponent(token), { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "This verification link is unavailable.");
      setData(result);
      setSelectedId(current => result.entries.some((entry: Entry) => entry.id === current) ? current : result.entries[0]?.id || "");
    } catch (e: any) { setError(e.message || "Unable to load submitted work."); }
  }, [token]);

  useEffect(() => { void load(); }, [load]);
  const selected = data?.entries.find(entry => entry.id === selectedId);

  async function decide(decision: "approved" | "rejected") {
    if (!selectedId) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/supervisor-qr/" + encodeURIComponent(token), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryId: selectedId, comment, decision, phone }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The review could not be submitted.");
      setComplete(decision);
      setPhone(""); setComment("");
      await load();
      window.setTimeout(() => setComplete(""), 4500);
    } catch (e: any) { setError(e.message || "The review could not be submitted."); }
    finally { setBusy(false); }
  }

  return <main className="supervisorReviewShell">
    <header className="supervisorReviewHeader"><div className="supervisorReviewBrand"><ShieldCheck size={25}/><div><b>SIGALAGALA NATIONAL POLYTECHNIC</b><small>ATTACHMENT WORK VERIFICATION</small></div></div></header>
    <section className="supervisorReviewCard">
      {complete && <div className="supervisorReviewComplete"><CheckCircle2 size={32}/><b>Logbook {complete === "approved" ? "approved" : "rejected"} successfully.</b><span>You can use this same QR code to review the next submitted entry.</span></div>}
      {error && !data ? <div className="supervisorReviewError"><XCircle size={35}/><h1>Verification unavailable</h1><p>{error}</p></div>
      : !data ? <div className="supervisorReviewLoading"><Clock3 size={24}/> Loading attachment records…</div>
      : <>
        <div className="supervisorReviewIntro"><span>WORKPLACE SUPERVISOR</span><h1>Student attachment logbook</h1><p>This QR code is assigned to this attachment placement and remains the same throughout the full three-month period. Review each submitted entry when ready.</p></div>
        <div className="supervisorReviewStudent"><div><small>STUDENT</small><b>{data.student?.name || "Student"}</b><span>Admission: {data.student?.admissionNumber || "—"}</span></div><div><small>COURSE / PROGRAMME</small><b>{data.student?.course || "—"}</b></div></div>
        <div className="supervisorReviewMeta"><div><Building2 size={16}/><span><b>{data.placement.company}</b><small>{data.placement.address}</small></span></div><div><Clock3 size={16}/><span><b>{data.placement.startDate} to {data.placement.endDate}</b><small>Fixed three-month attachment period</small></span></div></div>
        <div className="supervisorReviewSection">
          <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}><h2>Submitted logbooks ({data.entries.length} awaiting review)</h2><button type="button" onClick={()=>void load()} className="supervisorRefresh"><RefreshCw size={14}/> Refresh</button></div>
          {data.entries.length ? <div className="supervisorEntryPicker">{data.entries.map(entry=><button type="button" key={entry.id} onClick={()=>{setSelectedId(entry.id);setError("");}} className={selectedId===entry.id?"supervisorEntryChoice active":"supervisorEntryChoice"}><b>{new Date(entry.entry_date+"T12:00:00").toLocaleDateString("en-KE",{day:"numeric",month:"short",year:"numeric"})}</b><span>{entry.tasks.slice(0,95)}{entry.tasks.length>95?"…":""}</span></button>)}</div> : <div className="supervisorReviewComplete"><CheckCircle2 size={34}/><b>No pending logbooks</b><span>The student has no submitted entries awaiting your approval. Keep this same QR code and scan it again when new logbooks are submitted.</span></div>}
        </div>
        {selected && <>
          <section className="supervisorReviewSection"><h2>Work performed · {selected.entry_date}</h2><p>{selected.tasks}</p><div className="supervisorReviewTags">{(selected.skills||[]).map(skill=><span key={skill}>{skill}</span>)}</div><p><b>Learning reflection:</b> {selected.learning_reflection || "No reflection provided."}</p>{selected.tools_used&&<p><b>Tools used:</b> {selected.tools_used}</p>}{selected.challenges&&<p><b>Challenges:</b> {selected.challenges}</p>}{selected.hours_worked!=null&&<p><b>Hours recorded:</b> {selected.hours_worked}</p>}</section>
          <section className="supervisorReviewSection"><h2>Work evidence photos</h2>{selected.evidence.length ? <div className="supervisorEvidenceGrid">{selected.evidence.map((photo,i)=><a key={i} href={photo.url} target="_blank" rel="noreferrer"><img src={photo.url} alt={photo.name}/><small>{photo.name}</small></a>)}</div> : <p>No work photo was uploaded for this entry.</p>}</section>
          <section className="supervisorReviewForm">
            <h2><Smartphone size={16}/> Confirm registered workplace supervisor</h2>
            <p className="supervisorReviewWarning">The college verified <b>{data.supervisor.name}</b> as this student's workplace supervisor. Enter the mobile number registered with the college ({data.supervisor.phoneMasked}). No SMS service is used.</p>
            <label>Registered supervisor mobile number<input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="07… or +254…" inputMode="tel" maxLength={20} autoComplete="tel"/></label>
            <label>Supervisor feedback / comment (optional)<textarea value={comment} onChange={e=>setComment(e.target.value)} rows={3} maxLength={1000} placeholder="Add feedback or explain why the entry is rejected…"/></label>
            {error&&<div className="supervisorReviewInlineError">{error}</div>}
            <div className="supervisorReviewActions"><button disabled={busy||phone.trim().length<9} onClick={()=>void decide("rejected")} className="supervisorReject"><XCircle size={16}/> Reject entry</button><button disabled={busy||phone.trim().length<9} onClick={()=>void decide("approved")} className="supervisorApprove"><CheckCircle2 size={16}/> Approve entry</button></div>
          </section>
        </>}
        <p className="supervisorReviewWarning">This QR is valid from {data.placement.startDate} through {data.placement.endDate}. Each submitted logbook can be reviewed once. The same QR remains valid for all logbooks during this attachment.</p>
      </>}
      {error && data && <div className="supervisorReviewInlineError">{error}</div>}
    </section>
    <footer className="supervisorReviewFooter">Skills to Transform Livelihoods · Sigalagala National Polytechnic</footer>
  </main>;
}
