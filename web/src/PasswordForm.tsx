import { useState } from "react";
import { request, useApi, ApiError } from "./api";
import { useText } from "./text";

export function PasswordForm() {
  const { t, error } = useText();
  const allowed = useApi<{ allowed: boolean }>("password").data?.allowed;
  const [result, say] = useState("");
  if (!allowed) return null;
  return (
    <form className="panel form" onChange={() => say("")} onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget, data = new FormData(form);
      if (data.get("password") !== data.get("repeat")) return say("mismatch");
      try {
        await request("POST", "password", {}, { current: data.get("current"), password: data.get("password") });
        form.reset();
        say("saved");
      } catch (x) { say((x as ApiError).code); }
    }}>
      <h2>{t("changePassword")}</h2>
      <label><span>{t("currentPassword")}</span><input name="current" type="password" required dir="ltr" autoComplete="current-password" /></label>
      <label><span>{t("newPassword")}</span><input name="password" type="password" required minLength={10} dir="ltr" autoComplete="new-password" /></label>
      <label><span>{t("repeatPassword")}</span><input name="repeat" type="password" required minLength={10} dir="ltr" autoComplete="new-password" /></label>
      <button className="primary">{t("changePassword")}</button>
      {result && <p role="status" className={result === "saved" ? "" : "problem"}>{result === "saved" ? t("passwordChanged") : error(result)}</p>}
    </form>
  );
}
