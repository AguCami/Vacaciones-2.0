import { useState, type FormEvent } from "react";
import type { TripInput } from "../lib/data";
import { today } from "../lib/dates";
import { searchCities } from "../lib/geo";
import { PlaceField } from "./PlaceField";
import { Field } from "./ui";

const currencies = [
  ["ARS", "Peso argentino"], ["USD", "Dólar"], ["EUR", "Euro"], ["BRL", "Real"], ["UYU", "Peso uruguayo"], ["CLP", "Peso chileno"],
  ["PYG", "Guaraní"], ["BOB", "Boliviano"], ["PEN", "Sol"], ["COP", "Peso colombiano"], ["MXN", "Peso mexicano"], ["GBP", "Libra"],
];

export function TripForm({ initial, action, onSave }: { initial?: TripInput; action: string; onSave: (t: TripInput) => Promise<void> }) {
  const [form, setForm] = useState<TripInput>(
    initial ?? { name: "", place: { name: "", lat: null, lon: null }, startDate: "", endDate: "", currency: "ARS" },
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
        <Field label="Nombre del viaje">
          <input value={form.name} onChange={(e) => set({ name: e.target.value })} required maxLength={60} pattern=".*\S.*" placeholder="Verano en la montaña" />
        </Field>
        <PlaceField label="Destino" placeholder="Ciudad o región" value={form.place} onChange={(place) => set({ place })} search={searchCities} live required />
        <div className="row-2">
          <Field label="Salida">
            <input
              type="date" value={form.startDate} required min={initial ? undefined : today()}
              onChange={(e) => {
                const startDate = e.target.value;
                set({ startDate, endDate: form.endDate < startDate ? startDate : form.endDate });
              }}
            />
          </Field>
          <Field label="Regreso">
            <input type="date" value={form.endDate} min={form.startDate} required onChange={(e) => set({ endDate: e.target.value })} />
          </Field>
        </div>
        {!initial && (
          <Field label="Moneda de los gastos" hint="Después no se puede cambiar.">
            <select value={form.currency} onChange={(e) => set({ currency: e.target.value })}>
              {currencies.map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>)}
            </select>
          </Field>
        )}
      </div>
      <div className="sheet-foot">
        <button className="btn btn-primary btn-wide" disabled={busy}>{busy ? "Guardando…" : action}</button>
      </div>
    </form>
  );
}
