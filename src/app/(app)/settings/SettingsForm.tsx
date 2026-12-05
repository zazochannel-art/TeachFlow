"use client";

import { useToastOnOk } from "@/components/fx/Toaster";
import { useActionState } from "react";
import { updateSettings } from "@/lib/actions/settings";
import type { FormState } from "@/lib/actions/common";
import { useT } from "@/lib/i18n/client";
import { LANGS, LANG_NAMES } from "@/lib/i18n/core";

interface Values {
  full_name: string; preferred_language: string; timezone: string;
  headline: string; bio: string; hourly_rate: string; currency: string;
  /** undefined until migration 0004 is applied. */
  email_reminders?: boolean;
  /** undefined until migration 0013 is applied. */
  parent_reports?: boolean;
  /** undefined until migration 0015 is applied. */
  gamification?: boolean;
  /** undefined until migration 0043 is applied. */
  weekly_summary?: boolean;
  payment_reminders?: boolean;
}

export function SettingsForm({ values, demo }: { values: Values; demo: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState<FormState, FormData>(updateSettings, {});
  useToastOnOk(state);
  return (
    <form action={action} className="grid gap-5 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label className="tf-label" htmlFor="full_name">{t("Nume complet")}</label>
        <input id="full_name" name="full_name" defaultValue={values.full_name} className="tf-input" />
      </div>
      <div className="sm:col-span-2">
        <label className="tf-label" htmlFor="headline">{t("Titlu profesional")}</label>
        <input id="headline" name="headline" defaultValue={values.headline} className="tf-input" placeholder={t("ex. Profesor de engleză, pregătire IELTS")} />
      </div>
      <div className="sm:col-span-2">
        <label className="tf-label" htmlFor="bio">{t("Despre tine")}</label>
        <textarea id="bio" name="bio" rows={3} defaultValue={values.bio} className="tf-input" />
      </div>
      <div>
        <label className="tf-label" htmlFor="preferred_language">{t("Limba interfeței")}</label>
        <select id="preferred_language" name="preferred_language" defaultValue={values.preferred_language} className="tf-input">
          {LANGS.map(l => <option key={l} value={l}>{LANG_NAMES[l]}</option>)}
        </select>
      </div>
      <div>
        <label className="tf-label" htmlFor="timezone">{t("Fus orar")}</label>
        <input id="timezone" name="timezone" defaultValue={values.timezone} className="tf-input" />
      </div>
      <div>
        <label className="tf-label" htmlFor="hourly_rate">{t("Tarif orar")}</label>
        <input id="hourly_rate" name="hourly_rate" inputMode="decimal" defaultValue={values.hourly_rate} className="tf-input" />
      </div>
      <div>
        <label className="tf-label" htmlFor="currency">{t("Monedă")}</label>
        <select id="currency" name="currency" defaultValue={values.currency} className="tf-input">
          {["MDL", "EUR", "RON", "USD"].map(c => <option key={c}>{c}</option>)}
        </select>
      </div>
      {values.email_reminders !== undefined && (
        <div className="sm:col-span-2">
          <input type="hidden" name="has_reminders" value="1" />
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-soft p-4">
            <input type="checkbox" name="email_reminders" defaultChecked={values.email_reminders} className="mt-0.5 h-4 w-4 accent-primary" />
            <span>
              <span className="block text-[13px] font-bold text-ink">{t("Reminder zilnic pe email")}</span>
              <span className="mt-0.5 block text-[12px] text-muted">{t("Dimineața primești lecțiile de mâine, temele de verificat și plățile restante. Nu primești nimic în zilele fără noutăți.")}</span>
            </span>
          </label>
        </div>
      )}
      {values.parent_reports !== undefined && (
        <div className="sm:col-span-2">
          <input type="hidden" name="has_reports" value="1" />
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-soft p-4">
            <input type="checkbox" name="parent_reports" defaultChecked={values.parent_reports} className="mt-0.5 h-4 w-4 accent-primary" />
            <span>
              <span className="block text-[13px] font-bold text-ink">{t("Raport lunar pentru părinți")}</span>
              <span className="mt-0.5 block text-[12px] text-muted">{t("Pe 1 ale lunii, părinții primesc automat pe email prezența, temele, notele și testele copilului din luna trecută.")}</span>
            </span>
          </label>
        </div>
      )}
      {values.gamification !== undefined && (
        <div className="sm:col-span-2">
          <input type="hidden" name="has_gamification" value="1" />
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-soft p-4">
            <input type="checkbox" name="gamification" defaultChecked={values.gamification} className="mt-0.5 h-4 w-4 accent-primary" />
            <span>
              <span className="block text-[13px] font-bold text-ink">{t("Puncte, insigne și serii pentru elevi")}</span>
              <span className="mt-0.5 block text-[12px] text-muted">{t("Elevii câștigă puncte pentru teme, teste și lecții, urcă în nivel și adună insigne. Părinții văd progresul în portalul lor.")}</span>
            </span>
          </label>
        </div>
      )}
      {values.weekly_summary !== undefined && (
        <>
          <input type="hidden" name="has_weekly" value="1" />
          <div className="sm:col-span-2">
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-soft p-4">
              <input type="checkbox" name="weekly_summary" defaultChecked={values.weekly_summary} className="mt-0.5 h-4 w-4 accent-primary" />
              <span>
                <span className="block text-[13px] font-bold text-ink">{t("Rezumatul săptămânii, duminica")}</span>
                <span className="mt-0.5 block text-[12px] text-muted">{t("Duminică seara primești o notificare cu lecțiile ținute, temele de verificat, plățile neachitate și lecțiile de săptămâna viitoare. Pe email, doar dacă trimiterea emailurilor este configurată.")}</span>
              </span>
            </label>
          </div>
          <div className="sm:col-span-2">
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-soft p-4">
              <input type="checkbox" name="payment_reminders" defaultChecked={values.payment_reminders} className="mt-0.5 h-4 w-4 accent-primary" />
              <span>
                <span className="block text-[13px] font-bold text-ink">{t("Memento automat pentru plățile restante")}</span>
                <span className="mt-0.5 block text-[12px] text-muted">{t("Când o plată trece de scadență, elevul și părinții primesc un memento politicos (ziua, între 10 și 20). Cel mult 3 mementouri, la o săptămână distanță.")}</span>
              </span>
            </label>
          </div>
        </>
      )}
      {state.error && <p role="alert" className="text-[12px] font-semibold text-[#c03a3a] sm:col-span-2">{t(state.error)}</p>}
      <div className="sm:col-span-2">
        <button className="tf-btn" disabled={pending || demo}>{pending ? t("Se salvează…") : t("Salvează")}</button>
        {demo && <span className="ml-3 text-[11px] text-muted">{t("Indisponibil în modul demonstrativ.")}</span>}
      </div>
    </form>
  );
}
