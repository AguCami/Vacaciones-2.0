import { MapPin } from "lucide-react";
import type { Point } from "../lib/geo";
import { useLeaflet } from "./LeafletMap";
import { Sheet, useCloseSheet } from "./ui";
import { t } from "../lib/i18n";

/** Se mueve el mapa por debajo de un pin fijo: con el dedo es más preciso que arrastrar el pin. */
export default function MapPicker({ start, onPick, onClose }: { start: Point | null; onPick: (p: Point) => void; onClose: () => void }) {
  return (
    <Sheet title={t("Marcar en el mapa")} onClose={onClose} tall>
      <Picker start={start} onPick={onPick} />
    </Sheet>
  );
}

function Picker({ start, onPick }: { start: Point | null; onPick: (p: Point) => void }) {
  const close = useCloseSheet();
  const { box, map } = useLeaflet(start, 15);
  return (
    <>
      <div className="picker">
        <div ref={box} className="map" />
        <MapPin className="picker-pin" size={44} aria-hidden />
      </div>
      <div className="sheet-foot">
        <p className="field-hint">{t("Mové el mapa hasta que el pin quede sobre el lugar.")}</p>
        <button
          type="button" className="btn btn-primary btn-wide"
          onClick={() => {
            const c = map.current!.getCenter().wrap();
            onPick({ lat: Number(c.lat.toFixed(6)), lon: Number(c.lng.toFixed(6)) });
            close();
          }}
        >
          {t("Usar este punto")}
        </button>
      </div>
    </>
  );
}
