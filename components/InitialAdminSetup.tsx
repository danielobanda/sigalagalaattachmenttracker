"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";

export default function InitialAdminSetup() {
  const [fullName,setFullName]=useState("");
  const [username,setUsername]=useState("");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");
  const [busy,setBusy]=useState(false);

  async function submit(e:FormEvent) {
    e.preventDefault();
    setBusy(true); setError(""); setSuccess("");
    try {
      const r=await fetch("/api/admin/bootstrap",{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({fullName,username,email,password})
      });
      const d=await r.json();
      if(!r.ok) throw new Error(d.error||"Registration failed.");
      setSuccess(d.message); setPassword("");
    } catch(e) {
      setError(e instanceof Error?e.message:"Registration failed.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="userAdminPage">
    <header className="userAdminHeader"><Link href="/login">Back to sign in</Link><span>INSTITUTIONAL ACCOUNT SETUP</span></header>
    <section className="bootstrapCard">
      <h1>First System Administrator</h1>
      <p>This separate registration page is reserved for the pre-approved first administrator. The server accepts only the email address configured by the institution. It is not an open registration page.</p>
      <div className="userHelp"><strong>One-time onboarding</strong><ol>
        <li>Enter the approved administrator details and create a password of at least 6 characters.</li>
        <li>The server checks the approved email address and confirms that no administrator profile has already been created.</li>
        <li>After successful creation, the database permanently closes first-Admin registration.</li>
        <li>The first System Admin can then create HOD and supervisor accounts through User &amp; Access Management.</li>
      </ol></div>
      <div className="userAlert">Registration is restricted to the email configured in Vercel as INITIAL_ADMIN_ALLOWED_EMAIL. The database also enforces one-time setup.</div>
      {error&&<div className="userAlert error">{error}</div>}
      {success&&<div className="userAlert success">{success} <Link href="/login">Sign in</Link></div>}
      <form onSubmit={submit} className="userAdminForm bootstrapForm">
        <label>Full name<input required value={fullName} onChange={e=>setFullName(e.target.value)} autoComplete="name"/></label>
        <label>Administrator username<input required minLength={3} maxLength={80} value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username"/></label>
        <label>Approved email address<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email"/></label>
        <label>Password (minimum 6 characters)<input required type="password" minLength={6} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} autoComplete="new-password"/></label>
        <button className="userSubmit" disabled={busy}>{busy?"Creating…":"Create first System Admin"}</button>
      </form>
      <small className="userHelp">After the first Admin is created, this registration route will remain visible but the server will reject further attempts. Never share the administrator password.</small>
    </section>
    <footer className="userAdminFoot bootstrapFoot">© 2026 Obanda Global Tech Solutions. All rights reserved.</footer>
  </main>;
}
