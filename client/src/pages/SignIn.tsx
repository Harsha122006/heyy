import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
export default function SignIn() {
  const [mode, setMode] = useState<"signin"|"signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [ready, setReady] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    fetch("/api/auth/status").then(r => r.json()).then(d => setReady(Boolean(d.ready))).catch(() => setReady(false));
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/auth/password", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, mode }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not sign in.");
      if (data.confirmationRequired) { setMessage("Check your email for a confirmation link, then come back to sign in."); setMode("signin"); setPassword(""); }
      else window.location.assign("/");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Please try again."); }
    finally { setBusy(false); }
  }
  return <div className="fitcheck-shell">
    <header className="topbar"><a className="brand-button" href="/"><span className="fit-mark"><img src="/fitcheck/mark.svg" alt=""/><span className="fit-wordmark">FitCheck</span></span></a><a href="/" className="topbar-new-fit"><ArrowLeft size={16}/> Back</a></header>
    <main style={{maxWidth:440,margin:"64px auto",padding:"24px",border:"1px solid var(--line, #d9d0c5)",borderRadius:16}}>
      <h1 style={{fontSize:"2.4rem",lineHeight:1.1,marginBottom:12}}>{mode === "signin" ? "Your fit archive." : "Create your account."}</h1>
      <p style={{marginBottom:24}}>Sign in to keep outfit reads private and revisit your style progress.</p>
      {ready === false && <p role="status" style={{marginBottom:16}}>Account sign-in is not configured yet. You can still analyze outfits without signing in.</p>}
      <form onSubmit={submit} style={{display:"grid",gap:12}}>
        <label>Email<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} style={{width:"100%",padding:12,border:"1px solid #aaa",borderRadius:8,marginTop:6}}/></label>
        <label>Password<input required minLength={8} maxLength={128} type="password" autoComplete={mode==="signin"?"current-password":"new-password"} value={password} onChange={e=>setPassword(e.target.value)} style={{width:"100%",padding:12,border:"1px solid #aaa",borderRadius:8,marginTop:6}}/></label>
        <button className="btn btn--red" disabled={busy || ready !== true}>{busy ? "Please wait…" : mode==="signin"?"Sign in":"Create account"} <ArrowUpRight size={16}/></button>
        {message && <p role="status">{message}</p>}
      </form>
      <button className="text-button" style={{marginTop:20}} onClick={()=>{setMode(mode==="signin"?"signup":"signin");setMessage("");}}>{mode==="signin"?"New here? Create an account":"Already have an account? Sign in"}</button>
    </main>
  </div>;
}
