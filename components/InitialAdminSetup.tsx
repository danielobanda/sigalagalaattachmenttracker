"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";

export default function InitialAdminSetup() {
  const [token,setToken]=useState("");
  const [fullName,setFullName]=useState("");
  const [username,setUsername]=useState("");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");
  const [busy,setBusy]=useState(false);

  useEffect(() => {
    const linkToken = window.location.hash.slice(1);
    if (linkToken) {
      setToken(linkToken);
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }, []);

  async function submit(e:FormEvent) {
    e.preventDefault();
    if (!token) {
      setError("This setup link is missing its ICT authorization. Request a fresh secure setup link from the Sigalagala ICT office.");
      return;
    }
    setBusy(true); setError(""); setSuccess("");
    try {
      const r=await fetch("/api/admin/bootstrap",{
        method:"POST",
        headers:{"Content-Type":"application/json","x-bootstrap-token":token},
        body:JSON.stringify({fullName,username,email,password})
      });
      const d=await r.json();
      if(!r.ok) throw new Error(d.error||"Setup failed.");
      setSuccess(d.message); setToken(""); setPassword("");
    } catch(e) {
      setError(e instanceof Error?e.message:"Setup failed.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="userAdminPage">
    <header className="userAdminHeader"><Link href="/login">Back to sign in</Link><span>INSTITUTIONAL ACCOUNT SETUP</span></header>
    <section className="bootstrapCard">
      <h1>First System Administrator</h1>
      <p><strong>Authorized authority: Sigalagala ICT Manager / ICT office.</strong> Only the ICT Manager or an ICT officer acting under the ICT office's authorization may initiate this one-time setup. The ICT office controls and issues the secure setup link to the designated person.</p>
      <div className="userHelp"><strong>Controlled onboarding process</strong><ol>
        <li>The Sigalagala ICT Manager authorizes the initial setup and identifies the designated first System Admin.</li>
        <li>The ICT office creates and securely provides a private, one-time setup link to the authorized person.</li>
        <li>The designated administrator completes the account details using their official institutional information.</li>
        <li>The ICT office verifies sign-in and securely hands over account control. The new System Admin then creates HOD and supervisor accounts.</li>
        <li>Students are pre-registered with their official admission number and email, then complete their own signup.</li>
      </ol></div>
      <div className="userAlert">This is not public Admin registration. An ICT-authorized setup link is required, and the database permits first-Admin setup only once.</div>
      {!token && !success && <div className="userAlert">Open the private setup link issued by the Sigalagala ICT office. If you reached this page without that link, contact the ICT office.</div>}
      {error&&<div className="userAlert error">{error}</div>}
      {success&&<div className="userAlert success">{success} <Link href="/login">Sign in</Link></div>}
      <form onSubmit={submit} className="userAdminForm bootstrapForm">
        <label>Full name of designated first administrator<input required value={fullName} onChange={e=>setFullName(e.target.value)}/></label>
        <label>Administrator username<input required minLength={3} maxLength={80} value={username} onChange={e=>setUsername(e.target.value)}/></label>
        <label>Official institutional email<input required type="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
        <label>Strong password (minimum 6 characters)<input required type="password" minLength={6} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} autoComplete="new-password"/></label>
        <button className="userSubmit" disabled={busy||!token}>{busy?"Creating…":"Create first System Admin"}</button>
      </form>
      <small className="userHelp">The ICT office must remove INITIAL_ADMIN_SETUP_TOKEN from Vercel after successful setup and handover. Never share the private setup link or administrator password publicly.</small>
    </section>
    <footer className="userAdminFoot bootstrapFoot">© 2026 Obanda Global Tech Solutions. All rights reserved.</footer>
  </main>;
}
