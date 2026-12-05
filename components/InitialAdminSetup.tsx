"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function InitialAdminSetup() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/admin/bootstrap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, username, email, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Registration failed.");

      // Sign in immediately so the new administrator lands in the dashboard.
      const { error: signInError } = await createClient().auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        router.replace("/login?adminCreated=1");
        router.refresh();
        return;
      }

      router.replace("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed. Please try again.");
      setBusy(false);
    }
  }

  return (
    <main className="userAdminPage">
      <header className="userAdminHeader">
        <a href="/login">Back to sign in</a>
        <span>SIGALAGALA NATIONAL POLYTECHNIC</span>
      </header>
      <section className="bootstrapCard">
        <h1>Create System Admin Account</h1>
        <p>Register the institution's first System Administrator.</p>

        {error && <div className="userAlert error" role="alert">{error}</div>}

        <form onSubmit={submit} className="userAdminForm bootstrapForm">
          <label>
            Full name
            <input required maxLength={120} value={fullName} onChange={e => setFullName(e.target.value)} autoComplete="name" />
          </label>
          <label>
            Username
            <input required minLength={3} maxLength={80} value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" />
          </label>
          <label>
            Email address
            <input required type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />
          </label>
          <label>
            Password (minimum 6 characters)
            <input required type="password" minLength={6} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" />
          </label>
          <button className="userSubmit" type="submit" disabled={busy}>
            {busy ? "Creating account…" : "Create Admin Account"}
          </button>
        </form>

        <small className="userHelp">Only the first administrator can register. Registration closes automatically after the first account is created.</small>
      </section>
      <footer className="userAdminFoot bootstrapFoot">© 2026 Obanda Global Tech Solutions. All rights reserved.</footer>
    </main>
  );
}
