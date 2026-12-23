import { useState, type FormEvent } from "react";
import { addDoc, collection, deleteDoc, doc, setDoc } from "firebase/firestore";
import { ArrowRight, Check, HandCoins, Plus, Wallet } from "lucide-react";
import { Avatar, DeleteButton, Empty, Field, Sheet, useCloseSheet } from "../components/ui";
import { db } from "../firebase";
import { nameOf } from "../lib/data";
import { longDay, today } from "../lib/dates";
import { balances, formatMoney, parseAmount, settle, splitEvenly, type Expense, type Transfer } from "../lib/money";
import { save } from "../lib/toast";
import { useTripData } from "./TripLayout";

export default function Expenses() {
  const { trip, expenses, me } = useTripData();
  const [editing, setEditing] = useState<Expense | "nuevo" | null>(null);
  const [paying, setPaying] = useState<Transfer | null>(null);
  const money = (cents: number) => formatMoney(cents, trip.currency);
  const who = (uid: string) => (uid === me.uid ? "Vos" : nameOf(trip, uid));

  const mine = balances(expenses)[me.uid] ?? 0;
  const debts = settle(balances(expenses));
  const spent = expenses.filter((e) => e.kind === "gasto");
  const total = spent.reduce((sum, e) => sum + e.cents, 0);
  const myPart = spent.reduce((sum, e) => sum + (splitEvenly(e.cents, e.splitBetween)[me.uid] ?? 0), 0);
  const sorted = [...expenses].sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
  const dates = [...new Set(sorted.map((e) => e.date))];

  return (
    <main className="page page-fab">
      {expenses.length === 0 ? (
        <Empty icon={<Wallet size={32} />} title="Anoten los gastos" text="Cada uno carga lo que pagó y la app calcula quién le debe a quién." />
      ) : (
        <>
          <section className="card balance">
            <p>{mine > 0 ? "Te deben" : mine < 0 ? "Debés" : "Estás al día"}</p>
            {mine !== 0 && <strong className={mine > 0 ? "plus" : "minus"}>{money(Math.abs(mine))}</strong>}
            <dl>
              <div><dt>Gastó el grupo</dt><dd>{money(total)}</dd></div>
              <div><dt>Tu parte</dt><dd>{money(myPart)}</dd></div>
            </dl>
          </section>

          {debts.length > 0 && (
            <section className="card">
              <h2 className="card-title">Para quedar a mano</h2>
              <ul className="debts">
                {debts.map((d) => (
                  <li key={d.from + d.to}>
                    <span className="debt-who">
                      <Avatar uid={d.from} name={nameOf(trip, d.from)} small /><ArrowRight size={16} aria-hidden /><Avatar uid={d.to} name={nameOf(trip, d.to)} small />
                    </span>
                    <span className="debt-text"><small>{who(d.from)} → {who(d.to)}</small><strong>{money(d.cents)}</strong></span>
                    <button type="button" className="btn btn-s" onClick={() => setPaying(d)}>Saldar</button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {dates.map((date) => (
            <section key={date} className="day">
              <h2 className="day-head">{longDay(date)}</h2>
              <ul className="list">
                {sorted.filter((e) => e.date === date).map((e) => (
                  <li key={e.id}>
                    <button type="button" className="expense" onClick={() => setEditing(e)}>
                      {e.kind === "pago" ? <span className="kind"><HandCoins size={20} aria-hidden /></span> : <Avatar uid={e.paidBy} name={nameOf(trip, e.paidBy)} />}
                      <span className="expense-text">
                        <strong>{e.kind === "pago" ? `${who(e.paidBy)} → ${who(e.splitBetween[0])}` : e.title}</strong>
                        <small>{e.kind === "pago" ? "Pago entre ustedes" : `${e.paidBy === me.uid ? "Pagaste vos" : `Pagó ${nameOf(trip, e.paidBy)}`} · entre ${e.splitBetween.length}`}</small>
                      </span>
                      <span className="expense-amount">{money(e.cents)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}

      <button type="button" className="fab" onClick={() => setEditing("nuevo")}><Plus size={22} aria-hidden /> Agregar gasto</button>
      {editing && (
        <Sheet title={editing === "nuevo" ? "Agregar gasto" : editing.kind === "pago" ? "Pago" : "Editar gasto"} onClose={() => setEditing(null)}>
          {editing !== "nuevo" && editing.kind === "pago" ? <PaymentDetail payment={editing} /> : <ExpenseForm expense={editing === "nuevo" ? undefined : editing} />}
        </Sheet>
      )}
      {paying && <Sheet title="Registrar pago" onClose={() => setPaying(null)}><Pay transfer={paying} /></Sheet>}
    </main>
  );
}

function ExpenseForm({ expense }: { expense?: Expense }) {
  const { trip, me } = useTripData();
  const close = useCloseSheet();
  // Quien se fue del grupo solo aparece en los gastos donde ya estaba.
  const people = [...new Set([...trip.memberIds, ...(expense ? [expense.paidBy, ...expense.splitBetween] : [])])];
  const [title, setTitle] = useState(expense?.title ?? "");
  const [amount, setAmount] = useState(expense ? (expense.cents / 100).toLocaleString("es-AR", { useGrouping: false, minimumFractionDigits: expense.cents % 100 ? 2 : 0 }) : "");
  const [date, setDate] = useState(expense?.date ?? today());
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
      kind: "gasto", title: title.trim(), cents, paidBy, splitBetween: people.filter((p) => split.has(p)), date, createdBy: expense?.createdBy ?? me.uid,
    };
    save(expense ? setDoc(doc(db, path, expense.id), data) : addDoc(collection(db, path), data));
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
        <Field label={`Monto en ${trip.currency}`}>
          <input
            className="amount" value={amount} onChange={(e) => { setAmount(e.target.value); setError(null); }}
            inputMode="decimal" autoComplete="off" required placeholder="0" maxLength={20}
          />
        </Field>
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
              <span className="muted">{cents && split.has(p) ? formatMoney(splitEvenly(cents, [...split])[p], trip.currency) : ""}</span>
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
      <p>{nameOf(trip, payment.paidBy)} le pagó {formatMoney(payment.cents, trip.currency)} a {nameOf(trip, payment.splitBetween[0])} el {longDay(payment.date)}.</p>
      <DeleteExpense id={payment.id}>Borrar pago</DeleteExpense>
    </div>
  );
}

function Pay({ transfer }: { transfer: Transfer }) {
  const { trip, me } = useTripData();
  const close = useCloseSheet();
  const { from, to, cents } = transfer;
  function confirm() {
    const data: Omit<Expense, "id"> = { kind: "pago", title: "Pago", cents, paidBy: from, splitBetween: [to], date: today(), createdBy: me.uid };
    save(addDoc(collection(db, `trips/${trip.id}/expenses`), data));
    close();
  }
  return (
    <>
      <div className="sheet-body">
        <p>¿{from === me.uid ? "Ya le pagaste" : `${nameOf(trip, from)} ya le pagó`} {formatMoney(cents, trip.currency)} a {to === me.uid ? "vos" : nameOf(trip, to)}?</p>
        <p className="muted">La plata se manda por fuera de la app. Acá queda anotado para que las cuentas den bien.</p>
      </div>
      <div className="sheet-foot actions">
        <button type="button" className="btn" onClick={close}>Todavía no</button>
        <button type="button" className="btn btn-primary" onClick={confirm}><Check size={18} aria-hidden /> Sí, anotar pago</button>
      </div>
    </>
  );
}
