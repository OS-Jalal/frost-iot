import { useState } from "react";
import { request, ApiError, type User } from "../api";
import { useText } from "../text";

export default function Login({ done, tools }: { done: (u: User) => void; tools: React.ReactNode }) {
  const { t, error } = useText();
  const [setup, mode] = useState(false), [problem, warn] = useState(""), [busy, spin] = useState(false);
  return (
    <main className="login">
      <form className="panel form" onSubmit={async (e) => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(e.currentTarget));
        spin(true); warn("");
        try {
          if (setup) await request("POST", "setup", {}, body);
          done((await request<{ user: User }>("POST", "login", {}, body)).user);
        } catch (x) { warn((x as ApiError).code); spin(false); }
      }}>
        <img src="favicon.svg" alt="" width="56" height="56" />
        <h1>{t(setup ? "firstRun" : "signIn")}</h1>
        {setup && <label><span>{t("setupKey")}</span><input name="key" type="password" required dir="ltr" /></label>}
        <label><span>{t("username")}</span><input name="username" required dir="ltr" autoComplete="username" autoCapitalize="none" /></label>
        <label><span>{t("password")}</span><input name="password" type="password" required dir="ltr" autoComplete={setup ? "new-password" : "current-password"} /></label>
        <button className="primary" disabled={busy}>{t(setup ? "create" : "signIn")}</button>
        {problem && <p role="alert" className="problem">{error(problem)}</p>}
        <button type="button" className="link" onClick={() => { mode(!setup); warn(""); }}>{t(setup ? "signIn" : "firstRun")}</button>
      </form>
      <div className="loginTools">{tools}</div>
    </main>
  );
}
