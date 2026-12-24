import { createContext, use, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { WifiOff, X } from "lucide-react";
import { onToast } from "../lib/toast";
import { t } from "../lib/i18n";
import { usePhoto } from "../lib/photos";

/* Panel que sube desde abajo (ventana centrada en pantallas grandes) */

const SheetClose = createContext<() => void>(() => {});
/** Cierra el panel que contiene al componente, con su animación. */
export const useCloseSheet = () => use(SheetClose);

export function Sheet({ title, onClose, children, tall }: { title: string; onClose: () => void; children: ReactNode; tall?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const dirty = useRef(false);
  const timer = useRef(0);
  const [closing, setClosing] = useState(false);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => clearTimeout(timer.current);
  }, []);

  const close = () => {
    if (closing) return;
    setClosing(true);
    timer.current = window.setTimeout(onClose, 160);
  };

  return (
    <dialog
      ref={ref}
      className={`sheet${tall ? " sheet-tall" : ""}`}
      data-closing={closing || undefined}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (e.target === e.currentTarget) close();
      }}
      onInput={() => { dirty.current = true; }}
      // Un toque afuera cierra, salvo que ya se haya escrito algo.
      onClick={(e) => { if (e.target === e.currentTarget && !dirty.current) close(); }}
    >
      <div className="sheet-box">
        <header className="sheet-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-btn" onClick={close} aria-label={t("Cerrar")}><X size={22} /></button>
        </header>
        <SheetClose value={close}>{children}</SheetClose>
      </div>
    </dialog>
  );
}

export function ConfirmSheet({ title, text, action, onConfirm, onClose }: {
  title: string; text: string; action: string; onConfirm: () => void | Promise<void>; onClose: () => void;
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <ConfirmBody text={text} action={action} onConfirm={onConfirm} />
    </Sheet>
  );
}
function ConfirmBody({ text, action, onConfirm }: { text: string; action: string; onConfirm: () => void | Promise<void> }) {
  const close = useCloseSheet();
  const [busy, setBusy] = useState(false);
  return (
    <div className="sheet-body">
      <p>{text}</p>
      <div className="actions">
        <button type="button" className="btn" onClick={close} autoFocus>{t("Cancelar")}</button>
        <button
          type="button" className="btn btn-danger" disabled={busy}
          onClick={async () => { setBusy(true); await onConfirm(); setBusy(false); }}
        >
          {action}
        </button>
      </div>
    </div>
  );
}

/** Botón de borrar que pide un segundo toque para confirmar. */
export function DeleteButton({ children, onDelete }: { children: ReactNode; onDelete: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button type="button" className="btn btn-quiet-danger" onClick={() => (armed ? onDelete() : setArmed(true))} aria-live="polite">
      {armed ? t("Tocá de nuevo para borrar") : children}
    </button>
  );
}

/* Formularios */

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string; icon?: ReactNode }[]; onChange: (v: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="chips">
      <legend className="sr-only">{label}</legend>
      {options.map((o) => (
        <label key={o.value} className="chip">
          <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
          <span>{o.icon}{o.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

/* Personas */

const hues = ["#2459c9", "#0b7a5c", "#a83263", "#8a4b08", "#6a3fb5", "#0f6f8a", "#b0362b", "#4d6410"];
export function Avatar({ uid, name, small, size = small ? "s" : undefined }: { uid: string; name: string; small?: boolean; size?: "s" | "l" }) {
  const photo = usePhoto(uid);
  const look = `avatar${size ? ` avatar-${size}` : ""}`;
  if (photo) return <img className={look} src={photo} alt="" />;
  const hash = [...uid].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => [...w][0]).join("").toUpperCase();
  return <span className={look} style={{ background: hues[hash % hues.length] }} aria-hidden>{initials}</span>;
}
export function People({ ids, names, max = 4 }: { ids: string[]; names: Record<string, { name: string }>; max?: number }) {
  const shown = ids.length > max ? ids.slice(0, max - 1) : ids;
  return (
    <span className="people">
      {shown.map((id) => <Avatar key={id} uid={id} name={names[id]?.name ?? "?"} small />)}
      {ids.length > shown.length && <span className="avatar avatar-s avatar-more">+{ids.length - shown.length}</span>}
    </span>
  );
}

/* Estados */

/** `page`: ocupa la pantalla entera, así que su título es el principal. */
export function Empty({ icon, title, text, children, page }: { icon: ReactNode; title: string; text: string; children?: ReactNode; page?: boolean }) {
  const Title = page ? "h1" : "h2";
  return (
    <div className="empty">
      <span className="empty-icon">{icon}</span>
      <Title>{title}</Title>
      <p>{text}</p>
      {children}
    </div>
  );
}
export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="skeletons" role="status" aria-label={t("Cargando")}>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" />)}
    </div>
  );
}

const subscribe = (l: () => void) => {
  addEventListener("online", l);
  addEventListener("offline", l);
  return () => { removeEventListener("online", l); removeEventListener("offline", l); };
};
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine);

export function OfflineBar() {
  return useOnline() ? null : (
    <p className="offline" role="status"><WifiOff size={16} aria-hidden />{t(" Sin conexión. Lo que cargues se envía cuando vuelva.")}</p>
  );
}

export function Toaster() {
  const [message, setMessage] = useState<{ id: number; text: string } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => onToast((text) => setMessage({ id: Date.now(), text })), []);
  useEffect(() => {
    if (!message) return;
    // Como popover queda por encima de los paneles abiertos.
    ref.current?.hidePopover?.();
    ref.current?.showPopover?.();
    // Según lo que se tarda en leerlo.
    const t = setTimeout(() => setMessage(null), 2000 + message.text.length * 50);
    return () => clearTimeout(t);
  }, [message]);
  return (
    <div ref={ref} popover="manual" className="toast" role="status" hidden={!message}>{message?.text}</div>
  );
}
