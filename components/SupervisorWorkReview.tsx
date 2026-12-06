"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, XCircle, ShieldCheck, Clock3, Building2, Smartphone, KeyRound } from "lucide-react";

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
  const [code, setCode] = useState("");
  const [comment, setComment] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);

  useEffect(() => {
    fetch("/api/supervisor-qr/" + encodeURIComponent(token), { cache: "no-store" })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "This verification link is unavailable.");
        setData(result);
      })
      .catch(e => setError(e.message || "Unable to load work details."));
  }, [token]);

  async function requestCode() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/supervisor-qr/" + encodeURIComponent(token) + "/send-otp", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not send the SMS code.");
      setOtpSent(true); setOtpVerified(false);
      setError("A verification code has been sent to " + result.phone + ".");
    } catch (e: any) { setError(e.message || "Could not send the SMS code."); }
    finally { setBusy(false); }
  }

  async function verifyCode() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/supervisor-qr/" + encodeURIComponent(token) + "/verify-otp", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone, code }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The code could not be verified.");
      setOtpVerified(true); setError("Phone number verified. You may now review this work entry.");
    } catch (e: any) { setError(e.message || "The code could not be verified."); }
    finally { setBusy(false); }
  }

  async function decide(decision: "approved" | "rejected") {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/supervisor-qr/" + encodeURIComponent(token), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comment, decision }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The review could not be submitted.");
      setComplete(decision);
    } catch (e: any) { setError(e.message || "The review could not be submitted."); }
    finally { setBusy(false); }
  }

  return <main className="supervisorReviewShell">
    <header className="supervisorReviewHeader"><div className="supervisorReviewBrand"><ShieldCheck size={25}/><div><b>SIGALAGALA NATIONAL POLYTECHNIC</b><small>ATTACHMENT WORK VERIFICATION</small></div></div></header>
    <section className="supervisorReviewCard">
      {complete ? <div className="supervisorReviewComplete"><CheckCircle2 size={48}/><h1>Review submitted</h1><p>You have {complete === "approved" ? "approved" : "rejected"} this student's daily work entry. The result is now recorded in the student's attachment logbook.</p><b>Thank you for supporting workplace training.</b></div>
      : error && !data ? <div className="supervisorReviewError"><XCircle size={35}/><h1>Verification unavailable</h1><p>{error}</p></div>
      : !data ? <div className="supervisorReviewLoading"><Clock3 size={24}/> Loading submitted work…</div>
      : <>
        <div className="supervisorReviewIntro"><span>SUPERVISOR REVIEW</span><h1>Review student's daily work</h1><p>Please check the submitted details and evidence before approving or rejecting this entry.</p></div>
        <div className="supervisorReviewStudent"><div><small>STUDENT</small><b>{data.student?.name || "Student"}</b><span>Admission: {data.student?.admissionNumber || "—"}</span></div><div><small>COURSE / PROGRAMME</small><b>{data.student?.course || "—"}</b></div></div>
        <div className="supervisorReviewMeta"><div><Building2 size={16}/><span><b>{data.workplace}</b><small>{data.workplaceAddress}</small></span></div><div><Clock3 size={16}/><span><b>{data.entry.date}</b><small>{data.entry.hours ?? "—"} hours recorded</small></span></div></div>
        <section className="supervisorReviewSection"><h2>Work performed</h2><p>{data.entry.tasks}</p><div className="supervisorReviewTags">{data.entry.skills.map(skill => <span key={skill}>{skill}</span>)}</div></section>
        <section className="supervisorReviewSection"><h2>Learning reflection</h2><p>{data.entry.reflection || "No reflection provided."}</p>{data.entry.tools && <p><b>Tools used:</b> {data.entry.tools}</p>}{data.entry.challenges && <p><b>Challenges:</b> {data.entry.challenges}</p>}</section>
        <section className="supervisorReviewSection"><h2>Work evidence photos</h2>{data.evidence.length ? <div className="supervisorEvidenceGrid">{data.evidence.map((photo,i) => <a key={i} href={photo.url} target="_blank" rel="noreferrer"><img src={photo.url} alt={photo.name}/><small>{photo.name}</small></a>)}</div> : <p>No work photo was uploaded for this entry.</p>}</section>
        <section className="supervisorReviewForm">
          <h2><Smartphone size={16}/> Verify registered workplace supervisor</h2>
          <p className="supervisorReviewWarning">The college-verified contact is <b>{data.supervisor.name}</b>. A one-time code will be sent only to the phone number held on the student's placement record ({data.supervisor.phoneMasked}). The student cannot substitute another number.</p>
          <label>Enter the registered supervisor mobile number<input value={phone} onChange={e => {setPhone(e.target.value);setOtpSent(false);setOtpVerified(false);}} placeholder="07… or +254…" inputMode="tel" maxLength={20}/></label>
          {!otpSent && <button className="supervisorApprove" disabled={busy || phone.trim().length < 9} onClick={() => void requestCode()}>{busy ? "Sending…" : "Send SMS verification code"}</button>}
          {otpSent && !otpVerified && <><label><KeyRound size={14}/> Six-digit SMS code<input value={code} onChange={e => setCode(e.target.value.replace(/\D/g,"").slice(0,6))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="Enter 6-digit code"/></label><button className="supervisorApprove" disabled={busy || code.length !== 6} onClick={() => void verifyCode()}>{busy ? "Verifying…" : "Verify code"}</button></>}
          {otpVerified && <p className="supervisorOtpSuccess"><CheckCircle2 size={15}/> Supervisor phone verified.</p>}
          <label>Supervisor feedback / comment (optional)<textarea value={comment} onChange={e => setComment(e.target.value)} rows={3} maxLength={1000} placeholder="Add feedback or explain why the entry is rejected…"/></label>
          <p className="supervisorReviewWarning">The QR code expires after 72 hours and can record only one decision. The institution will see the college-verified supervisor identity, decision and timestamp.</p>
          {error && <div className="supervisorReviewInlineError">{error}</div>}
          <div className="supervisorReviewActions"><button disabled={busy || !otpVerified} onClick={() => void decide("rejected")} className="supervisorReject"><XCircle size={16}/> Reject work</button><button disabled={busy || !otpVerified} onClick={() => void decide("approved")} className="supervisorApprove"><CheckCircle2 size={16}/> Approve work</button></div>
        </section>
      </>}
    </section>
    <footer className="supervisorReviewFooter">Skills to Transform Livelihoods · Sigalagala National Polytechnic</footer>
  </main>;
}
