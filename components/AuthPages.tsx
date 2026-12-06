"use client";
import { useState, type FormEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Eye, EyeOff, AlertCircle, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

function PasswordField({ value, onChange, placeholder }: { value:string; onChange:(v:string)=>void; placeholder:string }) {
  const [visible,setVisible]=useState(false);
  return <div className="auth-password-wrap"><input type={visible?"text":"password"} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} required minLength={8} autoComplete="current-password"/><button type="button" className="auth-eye" aria-label={visible?"Hide password":"Show password"} onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>;
}

export function AuthPages() {
  const pathname=usePathname();
  const router=useRouter();
  const signup=pathname==="/signup";
  const forgot=pathname==="/forgot-password";
  const updatePassword=pathname==="/update-password";
  const [username,setUsername]=useState("");
  const [email,setEmail]=useState("");
  const [fullName,setFullName]=useState("");
  const [password,setPassword]=useState("");
  const [confirm,setConfirm]=useState("");
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");
  const [loading,setLoading]=useState(false);
  const [visible,setVisible]=useState(false);

  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(""); setSuccess(""); setLoading(true);
    try {
      if(updatePassword) {
        if(password.length<8) throw new Error("Use at least 8 characters for your new password.");
        if(password!==confirm) throw new Error("The passwords do not match.");
        const {error}=await createClient().auth.updateUser({password});
        if(error) throw error;
        setSuccess("Password updated. You can now sign in.");
        setPassword(""); setConfirm("");
        return;
      }
      if(forgot) {
        const response=await fetch("/api/auth/reset",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username})});
        const result=await response.json();
        if(!response.ok) throw new Error(result.error||"Unable to send reset email.");
        setSuccess("If the account exists and has a registered email, password reset instructions have been sent.");
        return;
      }
      if(signup) {
        if(!username.trim()||!email.trim()||!fullName.trim()) throw new Error("Complete all required fields.");
        if(password.length<8) throw new Error("Use a password with at least 8 characters.");
        if(password!==confirm) throw new Error("Password and Confirm Password do not match.");
        const supabase=createClient();
        const {data,error}=await supabase.auth.signUp({
          email:email.trim(),
          password,
          options:{data:{username:username.trim(),full_name:fullName.trim()},emailRedirectTo:window.location.origin+"/auth/callback"}
        });
        if(error) throw error;
        if(data.session) {
          const response=await fetch("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username,password})});
          const result=await response.json();
          if(!response.ok) throw new Error(result.error||"Account created, but automatic sign-in failed. Please sign in.");
          setSuccess("Student account activated successfully. Opening your dashboard…");
          router.replace(result.role==="student"?"/student":"/dashboard");
          router.refresh();
          return;
        }
        setSuccess("Registration was received, but email confirmation is still enabled. Ask the administrator to disable email confirmation for this testing environment, or use a real email address.");
        return;
      }
      const response=await fetch("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username,password})});
      const result=await response.json();
      if(!response.ok) throw new Error(result.error||"Invalid username or password.");
      router.replace(result.role==="student"?"/student":result.role==="supervisor"||result.role==="industrial_supervisor"?"/supervisor":"/dashboard");
      router.refresh();
    } catch(err) {
      setError(err instanceof Error?err.message:"Something went wrong. Please try again.");
    } finally { setLoading(false); }
  }

  const heading=signup?"Account Registration":forgot?"Forgot Password":updatePassword?"Set New Password":"Habari, welcome";
  const subtitle=signup?"Create your student portal account":forgot?"Enter your admission or staff number":updatePassword?"Choose a new secure password":"Please fill in your details to login";
  return <main className="auth-shell">
    <section className="auth-hero" aria-label="Sigalagala National Polytechnic campus entrance"><div className="auth-hero-shade"/><h1>Skills to Transform<br/>Livelihoods</h1></section>
    <section className="auth-side"><div className="auth-content">
      <img className="auth-crest" src="/sigalagala-crest.jpg" alt="Sigalagala National Polytechnic crest"/>
      <h2>{heading}</h2><p className="auth-subtitle">{subtitle}</p>
      <div className="auth-card">
        {success&&<div className="auth-success"><CheckCircle2 size={16}/>{success}</div>}
        {error&&<div className="auth-error"><AlertCircle size={16}/>{error}</div>}
        <form onSubmit={submit}>
          {signup&&<label className="auth-field"><span>Full Name</span><input value={fullName} onChange={e=>setFullName(e.target.value)} placeholder="Enter your full name" autoComplete="name" required/></label>}
          {!updatePassword&&<label className="auth-field"><span>{signup?"Admission / Staff Number":"Username (Admission No / Staff No)"}</span><input value={username} onChange={e=>setUsername(e.target.value)} placeholder="e.g. DIT/1234/24" autoComplete="username" required/></label>}
          {signup&&<label className="auth-field"><span>Email Address</span><input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Enter an active email address" autoComplete="email" required/></label>}
          {!forgot&&<label className="auth-field"><span>{updatePassword?"New Password":"Password"}</span><PasswordField value={password} onChange={setPassword} placeholder={updatePassword?"Enter your new password":"Enter your password"}/></label>}
          {(signup||updatePassword)&&<label className="auth-field"><span>Confirm Password</span><PasswordField value={confirm} onChange={setConfirm} placeholder="Confirm your password"/></label>}
          {!signup&&!forgot&&!updatePassword&&<div className="auth-options"><span>Secure student and staff access</span><a href="/forgot-password">Forgot Password?</a></div>}
          <button className="auth-submit" type="submit" disabled={loading}>{loading?"Please wait…":signup?"Create Account":forgot?"Send Reset Link":updatePassword?"Update Password":"Sign In"}</button>
        </form>
      </div>
      {!forgot&&!updatePassword&&<p className="auth-switch">{signup?"Already have an account?":"Don't have an account?"} <a href={signup?"/login":"/signup"}>{signup?"Log In":"Sign Up"}</a></p>}
      {(forgot||updatePassword)&&<p className="auth-switch"><a href="/login">Back to Log In</a></p>}
    </div><footer className="auth-footer">© 2026 Obanda Global Tech Solutions. All rights reserved.</footer></section>
  </main>;
}
