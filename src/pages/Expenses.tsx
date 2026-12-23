import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { deleteDoc, doc, setDoc } from "firebase/firestore";
import { ArrowRight, Camera, Check, HandCoins, Plus, SendHorizontal, Wallet } from "lucide-react";
import { Avatar, Choice, DeleteButton, Empty, Field, Sheet, useCloseSheet } from "../components/ui";
import { db } from "../firebase";
import { bySent, messageId, readMessage, type Draft } from "../lib/chat";
import { nameOf } from "../lib/data";
import { longDay, shortDay, today } from "../lib/dates";
import { explain } from "../lib/gemini";
import { balances, byCurrency, currencies, currencyName, formatMoney, parseAmount, settle, splitEvenly, type Expense, type Transfer } from "../lib/money";
import { readTicket, shrinkPhoto, type Ticket } from "../lib/ticket";
import { save, toast } from "../lib/toast";
import { useTripData } from "./TripLayout";

type Debt = Transfer & { currency: string };

export default function Expenses() {
  const { trip, expenses, me } = useTripData();
  const [view, setView] = useState<"chat" | "cuentas">("chat");
  const [editing, setEditing] = useState<Expense | "nuevo" | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [paying, setPaying] = useState<Debt | null>(null);
  const who = (uid: string) => (uid === me.uid ? "Vos" : nameOf(trip, uid));

  const accounts = byCurrency(expenses, trip.currency).map(({ currency, expenses: list }) => {
    const bal = balances(list);
    const spent = list.filter((e) => e.kind === "gasto");
    return {
      currency,
      mine: bal[me.uid] ?? 0,
      debts: settle(bal).map((d): Debt => ({ ...d, currency })),
      total: spent.reduce((sum, e) => sum + e.cents, 0),
      myPart: spent.reduce((sum, e) => sum + (splitEvenly(e.cents, e.splitBetween)[me.uid] ?? 0), 0),
    };
  });
  const debts = accounts.flatMap((a) => a.debts);
  const owed = accounts.filter((a) => a.mine > 0).map((a) => formatMoney(a.mine, a.currency)).join(" y ");
  const owe = accounts.filter((a) => a.mine < 0).map((a) => formatMoney(-a.mine, a.currency)).join(" y ");

  return (
    <main className={`page${view === "chat" ? " page-chat" : ""}`}>
      <div className="chat-head">
        <Choice label="Qué mostrar" value={view} onChange={setView} options={[{ value: "chat", label: "Chat" }, { value: "cuentas", label: "Cuentas" }]} />
        {view === "chat" && expenses.length > 0 && (
          <p>{owed && <>Te deben <b className="plus">{owed}</b></>}{owed && owe && " · "}{owe && <>{owed ? "debés" : "Debés"} <b className="minus">{owe}</b></>}{!owed && !owe && "Estás al día"}</p>
        )}
      </div>
      {view === "chat" ? <Chat onEdit={setEditing} onPhoto={setPhoto} /> : expenses.length === 0 ? (
        <Empty icon={<Wallet size={32} />} title="Todavía no hay cuentas" text="Cuando anoten gastos en el chat, acá van a ver quién le debe a quién." />
      ) : (
        <>
          {accounts.map(({ currency, mine, total, myPart }) => (
            <section key={currency} className="card balance">
              {accounts.length > 1 && <h2 className="balance-currency">{currencyName(currency)}</h2>}
              <p>{mine > 0 ? "Te deben" : mine < 0 ? "Debés" : "Estás al día"}</p>
              {mine !== 0 && <strong className={mine > 0 ? "plus" : "minus"}>{formatMoney(Math.abs(mine), currency)}</strong>}
              <dl>
                <div><dt>Gastó el grupo</dt><dd>{formatMoney(total, currency)}</dd></div>
                <div><dt>Tu parte</dt><dd>{formatMoney(myPart, currency)}</dd></div>
              </dl>
            </section>
          ))}

          {debts.length > 0 && (
            <section className="card">
              <h2 className="card-title">Para quedar a mano</h2>
              <ul className="debts">
                {debts.map((d) => (
                  <li key={d.from + d.to + d.currency}>
                    <span className="debt-who">
                      <Avatar uid={d.from} name={nameOf(trip, d.from)} small /><ArrowRight size={16} aria-hidden /><Avatar uid={d.to} name={nameOf(trip, d.to)} small />
                    </span>
                    <span className="debt-text"><small>{who(d.from)} → {who(d.to)}</small><strong>{formatMoney(d.cents, d.currency)}</strong></span>
                    <button type="button" className="btn btn-s" onClick={() => setPaying(d)}>Saldar</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {editing && (
        <Sheet title={editing === "nuevo" ? "Agregar gasto" : editing.kind === "pago" ? "Pago" : "Editar gasto"} onClose={() => setEditing(null)}>
          {editing !== "nuevo" && editing.kind === "pago" ? <PaymentDetail payment={editing} /> : <ExpenseForm expense={editing === "nuevo" ? undefined : editing} />}
        </Sheet>
      )}
      {photo && <Sheet title="Foto del ticket" onClose={() => setPhoto(null)}><TicketPhoto photo={photo} /></Sheet>}
      {paying && <Sheet title="Registrar pago" onClose={() => setPaying(null)}><Pay transfer={paying} /></Sheet>}
    </main>
  );
}

const toEnd = () => scrollTo(0, document.documentElement.scrollHeight);

/** Los gastos como mensajes: a la derecha los que anotaste vos. Tocar uno lo abre para corregirlo. */
function Chat({ onEdit, onPhoto }: { onEdit: (e: Expense | "nuevo") => void; onPhoto: (photo: string) => void }) {
  const { trip, expenses, me } = useTripData();
  const [text, setText] = useState("");
  const [reply, setReply] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const atEnd = useRef(true);
  const who = (uid: string) => (uid === me.uid ? "Vos" : nameOf(trip, uid));
  const sorted = [...expenses].sort(bySent);
  const dates = [...new Set(sorted.map((e) => e.date))];
  const read = text.trim() ? readMessage(text, trip, me.uid, today()) : null;

  // Como en cualquier chat: abre en lo último y, si uno está ahí, sigue ahí cuando llega algo o se abre el teclado.
  useEffect(() => {
    let last = scrollY;
    const onScroll = () => {
      // Si creció la lista mientras bajaba, sigue al final: solo deja de estarlo al subir.
      if (document.documentElement.scrollHeight - innerHeight - scrollY < 60) atEnd.current = true;
      else if (scrollY < last) atEnd.current = false;
      last = scrollY;
    };
    const onResize = () => { if (atEnd.current) toEnd(); };
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onResize);
    return () => { removeEventListener("scroll", onScroll); removeEventListener("resize", onResize); };
  }, []);
  useLayoutEffect(() => { if (atEnd.current) toEnd(); }, [expenses]);
  useEffect(() => { if (reply) toEnd(); }, [reply]);
  // El mensaje aparece un instante después de mandarlo: se lo muestra una sola vez, recién cuando está en la lista.
  const arrived = sent !== null && expenses.some((e) => e.id === sent);
  useEffect(() => { if (arrived && sent) document.getElementById(sent)?.scrollIntoView({ block: "center" }); }, [arrived, sent]);

  function send(e: FormEvent) {
    e.preventDefault();
    if (!read) return;
    if ("missing" in read) {
      return setReply(read.missing === "monto" ? "¿Cuánto fue? Sumá el monto al mensaje, por ejemplo “20 usd”." : "¿En qué fue? Sumalo al mensaje, por ejemplo “comida en la playa”.");
    }
    const id = messageId();
    const data: Omit<Expense, "id"> = { ...read, createdBy: me.uid };
    save(setDoc(doc(db, `trips/${trip.id}/expenses`, id), data));
    setText("");
    setReply(null);
    setSent(id);
  }
  async function pick(file: File | undefined) {
    if (!file) return;
    try {
      onPhoto(await shrinkPhoto(file));
    } catch (error) {
      console.warn("Foto", error);
      toast("No pudimos abrir esa foto. Probá con otra.");
    }
  }
  function summary(d: Draft) {
    const what = d.kind === "pago" ? `${who(d.paidBy)} → ${who(d.splitBetween[0])}` : d.title;
    const how = d.kind === "pago" ? "pago entre ustedes" : `${d.paidBy === me.uid ? "pagaste vos" : `pagó ${nameOf(trip, d.paidBy)}`} · ${among(d.splitBetween)}`;
    return <><b>{formatMoney(d.cents, d.currency)}</b> · {what} · {shortDay(d.date)} · {how}</>;
  }
  const among = (ids: string[]) =>
    ids.length === 1 ? (ids[0] === me.uid ? "solo para vos" : `solo para ${nameOf(trip, ids[0])}`) : ids.length === trip.memberIds.length ? "entre todos" : `entre ${ids.length}`;

  return (
    <>
      <div className="chat">
        <div className="bubble bubble-app">
          <p>Escribí el gasto como en un mensaje:</p>
          <p><b>20 usd comida en la playa 17/01</b></p>
          <p>Si no aclarás, va en {currencyName(trip.currency).toLowerCase()}, con fecha de hoy, pagado por vos y dividido entre todos. También podés sumar “pagó…” o “entre… y…” con los nombres del grupo. O sacale una foto al ticket.</p>
        </div>
        {dates.map((date) => (
          <section key={date} className="chat-day">
            <h2><span>{longDay(date)}</span></h2>
            <ul>
              {sorted.filter((e) => e.date === date).map((e) => {
                const mine = e.createdBy === me.uid;
                return (
                  <li key={e.id} id={e.id} className={mine ? "msg msg-mine" : "msg"}>
                    {!mine && <Avatar uid={e.createdBy} name={nameOf(trip, e.createdBy)} small />}
                    <button type="button" className={`bubble expense${e.id === sent ? " bubble-new" : ""}`} onClick={() => onEdit(e)}>
                      {!mine && <small>{nameOf(trip, e.createdBy)}</small>}
                      <span className="expense-amount">{e.kind === "pago" && <HandCoins size={18} aria-hidden />} {formatMoney(e.cents, e.currency ?? trip.currency)}</span>
                      <strong>{e.kind === "pago" ? `${who(e.paidBy)} → ${who(e.splitBetween[0])}` : e.title}</strong>
                      <small>{e.kind === "pago" ? "Pago entre ustedes" : `${e.paidBy === me.uid ? "Pagaste vos" : `Pagó ${nameOf(trip, e.paidBy)}`} · ${among(e.splitBetween)}`}</small>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {reply && <p className="bubble bubble-app" role="alert">{reply}</p>}
      </div>
      <form className="composer" onSubmit={send}>
        {read && !("missing" in read) && <p className="composer-read">{summary(read)}</p>}
        <div className="composer-in">
          <button type="button" className="icon-btn" onClick={() => onEdit("nuevo")} aria-label="Agregar gasto con formulario"><Plus size={26} /></button>
          <input
            value={text} onChange={(e) => { setText(e.target.value); setReply(null); }} aria-label="Escribí un gasto" placeholder="20 usd comida 17/01"
            maxLength={200} autoComplete="off" enterKeyHint="send"
          />
          {read ? <button className="icon-btn composer-send" aria-label="Enviar"><SendHorizontal size={22} /></button> : (
            <label className="icon-btn composer-send">
              <Camera size={22} aria-hidden />
              <input
                type="file" accept="image/*" className="sr-only" aria-label="Sacar foto del ticket"
                onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }}
              />
            </label>
          )}
        </div>
      </form>
    </>
  );
}

/** Muestra la foto antes de mandarla y, una vez leída, deja el gasto listo para revisar. */
function TicketPhoto({ photo }: { photo: string }) {
  const { trip } = useTripData();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  if (ticket) return <ExpenseForm ticket={ticket} />;

  async function read() {
    setBusy(true);
    setError(null);
    try {
      const found = await readTicket(photo, trip, today());
      if (found) return setTicket(found);
      setError("No encontramos el total en la foto. Probá con otra más cerca y con buena luz, o escribí el gasto en el chat.");
    } catch (e) {
      console.warn("Gemini", e);
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="sheet-body form">
        <img className="ticket-photo" src={photo} alt="Foto elegida" />
        <p className="muted">La foto se manda a Google, que puede usarla para mejorar sus productos. Si se ven datos personales o de una tarjeta, tapalos antes. No queda guardada en Rumbo.</p>
        {busy && <p role="status">Puede tardar hasta un minuto. No cierres esta ventana.</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <div className="sheet-foot">
        <button type="button" className="btn btn-primary btn-wide" onClick={() => void read()} disabled={busy}>{busy ? "Leyendo el ticket…" : error ? "Probar de nuevo" : "Leer ticket"}</button>
      </div>
    </>
  );
}

function ExpenseForm({ expense, ticket }: { expense?: Expense; ticket?: Ticket }) {
  const { trip, me } = useTripData();
  const close = useCloseSheet();
  // Quien se fue del grupo solo aparece en los gastos donde ya estaba.
  const people = [...new Set([...trip.memberIds, ...(expense ? [expense.paidBy, ...expense.splitBetween] : [])])];
  const start = expense ?? ticket;
  const [title, setTitle] = useState(expense?.title ?? ticket?.title ?? "");
  const [amount, setAmount] = useState(start ? (start.cents / 100).toLocaleString("es-AR", { useGrouping: false, minimumFractionDigits: start.cents % 100 ? 2 : 0 }) : "");
  const lastKey = `moneda:${trip.id}`;
  const [currency, setCurrency] = useState(start ? start.currency ?? trip.currency : localStorage.getItem(lastKey) ?? trip.currency);
  const [date, setDate] = useState(start?.date ?? today());
  const [paidBy, setPaidBy] = useState(expense?.paidBy ?? me.uid);
  const [split, setSplit] = useState(new Set(expense?.splitBetween ?? trip.memberIds));
  const [error, setError] = useState<string | null>(null);
  const cents = parseAmount(amount);
  const path = `trips/${trip.id}/expenses`;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!cents) return setError("Escribí un monto mayor a cero, por ejemplo 12500 o 12500,50.");
    if (!split.size) return setError("Elegí al menos una persona para dividir el gasto.");
    const data: Omit<Expense, "id"> = {
      kind: "gasto", title: title.trim(), cents, currency, paidBy, splitBetween: people.filter((p) => split.has(p)), date, createdBy: expense?.createdBy ?? me.uid,
    };
    // El próximo gasto arranca en la misma moneda.
    if (!expense) localStorage.setItem(lastKey, currency);
    save(setDoc(doc(db, path, expense?.id ?? messageId()), data));
    close();
  }
  function toggle(uid: string) {
    setError(null);
    setSplit((s) => {
      const next = new Set(s);
      if (!next.delete(uid)) next.add(uid);
      return next;
    });
  }

  return (
    <form className="sheet-form" onSubmit={submit}>
      <div className="sheet-body form">
        {ticket && <p role="status">Revisá los datos antes de agregar: Gemini puede leer mal.{ticket.guessed.length > 0 && <> <b>No se leyó bien la {ticket.guessed.join(" ni la ")}</b>: pusimos lo habitual.</>}</p>}
        <div className="amount-row">
          <Field label="Monto">
            <input
              className="amount" value={amount} onChange={(e) => { setAmount(e.target.value); setError(null); }}
              inputMode="decimal" autoComplete="off" required placeholder="0" maxLength={20}
            />
          </Field>
          <Field label="Moneda">
            <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {currencies.map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>)}
            </select>
          </Field>
        </div>
        <Field label="En qué">
          <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={100} pattern=".*\S.*" placeholder="Supermercado" />
        </Field>
        <div className="row-2">
          <Field label="Quién pagó">
            <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
              {people.map((p) => <option key={p} value={p}>{p === me.uid ? "Yo" : nameOf(trip, p)}</option>)}
            </select>
          </Field>
          <Field label="Fecha"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
        </div>
        <fieldset className="split">
          <legend className="field-label">Se divide entre</legend>
          {people.map((p) => (
            <label key={p} className="split-row">
              <input type="checkbox" checked={split.has(p)} onChange={() => toggle(p)} />
              <Avatar uid={p} name={nameOf(trip, p)} small />
              <span>{p === me.uid ? "Yo" : nameOf(trip, p)}</span>
              <span className="muted">{cents && split.has(p) ? formatMoney(splitEvenly(cents, [...split])[p], currency) : ""}</span>
            </label>
          ))}
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        {expense && <DeleteExpense id={expense.id}>Borrar gasto</DeleteExpense>}
      </div>
      <div className="sheet-foot"><button className="btn btn-primary btn-wide">{expense ? "Guardar cambios" : "Agregar gasto"}</button></div>
    </form>
  );
}

function DeleteExpense({ id, children }: { id: string; children: string }) {
  const { trip } = useTripData();
  const close = useCloseSheet();
  return (
    <DeleteButton onDelete={() => { save(deleteDoc(doc(db, `trips/${trip.id}/expenses`, id)), "No se pudo borrar. Probá de nuevo."); close(); }}>
      {children}
    </DeleteButton>
  );
}

function PaymentDetail({ payment }: { payment: Expense }) {
  const { trip } = useTripData();
  return (
    <div className="sheet-body form">
      <p>{nameOf(trip, payment.paidBy)} le pagó {formatMoney(payment.cents, payment.currency ?? trip.currency)} a {nameOf(trip, payment.splitBetween[0])} el {longDay(payment.date)}.</p>
      <DeleteExpense id={payment.id}>Borrar pago</DeleteExpense>
    </div>
  );
}

function Pay({ transfer }: { transfer: Debt }) {
  const { trip, me } = useTripData();
  const close = useCloseSheet();
  const { from, to, cents, currency } = transfer;
  function confirm() {
    const data: Omit<Expense, "id"> = { kind: "pago", title: "Pago", cents, currency, paidBy: from, splitBetween: [to], date: today(), createdBy: me.uid };
    save(setDoc(doc(db, `trips/${trip.id}/expenses`, messageId()), data));
    close();
  }
  return (
    <>
      <div className="sheet-body">
        <p>¿{from === me.uid ? "Ya le pagaste" : `${nameOf(trip, from)} ya le pagó`} {formatMoney(cents, currency)} a {to === me.uid ? "vos" : nameOf(trip, to)}?</p>
        <p className="muted">La plata se manda por fuera de la app. Acá queda anotado para que las cuentas den bien.</p>
      </div>
      <div className="sheet-foot actions">
        <button type="button" className="btn" onClick={close}>Todavía no</button>
        <button type="button" className="btn btn-primary" onClick={confirm}><Check size={18} aria-hidden /> Sí, anotar pago</button>
      </div>
    </>
  );
}
