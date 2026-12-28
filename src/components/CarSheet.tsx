import { useState } from "react";
import { carImage, carOf, colors, fuels, hasColor, kinds, type Car } from "../lib/car";
import { setCar } from "../lib/data";
import { t } from "../lib/i18n";
import { save } from "../lib/toast";
import { useTripData } from "../pages/TripLayout";
import { Choice, Field, Sheet, useCloseSheet } from "./ui";

/** En qué viajan: cambia el dibujo del mapa y las paradas que se proponen. */
export function CarSheet({ onClose }: { onClose: () => void }) {
  return <Sheet title={t("Vehículo")} onClose={onClose} tall><CarForm /></Sheet>;
}

function CarForm() {
  const { trip } = useTripData();
  const close = useCloseSheet();
  const [car, setForm] = useState<Car>(() => carOf(trip));
  const [every, setEvery] = useState(String(car.every));
  const set = (part: Partial<Car>) => setForm((c) => ({ ...c, ...part }));

  return (
    <form
      className="sheet-form"
      onSubmit={(e) => {
        e.preventDefault();
        save(setCar(trip, { ...car, name: car.name.trim(), every: Number(every) }));
        close();
      }}
    >
      <div className="sheet-body form settings">
        <fieldset className="car-kinds">
          <legend className="sr-only">{t("Tipo de vehículo")}</legend>
          {kinds.map((k) => (
            <label key={k.value} className="car-kind">
              <input type="radio" name="vehiculo" checked={car.kind === k.value} onChange={() => set({ kind: k.value })} />
              <span><img src={carImage({ kind: k.value, color: car.color })} alt="" />{k.label}</span>
            </label>
          ))}
        </fieldset>
        {hasColor(car.kind) && (
          <div className="field">
            <span className="field-label" aria-hidden>{t("Color")}</span>
            <fieldset className="swatches">
              <legend className="sr-only">{t("Color")}</legend>
              {colors.map((c) => (
                <label key={c.value} className="swatch">
                  <input type="radio" name="color" aria-label={c.label} checked={car.color === c.value} onChange={() => set({ color: c.value })} />
                  <span style={{ background: c.hex }} />
                </label>
              ))}
            </fieldset>
          </div>
        )}
        <Field label={t("Marca y modelo (opcional)")}>
          <input value={car.name} onChange={(e) => set({ name: e.target.value })} maxLength={40} />
        </Field>
        <div className="field">
          <span className="field-label" aria-hidden>{t("Combustible")}</span>
          <Choice label={t("Combustible")} value={car.fuel} onChange={(fuel) => set({ fuel })} options={fuels} />
        </div>
        <Field label={t("Cada cuántos km cargan")} hint={t("Un poco menos de lo que rinde, para no llegar justo. Se usa para proponer paradas.")}>
          <input type="number" inputMode="numeric" min={50} max={2000} step={1} required value={every} onChange={(e) => setEvery(e.target.value)} />
        </Field>
      </div>
      <div className="sheet-foot"><button className="btn btn-primary btn-wide">{t("Guardar")}</button></div>
    </form>
  );
}
