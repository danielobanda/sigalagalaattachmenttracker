"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, XCircle, ShieldCheck, Clock3, Building2, Smartphone } from "lucide-react";

type ReviewData = {
  entry: { date: string; tasks: string; skills: string[]; reflection: string; tools?: string | null; challenges?: string | null; hours?: number | null; status: string };
  student: { name: string; admissionNumber: string; course?: string | null } | null;
  workplace: string;
  workplaceAddress: string;
  evidence: { name: string; url: string }[];
  expiresAt: string;
  supervisor: { name: string; phoneMasked: string };
};

export function SupervisorWorkReview({ token }: { token: string }) {
  const [data, setData] = useState<ReviewData | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState("");
  const [phone, setPhone] = useState("");
  const [comment, setComment] = useState("");

  useEffect(() => {
    fetch("/api/supervisor-qr/" + encodeURIComponent(token), { cache: "no-store" })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "This verification link is unavailable.");
        setData(result);
      })
      .catch(e => setError(e.message || "Unable to load work details."));
  }, [token]);

  async function decide(decision: "approved" | "rejected") {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/supervisor-qr/" + encodeURIComponent(token), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comment, decision, phone }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The review could not be submitted.");
      setComplete(decision);
    } catch (e: any) { setError(e.message || "The review could not be submitted."); }
    finally { setBusy(false); }
  }

  return <main className="supervisorReviewShell">
    <header className="supervisorReviewHeader"><div className="supervisorReviewBrand"><ShieldCheck size={25}/><div><b>SIGALAGALA NATIONAL POLYTECHNIC</b><small>INDUSTRIAL SUPERVISOR WORK VERIFICATION</small></div></div></header>
    <section className="supervisorReviewCard">
      {complete ? <div className="supervisorReviewComplete"><CheckCircle2 size={48}/><h1>Review submitted</h1><p>You have {complete === "approved" ? "approved" : "rejected"} this student's daily work entry. The result is now recorded in the student's attachment logbook.</p><b>Thank you for supporting workplace training.</b></div>
      : error && !data ? <div className="supervisorReviewError"><XCircle size={35}/><h1>Verification unavailable</h1><p>{error}</p></div>
      : !data ? <div className="supervisorReviewLoading"><Clock3 size={24}/> Loading submitted work…</div>
      : <>
        <div className="supervisorReviewIntro"><span>INDUSTRIAL SUPERVISOR REVIEW</span><h1>Verify student's daily work</h1><p>This review is for the student's designated industrial supervisor at the attachment workplace. Check the work performed and evidence before approving or rejecting this daily entry.</p></div>
        <div className="supervisorReviewStudent"><div><small>STUDENT</small><b>{data.student?.name || "Student"}</b><span>Admission: {data.student?.admissionNumber || "—"}</span></div><div><small>COURSE / PROGRAMME</small><b>{data.student?.course || "—"}</b></div></div>
        <div className="supervisorReviewMeta"><div><Building2 size={16}/><span><b>{data.workplace}</b><small>{data.workplaceAddress}</small></span></div><div><Clock3 size={16}/><span><b>{data.entry.date}</b><small>{data.entry.hours ?? "—"} hours recorded</small></span></div></div>
        <section className="supervisorReviewSection"><h2>Work performed</h2><p>{data.entry.tasks}</p><div className="supervisorReviewTags">{data.entry.skills.map(skill => <span key={skill}>{skill}</span>)}</div></section>
        <section className="supervisorReviewSection"><h2>Learning reflection</h2><p>{data.entry.reflection || "No reflection provided."}</p>{data.entry.tools && <p><b>Tools used:</b> {data.entry.tools}</p>}{data.entry.challenges && <p><b>Challenges:</b> {data.entry.challenges}</p>}</section>
        <section className="supervisorReviewSection"><h2>Work evidence photos</h2>{data.evidence.length ? <div className="supervisorEvidenceGrid">{data.evidence.map((photo,i) => <a key={i} href={photo.url} target="_blank" rel="noreferrer"><img src={photo.url} alt={photo.name}/><small>{photo.name}</small></a>)}</div> : <p>No work photo was uploaded for this entry.</p>}</section>
        <section className="supervisorReviewForm">
          <h2><Smartphone size={16}/> Industrial supervisor confirmation</h2>
          <p className="supervisorReviewWarning">The Attachment Office has recorded <b>{data.supervisor.name}</b> as this student's industrial supervisor. The designated industrial supervisor should enter the mobile number registered with the college ({data.supervisor.phoneMasked}). No SMS or paid verification service is required.</p>
          <label>Industrial supervisor's registered mobile number<input value={phone} onChange={e => setPhone(e.target.value)} placeholder="07… or +254…" inputMode="tel" maxLength={20} autoComplete="tel"/></label>
          <label>Industrial supervisor feedback / comment (optional)<textarea value={comment} onChange={e => setComment(e.target.value)} rows={3} maxLength={1000} placeholder="Add feedback or explain why the entry is rejected…"/></label>
          <p className="supervisorReviewWarning">This QR code expires after 72 hours and accepts one decision only. The entered number is matched against the contact recorded by the Attachment Office. This is a contact-detail match, not independent proof of identity; the QR must be used only by the named industrial supervisor.</p>
          {error && <div className="supervisorReviewInlineError">{error}</div>}
          <div className="supervisorReviewActions"><button disabled={busy || phone.trim().length < 9} onClick={() => void decide("rejected")} className="supervisorReject"><XCircle size={16}/> Reject work</button><button disabled={busy || phone.trim().length < 9} onClick={() => void decide("approved")} className="supervisorApprove"><CheckCircle2 size={16}/> Approve work</button></div>
        </section>
      </>}
    </section>
    <footer className="supervisorReviewFooter">Skills to Transform Livelihoods · Sigalagala National Polytechnic</footer>
  </main>;
}
