import { useState, type FormEvent } from "react";
import { addDoc, collection, deleteDoc, doc, setDoc } from "firebase/firestore";
import { ArrowRight, Check, HandCoins, Plus, Wallet } from "lucide-react";
import { Avatar, DeleteButton, Empty, Field, Sheet, useCloseSheet } from "../components/ui";
import { db } from "../firebase";
import { nameOf } from "../lib/data";
import { longDay, today } from "../lib/dates";
import { balances, byCurrency, currencies, currencyName, formatMoney, parseAmount, settle, splitEvenly, type Expense, type Transfer } from "../lib/money";
import { save } from "../lib/toast";
import { useTripData } from "./TripLayout";

type Debt = Transfer & { currency: string };

export default function Expenses() {
  const { trip, expenses, me } = useTripData();
  const [editing, setEditing] = useState<Expense | "nuevo" | null>(null);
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
  const sorted = [...expenses].sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
  const dates = [...new Set(sorted.map((e) => e.date))];

  return (
    <main className="page page-fab">
      {expenses.length === 0 ? (
        <Empty icon={<Wallet size={32} />} title="Anoten los gastos" text="Cada uno carga lo que pagó y la app calcula quién le debe a quién." />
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
                      <span className="expense-amount">{formatMoney(e.cents, e.currency ?? trip.currency)}</span>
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
  const lastKey = `moneda:${trip.id}`;
  const [currency, setCurrency] = useState(expense ? expense.currency ?? trip.currency : localStorage.getItem(lastKey) ?? trip.currency);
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
      kind: "gasto", title: title.trim(), cents, currency, paidBy, splitBetween: people.filter((p) => split.has(p)), date, createdBy: expense?.createdBy ?? me.uid,
    };
    // El próximo gasto arranca en la misma moneda.
    if (!expense) localStorage.setItem(lastKey, currency);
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
    save(addDoc(collection(db, `trips/${trip.id}/expenses`), data));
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
