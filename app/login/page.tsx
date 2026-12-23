"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { errorMessage } from "@/lib/workspace";

function LoginForm({ initialSignUp }: { initialSignUp: boolean }) {
  const [isSignUp, setIsSignUp] = useState(initialSignUp);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const router = useRouter();

  const switchMode = (signUp: boolean) => {
    setIsSignUp(signUp);
    setError("");
    setMessage("");
  };

  const handleAuth = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    try {
      if (isSignUp) {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setMessage("Check your email for a link to confirm your account.");
        setEmail("");
        setPassword("");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.push("/dashboard");
      }
    } catch (failure) {
      setError(errorMessage(failure, "Sign in failed. Try again."));
    } finally {
      setLoading(false);
    }
  };

  const action = isSignUp ? "Create account" : "Sign in";

  return (
    <form onSubmit={handleAuth} data-ui="G1">
      <h1>{action}</h1>
      <div className="segmented" role="group" aria-label="Sign in or create an account">
        <button type="button" aria-pressed={!isSignUp} onClick={() => switchMode(false)}>Sign in</button>
        <button type="button" aria-pressed={isSignUp} onClick={() => switchMode(true)}>Create account</button>
      </div>
      <label className="field">
        <span>Email</span>
        <input type="email" required autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} />
      </label>
      <label className="field">
        <span>Password</span>
        <input type="password" required minLength={6} autoComplete={isSignUp ? "new-password" : "current-password"} value={password} onChange={event => setPassword(event.target.value)} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <button type="submit" className="button primary" disabled={loading}>{loading ? "One moment" : action}</button>
    </form>
  );
}

function LoginFromUrl() {
  return <LoginForm initialSignUp={useSearchParams().get("mode") === "signup"} />;
}

export default function LoginPage() {
  return (
    <main className="login">
      <Link href="/" className="brand">LeadTrack</Link>
      <Suspense fallback={<LoginForm initialSignUp={false} />}>
        <LoginFromUrl />
      </Suspense>
    </main>
  );
}
