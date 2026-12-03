"use client";
import { useEffect, useState, type FormEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Eye, EyeOff, AlertCircle, CheckCircle2 } from "lucide-react";

type Account = { username: string; password: string; role: string; name: string; accountType?: string; company?: string; department?: string };
const KEY = "snp-attachment-system-v2";
const DEMO: Account[] = [
  { username: "DIT/1234/24", password: "123456", role: "Student", name: "Mabinda Obanda", accountType: "Student", company: "Obanda Tech" },
  { username: "EMP/HOD/001", password: "123456", role: "Lecturer / HOD", name: "Dr. O. Wekesa", accountType: "Employee", department: "Computing & Informatics" },
  { username: "SUP/OBANDA/01", password: "123456", role: "Supervisor", name: "Mr. J. Obanda", accountType: "Employee", company: "Obanda Tech" }
];
function readStore() {
  try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; }
}
function EyeField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const [visible, setVisible] = useState(false);
  return <div className="auth-password-wrap"><input type={visible ? "text" : "password"} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} required /><button type="button" className="auth-eye" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18}/> : <Eye size={18}/>}</button></div>;
}
export function AuthPages() {
  const pathname = usePathname();
  const router = useRouter();
  const signup = pathname === "/signup";
  const forgot = pathname === "/forgot-password";
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [role, setRole] = useState<"Student" | "Employee">("Student");
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
    if (pathname === "/login" && new URLSearchParams(window.location.search).get("created") === "1") {
      setSuccess("Account created successfully, please login");
    }
    const existing = readStore();
    if (existing.user && pathname !== "/") router.replace(existing.user.role === "Student" ? "/student" : existing.user.role === "Supervisor" ? "/supervisor" : "/dashboard");
  }, [pathname, router]);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(""); setSuccess("");
    const store = readStore();
    const accounts: Account[] = store.accounts?.length ? store.accounts : DEMO;
    if (signup) {
      if (!username.trim() || !password || !confirm) { setError("Please complete all fields."); return; }
      if (password !== confirm) { setError("Password and Confirm Password do not match."); return; }
      if (accounts.some(a => a.username.toLowerCase() === username.trim().toLowerCase())) { setError("An account with this username already exists."); return; }
      const account: Account = { username: username.trim(), password, role, accountType: role, name: username.trim() };
      localStorage.setItem(KEY, JSON.stringify({ ...store, accounts: [...accounts, account], user: null }));
      router.push("/login?created=1");
      return;
    }
    if (forgot) {
      if (!username.trim()) { setError("Enter your username."); return; }
      setSuccess("Reset link sent");
      return;
    }
    const found = accounts.find(a => a.username.toLowerCase() === username.trim().toLowerCase() && a.password === password);
    if (!found) { setError("Invalid Student No or Password"); return; }
    localStorage.setItem(KEY, JSON.stringify({ ...store, accounts, user: found }));
    router.push(found.role === "Student" ? "/student" : found.role === "Supervisor" ? "/supervisor" : "/dashboard");
  }

  if (!ready) return <div className="loading">Loading portal…</div>;
  const heading = signup ? "Account Registration" : forgot ? "Forgot Password" : "Hi, welcome";
  const subtext = signup ? "To sign up, kindly fill the form below" : forgot ? "Enter your username to reset your password" : "Please fill in your details to login";
  return <main className="auth-shell">
    <section className="auth-hero" aria-label="Sigalagala National Polytechnic campus entrance">
      <div className="auth-hero-shade"/>
      <h1>Skills to Transform<br/>Livelihoods</h1>
    </section>
    <section className="auth-side">
      <div className="auth-content">
        <img className="auth-crest" src="/sigalagala-crest.jpg" alt="Sigalagala National Polytechnic crest"/>
        <h2>{heading}</h2>
        <p className="auth-subtitle">{subtext}</p>
        <div className="auth-card">
          {success && <div className="auth-success"><CheckCircle2 size={16}/>{success}</div>}
          {error && <div className="auth-error"><AlertCircle size={16}/>{error}</div>}
          <form onSubmit={submit}>
            <label className="auth-field"><span>Username</span><input value={username} onChange={e => setUsername(e.target.value)} placeholder="Student No/ Employee No" autoComplete="username" required/></label>
            {!forgot && <label className="auth-field"><span>Password</span><EyeField value={password} onChange={setPassword} placeholder="Enter your Password"/></label>}
            {signup && <label className="auth-field"><span>Confirm Password</span><EyeField value={confirm} onChange={setConfirm} placeholder="Confirm your Password"/></label>}
            {signup && <div className="auth-role"><label><input type="radio" name="account-role" checked={role === "Student"} onChange={() => setRole("Student")}/> Student</label><label><input type="radio" name="account-role" checked={role === "Employee"} onChange={() => setRole("Employee")}/> Employee</label></div>}
            {!signup && !forgot && <div className="auth-options"><label><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)}/> Remember me</label><a href="/forgot-password">Forgot Password?</a></div>}
            <button className="auth-submit" type="submit">{signup ? "Submit" : forgot ? "Reset Password" : "Sign In"}</button>
          </form>
        </div>
        {!forgot ? <p className="auth-switch">{signup ? "Already have an account ?" : "Don't have an account ?"} <a href={signup ? "/login" : "/signup"}>{signup ? "Log In" : "Sign Up"}</a></p> : <p className="auth-switch"><a href="/login">Back to Log In</a></p>}
      </div>
      <footer className="auth-footer">Copyright © 2026 - ABNO Softwares International</footer>
    </section>
  </main>;
}
