import { useState, type FormEvent } from "react";
import type { TripInput } from "../lib/data";
import { today } from "../lib/dates";
import { searchCities } from "../lib/geo";
import { currencies, homeCurrency } from "../lib/money";
import { PlaceField } from "./PlaceField";
import { Field } from "./ui";
import { t } from "../lib/i18n";

export function TripForm({ initial, action, onSave }: { initial?: TripInput; action: string; onSave: (t: TripInput) => Promise<void> }) {
  const [form, setForm] = useState<TripInput>(
    initial ?? { name: "", place: { name: "", lat: null, lon: null }, startDate: "", endDate: "", currency: homeCurrency },
  );
  const [busy, setBusy] = useState(false);
  const set = (part: Partial<TripInput>) => setForm((f) => ({ ...f, ...part }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    await onSave({ ...form, name: form.name.trim(), place: { ...form.place, name: form.place.name.trim() } });
    setBusy(false);
  }

  return (
    <form className="form sheet-form" onSubmit={submit}>
      <div className="sheet-body form">
        <Field label={t("Nombre del viaje")}>
          <input value={form.name} onChange={(e) => set({ name: e.target.value })} required maxLength={60} pattern=".*\S.*" placeholder={t("Verano en la montaña")} />
        </Field>
        <PlaceField label={t("Destino")} placeholder={t("Ciudad o región")} value={form.place} onChange={(place) => set({ place })} search={searchCities} live required />
        <div className="row-2">
          <Field label={t("Salida")}>
            <input
              type="date" value={form.startDate} required min={initial ? undefined : today()}
              onChange={(e) => {
                const startDate = e.target.value;
                set({ startDate, endDate: form.endDate < startDate ? startDate : form.endDate });
              }}
            />
          </Field>
          <Field label={t("Regreso")}>
            <input type="date" value={form.endDate} min={form.startDate} required onChange={(e) => set({ endDate: e.target.value })} />
          </Field>
        </div>
        <Field label={t("Moneda principal")} hint={t("Cada gasto puede ir en otra moneda. La cambiás cuando quieras.")}>
          <select value={form.currency} onChange={(e) => set({ currency: e.target.value })}>
            {currencies.map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>)}
          </select>
        </Field>
      </div>
      <div className="sheet-foot">
        <button className="btn btn-primary btn-wide" disabled={busy}>{busy ? t("Guardando…") : action}</button>
      </div>
    </form>
  );
}
