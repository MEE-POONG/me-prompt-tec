"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CircleCheck } from "lucide-react";
import { labels, localePath } from "../lib/i18n.mjs";

export function ApplicationForm({ enabled, locale = "th", closedMessage = labels[locale].applyClosed }) {
  const t = labels[locale];
  const [state, setState] = useState("ready");
  const [error, setError] = useState("");
  async function send(event) {
    event.preventDefault();
    if (state === "sending") return;
    setState("sending");
    setError("");
    const fields = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/public/internship-applications", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicant_name: fields.get("applicant_name"), email: fields.get("email"),
          school: fields.get("school"), interest_area: fields.get("interest_area"),
          portfolio_url: fields.get("portfolio_url")?.trim() || null,
          notice_acknowledged: fields.has("notice_acknowledged"),
        }),
      });
      if (!response.ok) {
        setError(response.status === 400 ? t.formBad : response.status === 429 ? t.formBusy : t.formFailed);
        setState("ready");
        return;
      }
      setState("sent");
    } catch {
      setError(t.formConnection);
      setState("ready");
    }
  }

  if (!enabled) return <p className="empty">{closedMessage}</p>;
  if (state === "sent") return <div className="success-panel" role="status">
    <CircleCheck size={29} aria-hidden /><div><h2>{t.applySent}</h2><p>{t.applyReply}</p></div>
  </div>;
  return <form className="apply-form" onSubmit={send}>
    <label>{t.formName}<input name="applicant_name" autoComplete="name" required maxLength="160" /></label>
    <label>{t.email}<input name="email" type="email" autoComplete="email" required maxLength="254" /></label>
    <label>{t.formSchool}<input name="school" autoComplete="organization" required maxLength="200" /></label>
    <label>{t.formInterest}<input name="interest_area" required maxLength="160" /></label>
    <label className="field-wide">{t.formPortfolio}<input name="portfolio_url" type="url" placeholder="https://" maxLength="2000" /></label>
    <label className="check-row field-wide"><input name="notice_acknowledged" type="checkbox" required />
      <span>{t.formRead}<Link href={localePath(locale, "/privacy")} target="_blank">{t.formNotice}</Link>{t.formReadEnd}</span>
    </label>
    {error && <p className="form-error field-wide" role="alert">{error}</p>}
    <button className="primary field-wide" disabled={state === "sending"}>{state === "sending" ? t.formSending : t.formSend}<ArrowRight size={20} aria-hidden /></button>
  </form>;
}
