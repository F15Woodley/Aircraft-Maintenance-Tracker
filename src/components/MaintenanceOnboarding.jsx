import { useState, useEffect } from "react";
import { supabase as db } from "../supabaseClient";
import { suggestions, due } from "../lib/maintenancePlan";

const empty = {
  component_type: "engine",
  position: "",
  make: "",
  model: "",
  serial_number: "",
  oil_system: "unknown",
};
async function read(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}
export default function MaintenanceOnboarding({
  initialEvent, startOpen, issues, issueRequest, scheduleTools, refreshIssues,
  aircraft,
  company,
  onApproved,
}) {
  return (
    <Plan
      key={aircraft.id}
      {...{ aircraft, company, onApproved, initialEvent, startOpen, issues, issueRequest, scheduleTools, refreshIssues }}
    />
  );
}
function Plan({ aircraft, company, onApproved, initialEvent, startOpen, issues, issueRequest, scheduleTools, refreshIssues }) {
  const [targetUnit,target]=useState(null);
  function enterHours(id){target(id);H(2);}
  const [history, H] = useState(issueRequest?3:0);
  useEffect(()=>{if(issueRequest) H(3)},[issueRequest]);
  const [book, K] = useState(null);
  const [fault, X] = useState("");
  const [revision, Z] = useState(0);
  useEffect(() => {
    let live = true;
    K(null);
    X("");
    read(db.rpc("mx_aircraft_log", { aid: String(aircraft.id) }))
      .then((x) => {
        if (live) K(x);
      })
      .catch((e) => {
        if (live) X(e.message);
      });
    return () => {
      live = false;
    };
  }, [aircraft.id, revision]);
  const [open, O] = useState(false),
    [detail, I] = useState(initialEvent ?? null),
    [loaded, L] = useState(false);
  const [setup, S] = useState(aircraft.maintenance_setup || {});
  const [parts, P] = useState([]),
    [rows, R] = useState([]),
    [events, E] = useState([]);
  const [draft, D] = useState(empty),
    [reviews, V] = useState({}),
    [msg, M] = useState("");
  const [busy, B] = useState(true),
    [ready, A] = useState(false);
  const aid = aircraft.id,
    base = { aircraft_id: aid, company_id: company?.id };
  async function refresh() {
    const [parts, rows, events] = await Promise.all(
      [
        "aircraft_components",
        "maintenance_proposals",
        "aircraft_maintenance_events",
      ].map((t) => read(db.from(t).select("*").eq("aircraft_id", aid))),
    );
    P(parts);
    R(rows);
    E(events);
    Z((n) => n + 1);
    V({});
    return {events,rows};
  }
  async function run(fn) {
    B(true);
    M("");
    try {
      await fn();
    } catch (e) {
      M(e.message);
    } finally {
      B(false);
    }
  }
  const [saved, storeSetup] = useState({});
  useEffect(() => {
    run(async () => {
      const a = await read(
        db.from("aircraft").select("maintenance_setup").eq("id", aid).single(),
      );
      S(a.maintenance_setup || {});
      storeSetup(a.maintenance_setup || {});
      const {events:ev} = await refresh();
      O(startOpen || !ev.some((e) => e.status === "active"));
      A(true);
      L(true);

    });
  }, [aid]);
  const matches = catalog(aircraft, setup, parts, rows);
  const visible = rows.filter(
    (p) =>
      !p.plan_code ||
      matches.some(
        (t) =>
          t.code === p.plan_code &&
          t.interval_hours == p.interval_hours &&
          clean({ ...t, plan_code: t.code }, parts) === clean(p, parts),
      ) ||
      p.review_status !== "candidate",
  );
  const legacy = rows.filter(
    (p) =>
      p.review_status === "candidate" && p.plan_code?.startsWith("m0:mag:"),
  );
  const waiting = legacy.filter((p) =>
    matches.some(
      (t) =>
        t.component_id === p.component_id &&
        t.code.startsWith("m0:mag-") &&
        !rows.some((q) => q.plan_code === t.code),
    ),
  );
  const chosen = visible.filter(
    (p) => p.review_status === "candidate" && reviews[p.id]?.selected,
  );
  const pending = visible.filter((p) => p.review_status === "candidate");
  const groups = new Map();
  for (const p of pending) {
    const part = parts.find((c) => c.id === p.component_id);
    const key =
      p.category === "ad"
        ? "Airworthiness directives"
        : p.component_id
          ? part?.component_type === "engine"
            ? cap(part.position || "Unassigned") + " Engine · " + part.model
            : "Installed equipment"
          : p.plan_code
            ? "Periodic inspections"
            : "Custom services";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const linked = rows.find((p) => detail && p.event_id === detail);
  const event = events.find((e) => e.id === detail);

  function choice(name, value, options, change) {
    return (
      <label key={name}>
        {name}
        <select
          className="input"
          value={value || ""}
          onChange={(e) => change(e.target.value)}
        >
          <option value="">Choose…</option>
          {Object.entries(options).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const changed = JSON.stringify(setup)!==JSON.stringify(saved);
  const inspections = matches.filter(t=>["annual","elt","xpdr","static"].includes(t.code));
  async function persistAnswers(){
    if (!changed) return;
    const current = await read(db.from("aircraft").select("maintenance_setup").eq("id",aid).single());
    if(JSON.stringify(current.maintenance_setup || {})!==JSON.stringify(saved))
      throw Error("Setup changed elsewhere. Reload before saving.");
    let q=db.from("aircraft").update({maintenance_setup:setup}).eq("id",aid);
    q=current.maintenance_setup==null?q.is("maintenance_setup",null):q.eq("maintenance_setup",JSON.stringify(saved));
    const updated=await read(q.select("maintenance_setup").single());
    storeSetup(updated.maintenance_setup);
    S(updated.maintenance_setup);
  }
  async function build() {
    if (!aircraft.make || !aircraft.model || !aircraft.serial_number)
      throw Error("Add make, model and serial in Aircraft Management first.");
    if (!setup.jurisdiction || !setup.program)
      throw Error("Select jurisdiction and inspection program.");
    if (draft.make || draft.model) throw Error("Save your component first.");
    if (setup.program === "annual" && /441|conquest ii/i.test(aircraft.model))
      throw Error("Review selected inspection program for this aircraft.");
    await persistAnswers();
    const add = matches
      .filter((t) => !rows.some((p) => p.plan_code === t.code))
      .map(({ code, ...t }) => ({
        ...base,
        ...t,
        item_name: clean({ ...t, plan_code: code }, parts),
        plan_code: code,
        interval_type: t.interval_hours
          ? t.interval_months
            ? "both"
            : "hours"
          : "months",
      }));
    if (add.length) await read(db.from("maintenance_proposals").insert(add));
    const result=await refresh();
    const picks=result.rows.filter(p=>p.review_status==="candidate" &&
      inspections.some(t=>t.code===p.plan_code && t.interval_months===p.interval_months && p.calendar_basis==="calendar_month"));
    V(Object.fromEntries(picks.map(p=>[p.id,{selected:true,date:"",tach:""}])));
    A(true);
    O(false);
    M("Answers saved. "+add.length+" new suggestions. "+picks.length+" inspections selected for review. Save the maintenance plan to activate them.");
  }
  async function save(list, action) {
    const items = list.map((p) => ({ id: p.id, ...reviews[p.id], action }));
    await read(db.rpc("apply_plan_batch", { aid, items }));
    await refresh();
    I(null);
    onApproved?.();
    M("Saved. Check Missing data for incomplete history.");
  }
  function card(p) {
    const ev = events.find((e) => e.id === p.event_id);
    const r = reviews[p.id] || {};
    const edit = p.review_status === "approved";
    const change = (key, v) =>
      V({
        ...reviews,
        [p.id]: {
          date: ev?.last_completed_date || "",
          tach: ev?.last_completed_tach ?? "",
          ...r,
          [key]: v,
        },
      });
    return (
      <div className="mpentry" key={p.id}>
        <label>
          {p.review_status === "candidate" && (
            <input
              type="checkbox"
              checked={!!r.selected}
              onChange={(e) => change("selected", e.target.checked)}
            />
          )}{" "}
          <strong>
            {p.plan_code?.startsWith("m0:")
              ? displayName(p, parts).split(" — ")[0]
              : p.item_name}
          </strong>
          {edit
            ? " · Approved"
            : p.review_status === "rejected"
              ? " · Excluded"
              : ""}
        </label>
        <span className="mpkind">
          <Kind p={p} /> ·
          {[
            p.interval_hours && p.interval_hours + " h",
            p.interval_months && p.interval_months + " months",
          ]
            .filter(Boolean)
            .join(" or ")}
        </span>
        <details>
          <summary>View details</summary>
          {scope(p) && <p>{scope(p)}</p>}
          {p.applicability_text}{" "}
          {/^https?:\/\//i.test(p.source_url) && (
            <a
              style={{ color: "#7dd3fc" }}
              href={p.source_url}
              target="_blank"
              rel="noreferrer"
            >
              {p.source_title}
            </a>
          )}{" "}
          {p.review_reason}
        </details>
        {ev && (
          <p>
            {ev.status} ·{" "}
            {ev.history_status === "unknown" && "History needed · "}
            {ev.due_date} {ev.due_tach != null && "Due tach " + ev.due_tach}
          </p>
        )}
        {edit &&
          ev?.status === "active" &&
          p.requirement_kind === "manufacturer" && (
            <details>
              <summary>Owner reminder · optional earlier interval</summary>
              <form
                key={JSON.stringify(saved.reminders?.[p.id])}
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  run(async () => {
                    const h = Number(f.get("hours")),
                      m = Number(f.get("months"));
                    const reminders = { ...saved.reminders };
                    if (h || m) reminders[p.id] = { h, m };
                    else delete reminders[p.id];
                    const next = { ...saved, reminders };
                    await read(
                      db
                        .from("aircraft")
                        .update({ maintenance_setup: next })
                        .eq("id", aid)
                        .eq("maintenance_setup", JSON.stringify(saved))
                        .select("id")
                        .single(),
                    );
                    storeSetup(next);
                    S({ ...setup, reminders });
                    M("Owner reminders updated.");
                  });
                }}
              >
                <p>
                  Uses the same completion history. Leave both blank to remove.
                  Original limits stay in effect.
                </p>
                {p.interval_hours != null && (
                  <label>
                    Hours
                    <input
                      className="input"
                      name="hours"
                      type="number"
                      min="0.1"
                      step="0.1"
                      max={p.interval_hours}
                      defaultValue={saved.reminders?.[p.id]?.h || ""}
                    />
                  </label>
                )}
                {p.interval_months != null && (
                  <label>
                    Months
                    <input
                      className="input"
                      name="months"
                      type="number"
                      min="1"
                      max={p.interval_months}
                      defaultValue={saved.reminders?.[p.id]?.m || ""}
                    />
                  </label>
                )}
                <button className="secondary-button">Save reminder</button>
              </form>
            </details>
          )}
        {r.selected && p.requirement_kind === "manufacturer" && (
          <Preview p={p} r={r} meter={aircraft.current_tach} />
        )}
        {r.selected && (
          <>
            <p>
              {scope(p)} Leave unknown history blank. Both limits apply when
              shown; whichever comes first.
            </p>
            <div className="form-grid">
              {p.interval_type !== "hours" && (
                <label>
                  Last completed date
                  <input
                    className="input"
                    type="date"
                    value={r.date || ""}
                    onChange={(e) => change("date", e.target.value)}
                  />
                  Next:{" "}
                  {due(
                    r.date,
                    p.interval_months,
                    p.calendar_basis === "calendar_month",
                  ) || "Unknown"}
                </label>
              )}
              {p.interval_type !== "months" && (
                <label>
                  Last completed tach
                  <input
                    className="input"
                    type="number"
                    min="0"
                    step="any"
                    value={r.tach ?? ""}
                    onChange={(e) => change("tach", e.target.value)}
                  />
                  Next:{" "}
                  {r.tach == null || r.tach === ""
                    ? "Unknown"
                    : Number(r.tach) + Number(p.interval_hours)}
                </label>
              )}
            </div>
            <label>
              <input
                type="checkbox"
                checked={!!r.confirmed}
                onChange={(e) => change("confirmed", e.target.checked)}
              />{" "}
              I verified source, serial applicability and any aircraft tach
              basis.
            </label>
            {edit ? (
              <button
                className="secondary-button"
                onClick={() => run(() => save([p], "history"))}
              >
                Update history
              </button>
            ) : (
              <>
                <input
                  className="input"
                  value={r.reason || ""}
                  placeholder="Maintenance notes (required for AD or exclusion)"
                  onChange={(e) => change("reason", e.target.value)}
                />
                <button
                  className="secondary-button"
                  disabled={!r.reason?.trim()}
                  onClick={() => run(() => save([p], "reject"))}
                >
                  Exclude with reason
                </button>
              </>
            )}
          </>
        )}
      </div>
    );
  }
  useEffect(() => {
    if (loaded && startOpen) document.getElementById("ss-plan-heading")?.focus();
  }, [loaded, startOpen]);
  if (!loaded)
    return <p role="status">{msg || "Loading maintenance schedule…"}</p>;
  return (
    <fieldset
      className="mp"
      disabled={busy || !company?.id}
      style={{ border: 0, minWidth: 0, padding: 0 }}
    >
      <style>{`.mp .mpgroup{background:#132543;border:1px solid #ffffff25;border-radius:12px;padding:12px}.mpgroup>summary{font-weight:bold;padding:4px}.mpgroup[open]>summary{margin-bottom:10px}.mp .mpentry{border-top:1px solid #ffffff22;padding:10px 0;font-size:14px;margin-top:6px}.mp .mpentry details{margin:4px 0;color:#b9cfea}.mpkind{float:right;font-size:13px}.mpentry details{clear:both}.mp .mpentry label{display:inline-block}.mp .mpentry .form-grid label{display:block}@media(max-width:800px){.mpkind{float:none;display:block;margin-top:4px}}.mp .mpbar{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.mp .secondary-button{width:auto;padding:8px 12px;margin:0}.mp [aria-pressed=true]{background:#245ac0}.mp .mpline{display:grid;grid-template-columns:2fr 1.5fr 1fr auto;gap:12px;align-items:center;padding:14px 0;border-top:1px solid #ffffff30;font-size:14px;overflow-wrap:anywhere}.mp small{display:block;color:#c4d2e6;margin:5px 0}.mp .card{margin:8px 0;padding:16px}.mp details{margin:14px 0}.mp summary{cursor:pointer}.mp input[type=checkbox]{width:auto;accent-color:#398bff}@media(max-width:720px){.mp .mpline{grid-template-columns:1fr 1fr}}`}</style>
      {waiting.length > 0 && (
        <p>
          Shared magneto proposals paused. Open setup and build the checklist
          once to review each magneto separately. No history will be copied.
        </p>
      )}
      <div className="mpbar">
        {[[0,"Schedule"],[3,"Discrepancies ("+(issues?.length??"—")+")"],[1,"Maintenance history"],[2,"Components"]].map(([i,label]) => (
          <button
            type="button"
            className="secondary-button"
            key={i}
            aria-pressed={history === i}
            onClick={() => {target(null);H(i)}}
          >
            {label}
          </button>
        ))}
      </div>
      {fault && (
        <p role="alert">
          History unavailable: {fault}{" "}
          <button type="button" onClick={() => Z((n) => n + 1)}>
            Retry
          </button>
        </p>
      )}
      {history===3 && <IssuePanel {...{aircraft,company,issues,refreshIssues}}/>}
      {history === 2 && (
        <Lifecycle initialUnit={targetUnit}
          {...{ aircraft, parts, rows, book, setup }}
          openSetup={() => {
            H(0);
            O(true);
            I(null);
            setTimeout(() => {
              const el = document.getElementById("mxEquipment");
              if (el) {
                el.open = true;
                el.scrollIntoView();
              }
            }, 50);
          }}
        />
      )}
      {history === 1 &&
        (book ? (
          <Ledger company={company}
            refresh={() => Z((n) => n + 1)}
            {...{ book, aircraft, events, rows, parts }}
            inspect={(id) => {
              I(id);
              H(0);
            }}
          />
        ) : (
          !fault && <p>Loading history…</p>
        ))}
      <div hidden={history !== 0}>
        {scheduleTools}
        <Schedule
          rows={rows}
          parts={parts}
          reminders={saved.reminders || {}}
          events={events}
          aircraft={aircraft}
          inspect={(e) => I(e.id)}
        />
        {event && (
          <div className="card">
            <button className="secondary-button" onClick={() => I(null)}>
              Close details
            </button>
            <p>
              {displayName(linked || event, parts)} · Last completed:{" "}
              {event.last_completed_date || "—"}{" "}
              {event.last_completed_tach != null
                ? "Tach " + event.last_completed_tach
                : ""}
            </p>
            {linked && /^https?:\/\//i.test(linked.source_url) && (
              <a
                href={linked.source_url}
                target="_blank"
                rel="noreferrer"
                style={{ color: "#90caff" }}
              >
                {linked.requirement_kind === "manufacturer"
                  ? "View manufacturer reference"
                  : "View source"}
              </a>
            )}
            <div style={{ overflowWrap: "anywhere" }}>
              {linked
                ? event.notes?.replace(
                    linked.source_title + " " + linked.source_url,
                    "",
                  )
                : event.notes}
            </div>
            <Journal
              aircraft={aircraft}
              providers={book?.providers || []}
              start={initialEvent === event.id}
              key={event.id}
              event={event}
              after={async () => {
                const data = await read(
                  db
                    .from("aircraft_maintenance_events")
                    .select("*")
                    .eq("aircraft_id", aid),
                );
                E(data);
                Z((n) => n + 1);
                await onApproved?.();
              }}
            />
            {linked && card(linked)}
          </div>
        )}
        <p role="status">{msg}</p>
        <div className="mpbar">
          <button
            className="secondary-button"
            aria-expanded={open}
            onClick={() => O(!open)}
          >
            {open ? "Hide setup" : "Configure aircraft & build checklist"}
          </button>
        </div>
        {open && (
          <>
            <h3 id="ss-plan-heading" tabIndex={-1}>Build my maintenance plan · {aircraft.tail_number}</h3>
            <p>
              {aircraft.make} {aircraft.model} · S/N{" "}
              {aircraft.serial_number || "needed"}
            </p>
            <div className="form-grid">
              {Object.entries({
                jurisdiction: "Jurisdiction",
                program: "Inspection program",
                ifr: "IFR in controlled airspace?",
                elt: "Required ELT?",
                transponder: "ATC transponder used?",
                for_hire:
                  "Covered passenger for hire or paid instruction with aircraft provided?",
              }).map(([k, n]) =>
                choice(
                  n,
                  setup[k],
                  k === "jurisdiction"
                    ? { us: "United States", other: "Other" }
                    : k === "program"
                      ? {
                          annual: "Eligible Part 91 annual",
                          progressive: "Progressive",
                          "91_409f": "91.409(f)",
                          other: "Other / approved program",
                        }
                      : { yes: "Yes", no: "No", unknown: "Not sure" },
                  (v) => {
                    S({ ...setup, [k]: v });
                    A(false);
                    V({});
                  },
                ),
              )}
            </div>
            <div className="mpgroup" style={{marginBlock:14}}>
              <b>{changed?"Unsaved setup answers":saved.jurisdiction||saved.program||saved.elt||saved.transponder||saved.ifr||saved.for_hire?"Setup answers saved":"No answers saved"}</b>
              {inspections.map(t=>{
                const p=rows.find(r=>r.plan_code===t.code);
                return <p key={t.code}>{t.item_name} · {t.interval_months} calendar months · {t.source_title} · {p?.review_status==="approved"?"Previously approved":p?.review_status==="rejected"?"Previously excluded":"Proposed"}</p>
              })}
              {!setup.jurisdiction&&<small>Select jurisdiction to see applicable inspection suggestions.</small>}
              <button type="button" className="secondary-button" disabled={!changed} onClick={()=>run(async()=>{await persistAnswers();M("Answers saved. Build the checklist to review inspections.");})}>Save answers</button>
              <small>Saving answers does not change the active schedule. Build the checklist to review and activate inspections.</small>
              {!aircraft.serial_number&&<small>Before building, enter the aircraft serial number in My Aircraft → Edit.</small>}
            </div>
            {parts.map((c) => (
              <p key={c.id}>
                {cap(c.position||"")} {c.make} {c.model} · {c.serial_number} ·{" "}
                {matches.some((t) => t.component_id === c.id)
                  ? "Service template available"
                  : "No component template"}{" "}
                {continental(c) && (
                  <label>
                    <input
                      type="checkbox"
                      checked={!!setup["mag_" + c.id]}
                      onChange={(e) => {
                        S({ ...setup, ["mag_" + c.id]: e.target.checked });
                        A(false);
                        V({});
                      }}
                    />{" "}
                    Conventional magnetos confirmed (no FADEC){" "}
                  </label>
                )}{" "}
                <button className="secondary-button" onClick={() => D(c)}>
                  Edit
                </button>{" "}
                {["engine","propeller"].includes(c.component_type)&&
                  <button type="button" className="secondary-button" disabled={!!draft.id||!!draft.make||!!draft.model}
                    onClick={()=>enterHours(c.id)}>Hours, TBO &amp; cost →</button>}
              </p>
            ))}
            <details id="mxEquipment" open={!!draft.id}>
              <summary>Add or edit installed equipment</summary>
              <div className="form-grid">
                {choice(
                  "Type",
                  draft.component_type,
                  {
                    engine: "Engine",
                    propeller: "Propeller",
                    appliance: "Equipment / Avionics",
                    stc: "STC",
                  },
                  (v) => D({ ...draft, component_type: v }),
                )}
                {["position", "make", "model", "serial_number"].map((k) => (
                  <input
                    className="input"
                    key={k}
                    placeholder={k.replace("_", " ")}
                    value={draft[k]}
                    onChange={(e) => D({ ...draft, [k]: e.target.value })}
                  />
                ))}
                {draft.component_type === "engine" &&
                  choice(
                    "Oil system",
                    draft.oil_system,
                    {
                      filter: "Full-flow filter",
                      screen: "Pressure screen",
                      unknown: "Unknown",
                    },
                    (v) => D({ ...draft, oil_system: v }),
                  )}
              </div>
              <button
                className="secondary-button"
                disabled={!draft.make.trim() || !draft.model.trim()}
                onClick={() =>
                  run(async () => {
                    await persistAnswers();
                    const t = db.from("aircraft_components");
                    const savedPart=await read((
                      draft.id
                        ? t.update({ ...draft, ...base }).eq("id", draft.id)
                        : t.insert({ ...draft, ...base })).select("id").single(),
                    );
                    if (draft.id) S({ ...setup, ["mag_" + draft.id]: false });
                    D(empty);
                    A(false);
                    await refresh();
                    if(["engine","propeller"].includes(draft.component_type)) enterHours(savedPart.id);
                  })
                }
              >
                {["engine","propeller"].includes(draft.component_type)?"Save & continue to hours and TBO →":changed?"Save component and answers":"Save component"}
              </button>
              <button onClick={() => D(empty)}>Cancel</button>
            </details>
            <p>
              Selected FAA inspections, Lycoming oil services and Continental
              M-0 examples only. Check current manuals, modifications and
              existing events for overlap. ADs and propeller tasks require
              manual review. Equipment changes do not retire existing events.
            </p>
            <button className="primary-button" onClick={() => run(build)}>
              Save answers &amp; build checklist
            </button>
          </>
        )}
        {ready && (
          <details key={msg} open={!!msg && pending.length > 0}>
            <summary>
              Review checklist · {pending.length} pending · {chosen.length}{" "}
              selected
            </summary>
            {!pending.length && <p>No pending suggestions.</p>}
            {[...groups].map(([name, items]) => (
              <details className="mpgroup" key={name} open={name==="Periodic inspections"}>
                <summary>
                  {name} · {items.length}
                </summary>
                {items[0].category !== "ad" && (
                  <button
                    className="secondary-button"
                    onClick={() => {
                      const selected = !items.every(
                        (p) => reviews[p.id]?.selected,
                      );
                      const next = { ...reviews };
                      for (const p of items)
                        next[p.id] = {
                          date: "",
                          tach: "",
                          ...next[p.id],
                          selected,
                        };
                      V(next);
                    }}
                  >
                    {items.every((p) => reviews[p.id]?.selected)
                      ? "Clear selection"
                      : "Select all in group"}
                  </button>
                )}
                {items.map(card)}
              </details>
            ))}
            {ready && (
              <button
                className="primary-button"
                disabled={!chosen.length}
                onClick={() => run(() => save(chosen, "save"))}
              >
                Save maintenance plan ({chosen.length})
              </button>
            )}
          </details>
        )}
        <details>
          <summary>Add a custom recurring service or AD</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget,
                f = Object.fromEntries(new FormData(form));
              run(async () => {
                if (!f.interval_hours && !f.interval_months)
                  throw Error("Enter a verified interval.");
                if (!/^https?:\/\//i.test(f.source_url))
                  throw Error("Enter a source URL.");
                await read(
                  db.from("maintenance_proposals").insert({
                    ...base,
                    ...f,
                    component_id: f.component_id || null,
                    item_type: f.category === "ad" ? "compliance" : "service",
                    interval_hours: f.interval_hours || null,
                    interval_months: f.interval_months || null,
                    interval_type: f.interval_hours
                      ? f.interval_months
                        ? "both"
                        : "hours"
                      : "months",
                  }),
                );
                form.reset();
                await refresh();
                M(
                  ready
                    ? "Added for review."
                    : "Build the checklist to review changes.",
                );
              });
            }}
          >
            <select className="input" name="component_id">
              <option value="">Airframe</option>
              {parts.map((c) => (
                <option key={c.id} value={c.id}>
                  {cap(c.position||"")} {c.model}
                </option>
              ))}
            </select>
            <select className="input" name="category">
              <option value="maintenance">Service</option>
              <option value="ad">AD candidate</option>
            </select>
            {[
              "item_name",
              "source_title",
              "source_url",
              "applicability_text",
              "interval_hours",
              "interval_months",
            ].map((k) => (
              <input
                key={k}
                className="input"
                name={k}
                placeholder={k.replace("_", " ")}
                required={!k.startsWith("interval")}
                type={k.startsWith("interval") ? "number" : "text"}
                min="0.1"
                step={k === "interval_months" ? "1" : "any"}
              />
            ))}
            <select className="input" name="calendar_basis">
              <option value="elapsed_month">Elapsed months</option>
              <option value="calendar_month">End of calendar month</option>
            </select>
            <button className="secondary-button">Add candidate</button>
          </form>
        </details>
        <details>
          <summary>Exclusions and inactive records</summary>
          {visible
            .filter(
              (p) =>
                p.review_status !== "candidate" &&
                !events.some(
                  (e) => e.id === p.event_id && e.status === "active",
                ),
            )
            .map(card)}
        </details>
      </div>{" "}
    </fieldset>
  );
}
const norm = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
function continental(c) {
  return (
    c.component_type === "engine" &&
    /^(continental(motors|aerospace(technologies)?)?|teledynecontinental(motors)?|tcm)$/.test(
      norm(c.make),
    ) &&
    /^(io520cb|gtsio520[ln]|io550[bce]|io470[lmn])$/.test(norm(c.model))
  );
}
function catalog(a, s, parts, rows = []) {
  const list = suggestions(a, s, parts);
  for (const c of parts.filter(continental)) {
    if (!s["mag_" + c.id]) continue;
    const suffix = [
      c.position,
      c.model,
      c.serial_number || String(c.id).slice(0, 6),
    ]
      .filter(Boolean)
      .join(" · ");
    function add(key, title, h, m) {
      list.push({
        code: "m0:" + key + ":" + c.id + ":" + norm(suffix),
        component_id: c.id,
        item_name: title + " — " + suffix,
        category: "maintenance",
        item_type: key.startsWith("oil") ? "service" : "inspection",
        calendar_basis: "elapsed_month",
        requirement_kind: "manufacturer",
        interval_hours: h,
        interval_months: m,
        source_title:
          "Continental M-0 · §3-2 and Table 6-2 · Change 1 (archived copy)",
        source_url:
          "https://www.csobeech.com/files/TCM_MaintenanceManual_2023.pdf#search=Table%206-2",
        applicability_text:
          "Routine conventional magneto engines only. Verify current engine, accessory and STC instructions, serial applicability, time basis and earlier triggers. Annual items use a 12-month planning reminder. Check overlap with other service visits.",
      });
    }
    if (c.oil_system === "filter")
      add("oil-filter", "Oil & filter service", 50, 4);
    if (c.oil_system === "screen")
      add("oil-screen", "Oil & screen service", 25, 4);
    add("50", "50-hour engine service", 50, 4);
    add("100", "100-hour engine service", 100, 12);
    add("500", "500-hour engine service", 500, null);
    add("injectors", "Fuel injector nozzle cleaning", 300, 12);
    const shared = rows.find(
      (p) => p.component_id === c.id && p.plan_code?.startsWith("m0:mag:"),
    );
    if (shared && shared.review_status !== "candidate") continue;
    for (const side of ["Left", "Right"])
      add("mag-" + side.toLowerCase(), side + " magneto inspection", 500, 48);
  }
  return list;
}
const day = (d) => Date.parse(d + "T00:00:00Z") / 86400000;
function status(e, tach, today) {
  const days = e.due_date ? day(e.due_date) - day(today) : null;
  const hrs =
    e.due_tach != null && tach != null && tach !== ""
      ? Number(e.due_tach) - Number(tach)
      : null;
  const missing =
    (e.interval_type !== "hours" && days == null) ||
    (e.interval_type !== "months" && hrs == null);
  const level =
    days < 0 || hrs < 0
      ? 0
      : days === 0 || hrs === 0
        ? 1
        : missing
          ? 2
          : (days != null && days <= 30) ||
              (hrs != null &&
                hrs <=
                  (Number(e.interval_hours) * (e.warning_percent ?? 5)) / 100)
            ? 3
            : 4;
  const left = [
    days != null &&
      (days === 0
        ? "Today"
        : Math.abs(days) + " days " + (days < 0 ? "late" : "left")),
    hrs != null &&
      Math.abs(hrs).toFixed(1) + " h " + (hrs < 0 ? "past" : "left"),
  ].filter(Boolean);
  return { level, missing, left: left.join(" · "), days, hrs };
}
function Schedule({
  rows = [],
  parts = [],
  reminders = {},
  events,
  aircraft,
  inspect,
}) {
  const [filter, F] = useState("All");
  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
  const items = events
    .filter((e) => e.status === "active")
    .map((e) => {
      const proposal = rows.find((p) => p.event_id === e.id);
      const owner = ownerDue(
        e,
        reminders[proposal?.id],
        aircraft.current_tach,
        today,
      );
      return {
        ...e,
        proposal,
        owner,
        ...status(e, aircraft.current_tach, today),
      };
    })
    .sort(
      (a, b) =>
        a.level - b.level ||
        (a.days ?? Infinity) - (b.days ?? Infinity) ||
        (a.hrs ?? Infinity) - (b.hrs ?? Infinity),
    );
  const labels = [
    "Overdue",
    "Due now",
    "History / meter needed",
    "Due soon",
    "Scheduled",
  ];
  const palette = ["#ff9393", "#ffbd77", "#efc680", "#fadc82", "#64e1be"];
  const groups = {
    All: items,
    "Needs attention": items.filter((e) => e.level < 4 || e.owner?.level < 4),
    "Missing data": items.filter((e) => e.missing || e.owner?.missing),
  };
  return (
    <section>
      <h3>Maintenance schedule · {aircraft.tail_number}</h3>
      <div className="mpbar">
        {Object.entries(groups).map(([k, v]) => (
          <button
            type="button"
            className="secondary-button"
            key={k}
            aria-pressed={filter === k}
            onClick={() => F(k)}
          >
            {k} · {v.length}
          </button>
        ))}
      </div>
      {!items.length ? (
        <p>No active items. Start with aircraft configuration below.</p>
      ) : !groups[filter].length ? (
        <p>No items in this view.</p>
      ) : (
        groups[filter].map((e) => (
          <div className="mpline" key={e.id}>
            <div>
              <b>{displayName(e.proposal || e, parts)}</b>
              {e.proposal && (
                <small>
                  <Kind p={e.proposal} />
                </small>
              )}
              {e.owner && (
                <small>
                  Owner reminder · {e.owner.due_date}{" "}
                  {e.owner.due_tach != null ? "Tach " + e.owner.due_tach : ""} ·{" "}
                  {e.owner.label}
                </small>
              )}
              <small>
                {e.component?.replaceAll("_", " ")} ·{" "}
                {e.interval_hours ? e.interval_hours + " h" : ""}
                {e.interval_type === "both" ? " or " : ""}
                {e.interval_months ? e.interval_months + " mo" : ""}
              </small>
            </div>
            <div>
              {e.due_date || ""}{" "}
              {e.due_tach != null ? "Tach " + e.due_tach : ""}
              <small>
                {e.left}
                {e.missing ? " · Incomplete limits" : ""}
              </small>
            </div>
            <b style={{ color: palette[e.level] }}>{labels[e.level]}</b>
            <button
              type="button"
              className="secondary-button"
              onClick={() => inspect(e)}
            >
              Details
            </button>
          </div>
        ))
      )}
      <small>
        Due soon: within 30 days or the configured hour warning. Either limit
        can trigger an alert.
      </small>
    </section>
  );
}

function cap(x) {
  return x.charAt(0).toUpperCase() + x.slice(1);
}
function clean(p, parts) {
  const c = parts.find((c) => c.id === p.component_id);
  if (!c || c.serial_number || !p.plan_code?.startsWith("m0:"))
    return p.item_name;
  const end = " · " + String(c.id).slice(0, 6);
  return p.item_name.endsWith(end)
    ? p.item_name.slice(0, -end.length)
    : p.item_name;
}
function Kind({ p }) {
  const [label, color] =
    p.category === "ad"
      ? ["AD · verify applicability", "#ffaaaa"]
      : p.requirement_kind === "manufacturer"
        ? ["Recommended", "#90caff"]
        : p.requirement_kind === "regulatory"
          ? ["Required if applicable", "#ffaaaa"]
          : ["Custom", "#75ebc0"];
  return <span style={{ color }}>{label}</span>;
}

function ownerDue(e, r, tach, today) {
  if (!r || !(r.h || r.m)) return null;
  const o = {
    interval_type: r.h && r.m ? "both" : r.h ? "hours" : "months",
    interval_hours: r.h,
    due_date: r.m ? due(e.last_completed_date, r.m, false) || null : null,
    due_tach:
      r.h && e.last_completed_tach != null
        ? Number((Number(e.last_completed_tach) + r.h).toFixed(2))
        : null,
  };
  const st = status(o, tach, today);
  return {
    ...o,
    ...st,
    label: [
      r.h ? r.h + " h" : "",
      r.m ? r.m + " mo" : "",
      ["Past reminder", "Today / now", "Missing data", "Soon", "Scheduled"][
        st.level
      ],
      st.left,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

function displayName(p, parts) {
  const name = clean(p, parts);
  if (p.plan_code?.startsWith("m0:50:"))
    return name.replace(
      "50-hour engine service",
      "Recurring 50-hour engine inspection",
    );
  if (p.plan_code?.startsWith("m0:100:"))
    return name.replace(
      "100-hour engine service",
      "100-hour / annual engine inspection",
    );
  return name;
}
function scope(p) {
  const key = p.plan_code?.split(":");
  if (key?.[0] !== "m0") return "";
  if (key[1] === "50")
    return "M-0 §6-4.3 · Recurring inspection, separate from initial service. Record only if the inspection is documented.";
  if (key[1] === "100")
    return "M-0 §6-4.4 · 100 hours or annually. The date is a 12-month planning reminder. This entry does not update the aircraft annual.";
  if (key[1].startsWith("oil-"))
    return "Oil service only. This does not reset the inspection or the other engine.";
  return "";
}
function Preview({ p, r, meter }) {
  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
  const plan = ownerDue(
    {
      last_completed_date: r.date,
      last_completed_tach: r.tach === "" ? null : r.tach,
    },
    { h: Number(p.interval_hours), m: Number(p.interval_months) },
    meter,
    today,
  );
  return (
    <small style={{ clear: "both", paddingTop: 6 }}>
      Reference countdown · {plan?.left || "Awaiting history"}
      {plan?.missing && plan.left ? " · Incomplete data" : ""}
    </small>
  );
}

async function attachment(file) {
  if (!["image/jpeg", "image/png", "application/pdf"].includes(file.type))
    throw Error("Use JPEG, PNG or PDF.");
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject(Error("Unable to read file"));
    reader.readAsDataURL(file);
  });
  return { data, type: file.type, name: file.name };
}
function Journal({ event, after, start, aircraft, providers }) {
  const [draft, U] = useState({});
  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);

  const [log, L] = useState(null),
    [mode, F] = useState(start ? { row: null } : null),
    [err, M] = useState(""),
    [busy, B] = useState(false),
    [message, N] = useState("");
  const rpc = (op, payload = {}) =>
    read(db.rpc("mx_record", { eid: String(event.id), op, payload }));
  useEffect(() => {
    let live = true;
    rpc("list")
      .then((x) => {
        if (live) L(x);
      })
      .catch((e) => {
        if (live) M(e.message);
      });
    return () => {
      live = false;
    };
  }, [event.id]);
  if (!log) return <p role="status">{err || "Loading history…"}</p>;
  const initial = log.rows.at(-1)?.prior || log.state;
  const records = [
    ...log.rows,
    { seq: 0, root: 0, kind: "Starting history", entry: initial },
  ];
  const latest = records.find((x) => x.root === log.current);
  function edit(row) {
    U({});
    F({ row });
    M("");
    N("");
  }
  async function save(ev) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    B(true);
    M("");
    let done = false;
    try {
      const files = f.getAll("docs").filter((x) => x.name);
      if (files.length > 8 || files.reduce((n, x) => n + x.size, 0) > 12582912)
        throw Error("Choose at most eight files totaling 12 MB or less.");
      const { docs, ...fields } = Object.fromEntries(f);
      const result = await rpc(mode.row ? "correction" : "completion", {
        ...fields,
        root: mode.row?.root,
        version: log.version,
        state: log.state,
        verified: true,
        files: await Promise.all(files.map(attachment)),
      });
      done = true;
      F(null);
      N(
        mode.row && mode.row.root !== log.current
          ? "Earlier entry corrected. Schedule unchanged."
          : "Saved. Next: " +
              [
                result.due,
                result.dueTach != null ? "Tach " + result.dueTach : null,
              ]
                .filter(Boolean)
                .join(" · "),
      );
      L(await rpc("list"));
      await after();
    } catch (e) {
      M(done ? "Saved. Reload the dashboard to see updates." : e.message);
    } finally {
      B(false);
    }
  }
  async function download(seq) {
    try {
      for (const file of await rpc("files", { seq })) {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(
          new Blob([Uint8Array.from(atob(file.data), (x) => x.charCodeAt(0))], {
            type: "application/octet-stream",
          }),
        );
        link.download = file.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      }
    } catch (e) {
      M(e.message);
    }
  }
  const v = mode?.row?.entry || {
    date: today,
    tach: aircraft.current_tach,
    total: aircraft.total_time,
  };
  const values = {
    ...v,
    other: v.other ?? (v.parts == null && v.labor == null ? v.cost : null),
    ...draft,
  };
  const preview = [
    event.interval_type !== "hours" &&
      values.date &&
      due(
        values.date,
        event.interval_months,
        event.calendar_basis === "calendar_month",
      ),
    event.interval_type !== "months" &&
      values.tach != null &&
      values.tach !== "" &&
      Number(values.tach) >= 0 &&
      "Tach " +
        Number((Number(values.tach) + Number(event.interval_hours)).toFixed(4)),
  ].filter(Boolean);
  const charges = ["parts", "labor", "other"];
  const cents = charges.reduce(
    (a, k) => a + Math.round(Number(values[k] || 0) * 100),
    0,
  );

  const past = mode?.row && mode.row.root !== log.current;
  return (
    <fieldset style={{ border: 0, minWidth: 0, padding: 0 }} disabled={busy}>
      <div className="mpbar">
        <button
          type="button"
          className="primary-button"
          disabled={!!mode}
          onClick={() => edit(null)}
        >
          Record completion
        </button>
        <button
          type="button"
          className="secondary-button"
          disabled={!!mode}
          onClick={() => edit(latest)}
        >
          Correct entry
        </button>
      </div>
      <div role="status">{message}</div>
      {mode && (
        <form
          key={mode.row?.seq ?? "new"}
          onSubmit={save}
          onChange={(ev) => {
            const { name, value } = ev.target;
            if (name) U((prev) => ({ ...prev, [name]: value }));
          }}
        >
          <h4>
            {mode.row
              ? "Correct entry · " + (v.date || "Starting history")
              : "Record completion"}
          </h4>
          <small>
            {past
              ? "Earlier entry only. The active countdown will not change."
              : "Updates this item only. Aircraft meters stay unchanged."}
          </small>
          <div className="form-grid">
            <label>
              Date performed
              <input
                required
                type="date"
                name="date"
                className="input"
                defaultValue={v.date || ""}
              />
            </label>
            <label>
              Tach {event.interval_type === "months" ? "(optional)" : ""}
              <input
                name="tach"
                type="number"
                step="any"
                min="0"
                required={event.interval_type !== "months"}
                className="input"
                defaultValue={v.tach ?? ""}
              />
            </label>
            <label>
              Airframe total time
              <input
                name="total"
                type="number"
                step="any"
                min="0"
                className="input"
                defaultValue={v.total ?? ""}
              />
            </label>
            <label>
              Mechanic or shop
              <input
                className="input"
                name="provider"
                list="mxproviders"
                defaultValue={v.provider || ""}
              />
            </label>
            <datalist id="mxproviders">
              {providers.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
            {charges.map((k) => (
              <label key={k}>
                {cap(k)} (USD, optional)
                <input
                  className="input"
                  name={k}
                  type="number"
                  min="0"
                  step=".01"
                  defaultValue={values[k] ?? ""}
                />
              </label>
            ))}
          </div>
          <p>Total: {usd(cents / 100)}</p>
          {v.cost != null && v.parts == null && v.labor == null && (
            <small>
              Previous total is in Other. Clear it if splitting that amount.
            </small>
          )}
          {!past && (
            <div className="mpgroup">
              Next due · {preview.join(" or ") || "Enter completion details"}
              <small>
                Based on this item's interval. Verify the date and meters
                against the work record.
              </small>
            </div>
          )}
          <label>
            Work performed
            <textarea
              className="input"
              name="work"
              required={!mode.row}
              defaultValue={v.work || ""}
            />
          </label>
          {mode.row && (
            <label>
              Reason for correction
              <input className="input" name="reason" required />
            </label>
          )}
          <p>
            <label>
              Attach logbook photos or invoices · PDF, PNG, JPEG · 8 files, 12
              MB total
              <input
                type="file"
                name="docs"
                className="input"
                multiple
                accept="application/pdf,image/jpeg,image/png"
              />
            </label>
          </p>
          <label>
            <input required type="checkbox" /> I checked the record, interval
            and meter basis for this item.
          </label>
          <div className="mpbar">
            <button className="primary-button">
              {busy
                ? "Saving…"
                : mode.row
                  ? "Save correction"
                  : "Save completion"}
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                F(null);
                M("");
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {err && <p role="alert">{err}</p>}
      <details>
        <summary>View history · {log.rows.length} updates</summary>
        <small>
          Most recent updates first. Earlier versions and their files stay on
          record.
        </small>
        {records.map((row, i) => {
          const x = row.entry;
          const replaced = records.findIndex((y) => y.root === row.root) !== i;
          return (
            <div className="mpentry" key={row.seq}>
              <b>
                {x.date || "Date unknown"} · {row.kind}{" "}
                {row.kind === "correction" ? "of #" + row.root : ""} · #
                {row.seq}
              </b>
              <small>
                {replaced
                  ? "Superseded"
                  : row.root === log.current
                    ? "Current"
                    : "Previous"}
                {x.tach != null ? " · Tach " + x.tach : ""}
                {x.total != null ? " · Airframe " + x.total : ""}
                {x.cost != null ? " · " + usd(x.cost) : ""}
                {charges
                  .filter((k) => x[k] != null)
                  .map((k) => " · " + cap(k) + " " + usd(x[k]))}
              </small>
              <div>
                {x.provider} {x.work}
              </div>
              {row.reason && <div>Correction: {row.reason}</div>}
              {row.at && (
                <small>
                  Entered by {row.by} · {new Date(row.at).toLocaleString()}
                </small>
              )}
              {row.attachments > 0 && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => download(row.seq)}
                >
                  Download files ({row.attachments})
                </button>
              )}
              {!replaced && (
                <button
                  type="button"
                  className="secondary-button"
                  disabled={!!mode}
                  onClick={() => edit(row)}
                >
                  Correct entry
                </button>
              )}
            </div>
          );
        })}
      </details>
    </fieldset>
  );
}

const usd = (n) =>
  Number(n).toLocaleString("en-US", { style: "currency", currency: "USD" });
   async function loadClosed(scope,table,alive){
     const rows=[];
     for(;;){
       const {data,error,count}=await scope(table().select("id,title,description,category,reported_at,ss_reporter,severity,is_grounding,resolved_at,ss_resolution",{count:"exact"}))
        .eq("status","closed").order("resolved_at",{ascending:false}).order("id").range(rows.length,rows.length+99);
       if(!alive())return [];
       if(error||count==null||!data||(!data.length&&rows.length<count))throw Error("Closed history unavailable. Refresh to retry.");
       rows.push(...data);
       if(rows.length>=count)break;
     }
     return rows;
   }

function resolutionRows(records){
 return [...new Map(records.map(r=>[r.id,r])).values()].map(r=>{
   const d=r.ss_resolution||{};
   const date=r.resolved_at?new Date(r.resolved_at).toLocaleDateString("sv-SE"):null;
   const cost=d.cost==null||String(d.cost).trim()===""?null:Number(d.cost);
   if(cost!==null&&!Number.isFinite(cost))throw Error("Invalid repair cost");
   return {event_key:"issue:"+r.id,root:r.id,kind:"Closed discrepancy",issue:r,
     title:r.title||r.description||"Discrepancy",entered_by:d.by,recorded:r.resolved_at,
     entry:{date,cost,provider:d.shop,work:d.action||"No corrective action recorded"}};
 });
}
function Ledger({company,...props}){
 const [extra,setExtra]=useState(null),[retry,again]=useState(0);
 const aid=props.aircraft.id;
 useEffect(()=>{
   let live=true;
   loadClosed(q=>q.eq("aircraft_id",aid).eq("company_id",company.id),
     ()=>db.from("aircraft_discrepancies"),()=>live)
     .then(resolutionRows).then(rows=>{if(live)setExtra(rows)})
     .catch(()=>{if(live)setExtra(false)});
   return ()=>{live=false};
 },[aid,company.id,retry]);
 if(extra===null)return <p>Loading maintenance and repair history…</p>;
 if(extra===false)return <p role="alert">Repair history unavailable. Totals withheld. <button type="button" onClick={()=>{setExtra(null);again(n=>n+1)}}>Retry</button></p>;
 return <CombinedLedger {...props} extra={extra}/>;
}
function CombinedLedger({ extra, refresh, book, aircraft, events, rows, parts, inspect }) {
  const [group, G] = useState("All"),
    [query, Q] = useState("");
  const [year, Y] = useState("All years"),
    [editing, D] = useState(null);
  const records=[...book.rows,...extra].sort((a,b)=>(b.entry.date||"").localeCompare(a.entry.date||""));
  const flights = book.flights || [];
  const years = [
    ...new Set(
      [
        ...records.map((r) => r.entry.date?.slice(0, 4)),
        ...flights.map((f) => f.yr),
      ].filter(Boolean),
    ),
  ]
    .sort()
    .reverse();
  const allItems = records
    .map((r) => {
      const e = events.find((x) => String(x.id) === r.event_key);
      const p = rows.find((x) => String(x.event_id) === r.event_key) || e || {};
      const c = parts.find((x) => x.id === p.component_id);
      const name = r.entry.area
        ? r.entry.item
        : p.item_name
          ? displayName(p, parts)
          : r.title || "Archived item";
      const type = c?.component_type,
        position = c?.position?.trim().toLowerCase();
      const tags = [];
      const basis=e?.component||p.component||r.issue?.category;
      if (r.issue) {
        const category = r.issue.category || "other";
        const area = new Map([
          ["airframe", "Airframe"], ["landing_gear", "Airframe"],
          ["environmental", "Airframe"], ["hydraulic", "Airframe"],
          ["electrical", "Airframe"], ["fuel", "Airframe"],
          ["engine", "Engine"], ["propeller", "Propellers"],
          ["avionics", "Avionics"], ["left_engine", "Left engine"],
          ["right_engine", "Right engine"],
        ]).get(category);
        const text = [name, r.issue.description, r.entry.work].join(" ");
        const interiorOrBrakes = category === "other" &&
          /\b(interior|cabin trim|upholstery|brakes?|landing gear)\b/i.test(text);
        tags.push(area || (interiorOrBrakes ? "Airframe" : "Other"), "Discrepancies");
      }
      else if (r.entry.area) tags.push(r.entry.area, "Logbook");
      else if (type === "engine")
        tags.push(position ? cap(position) + " engine" : "Engine");
      else if(["engine","left_engine","right_engine"].includes(basis)||/^oil (?:& filter )?service/i.test(name))
        tags.push(basis==="left_engine"?"Left engine":basis==="right_engine"?"Right engine":"Engine");
      else if (type === "propeller" || /propeller/i.test(name))
        tags.push("Propellers");
      else if (
        type === "avionics" ||
        /transponder|altimeter|avionics|\bELT\b/i.test(name)
      )
        tags.push("Avionics");
      else if (!type || type === "airframe") tags.push("Airframe");
      else tags.push(cap(type));
      if (
        p.item_type === "inspection" ||
        p.category === "inspection" ||
        /inspection/i.test(name)
      )
        tags.push("Inspections");
      if (p.category === "ad" || /^AD\b/i.test(name)) tags.push("AD");
      const x = r.entry;
      const cells = [
        x.date,
        tags.join(" / "),
        name,
        r.kind,
        x.tach,
        x.total,
        x.provider,
        x.work,
        x.parts,
        x.labor,
        x.other,
        x.cost,
        r.reason,
        r.entered_by,
        r.recorded,
        r.issue?.description,
        r.issue?.category?.replaceAll("_"," "),
        r.issue?.ss_reporter,
        r.issue?.reported_at,
      ];
      return { r, e, x, tags, name, cells };
    });
  const groups = [
    "All",
    "Discrepancies",
    "Logbook",
    "Other",
    "Airframe",
    "Engine",
    ...["Left engine","Right engine"].filter(t=>aircraft.ss_config?.values?.engines==="2"||allItems.some(i=>i.tags.includes(t))),
    "Propellers",
    "Avionics",
    "Inspections",
    "AD",
  ];
  const items=allItems.filter(
      (i) =>
        (year === "All years" || i.x.date?.slice(0, 4) === year) &&
        (group === "All" || i.tags.includes(group) || (group==="Engine" && i.tags.some(t=>/ engine$/i.test(t)))) &&
        i.cells.join(" ").toLowerCase().includes(query.trim().toLowerCase()),
    );
  const total =
    items.reduce((a, i) => a + Math.round(Number(i.x.cost || 0) * 100), 0) /
    100;
  const title =
    aircraft.tail_number + " · Maintenance history · " + group + " · " + year;
  const usage = flights.filter((f) => year === "All years" || f.yr === year);
  const hours = usage.reduce((a, f) => a + Number(f.hours), 0);
  const incomplete =
    usage.some((f) => f.missing > 0) || flights.some((f) => !f.yr);
  const priced = items.filter((i) => i.x.cost != null);
  const rate =
    hours > 0 && !incomplete && priced.length
      ? usd(total / hours)
      : "Unavailable";
  const summary =
    priced.length +
    " of " +
    items.length +
    " priced · " +
    hours.toFixed(2) +
    " logged hours · " +
    rate +
    " per flight hour";
  const breakdown = [...new Set(items.map((i) => i.tags[0]))].map((tag) => {
    const entries = priced.filter((i) => i.tags[0] === tag);
    return (
      tag +
      ": " +
      (entries.length
        ? usd(entries.reduce((a, i) => a + Number(i.x.cost), 0))
        : "No costs entered")
    );
  });

  const columns = [
    "Date",
    "Group",
    "Item",
    "Record",
    "Tach",
    "Airframe time",
    "Provider",
    "Work",
    "Parts",
    "Labor",
    "Other",
    "Total USD",
    "Correction",
    "Entered by",
    "Recorded","Reported issue","Category","Reported by","Reported at",
  ];
  function csv() {
    const escape = (v) => {
      let t = String(v ?? "");
      if (/^\s*[=+@-]/.test(t)) t = "'" + t;
      return '"' + t.replaceAll('"', '""') + '"';
    };
    const data = [
      ["Aircraft", ...columns],
      ...items.map((i) => [aircraft.tail_number, ...i.cells]),
    ]
      .map((row) => row.map(escape).join(","))
      .join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(["\ufeff", data], { type: "text/csv;charset=utf-8" }),
    );
    a.download = aircraft.tail_number + "-history.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  function print() {
    const w = window.open("", "_blank");
    if (!w) return alert("Allow pop-ups to print history.");
    w.document.title = title;
    const add = (tag, t) => {
      const node = w.document.createElement(tag);
      node.textContent = t;
      w.document.body.append(node);
    };
    add(
      "style",
      "body{font:12pt system-ui}p{break-inside:avoid;border-top:1px solid #aaa;padding-top:10px;white-space:pre-wrap;overflow-wrap:anywhere}",
    );
    add("h2", title);
    add("p", [summary, ...breakdown].join("\n"));
    add("b", items.length + " records · Recorded costs " + usd(total));
    items.forEach((i) =>
      add(
        "p",
        i.cells
          .map((v, k) => (v != null && v !== "" ? columns[k] + ": " + v : ""))
          .filter(Boolean)
          .join("   ·   "),
      ),
    );
    w.focus();
    w.print();
  }
  return (
    <section>
      <h3 id="mxLedgerTitle">{title}</h3>
      {editing ? (
        <OneOff
          key={editing.event_key || "new"}
          {...{ aircraft, book, refresh }}
          row={editing}
          cancel={() => D(null)}
        />
      ) : (
        <button type="button" className="primary-button" onClick={() => D({})}>
          + Add logbook entry
        </button>
      )}
      <label style={{ display: "block", marginTop: 16 }}>
        Reporting year
        <select
          className="input"
          value={year}
          onChange={(e) => Y(e.target.value)}
        >
          {["All years", ...years].map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
      </label>
      <div className="mpbar">
        {groups.map((g) => (
          <button
            type="button"
            key={g}
            className="secondary-button"
            aria-pressed={group === g}
            onClick={() => G(g)}
          >
            {g}
          </button>
        ))}
      </div>
      <input
        type="search"
        className="input"
        aria-label="Search maintenance history"
        placeholder="Search item, date, mechanic or work…"
        value={query}
        onChange={(e) => Q(e.target.value)}
      />
      <div className="mpgroup" style={{ marginTop: 16 }}>
        <b>
          {items.length} records ·{" "}
          {priced.length ? usd(total) : "No costs entered"}
        </b>
        <p>{summary}</p>
        <small>
          Filtered costs divided by all logged flight hours for this aircraft
          and period.{" "}
          {incomplete ? "Some flight dates or hours are missing." : ""}
        </small>
        {breakdown.map((t) => (
          <div key={t}>{t}</div>
        ))}
      </div>
      <small>
        Latest version of each entry. Costs exclude blank amounts. Exports
        include the filtered records.
      </small>
      <div className="mpbar">
        <button
          className="secondary-button"
          type="button"
          disabled={!items.length}
          onClick={print}
        >
          Print / Save PDF
        </button>
        <button
          className="secondary-button"
          type="button"
          disabled={!items.length}
          onClick={csv}
        >
          Excel CSV
        </button>
      </div>
      {!items.length && <p>No matching history.</p>}
      {items.map(({ r, e, x, name, tags }) => (
        <article
          className="mpentry"
          style={{ overflowWrap: "anywhere" }}
          key={r.event_key + ":" + r.root}
        >
          <small>
            {x.date || "Date unknown"} · {tags.join(" / ")} · {r.kind}
          </small>
          <b>{name}</b>
          <small>
            {[
              x.tach != null && "Tach " + x.tach,
              x.total != null && "Airframe " + x.total,
              x.provider,
              x.cost != null && usd(x.cost),
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
          {r.issue&&<small>{r.issue.category?.replaceAll("_"," ")} · {r.issue.description}</small>}
          <p>{x.work}</p>
          {r.issue&&<small>Closed by {r.entered_by||"Unknown"} · See Discrepancies → Closed discrepancies for files.</small>}
          {r.reason && <small>Correction: {r.reason}</small>}
          {x.area && (
            <Versions
              aircraft={aircraft}
              row={r}
              disabled={!!editing}
              edit={() => {
                D(r);
                document.getElementById("mxLedgerTitle")?.scrollIntoView();
              }}
            />
          )}
          {e?.status === "active" && (
            <button
              type="button"
              className="secondary-button"
              onClick={() => inspect(e.id)}
            >
              Item details &amp; files
            </button>
          )}
        </article>
      ))}
    </section>
  );
}

function manual(aircraft, op, payload) {
  return read(db.rpc("mx_oneoff", { aid: String(aircraft.id), op, payload }));
}
function OneOff({ aircraft, book, row, cancel, refresh }) {
  const [id] = useState(() => row.event_key?.slice(7) || crypto.randomUUID());
  const [busy, B] = useState(false),
    [err, M] = useState("");
  const x = row.entry || {};
  const [amount, A] = useState(Number(x.cost || 0));
  async function save(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    B(true);
    M("");
    try {
      const files = f.getAll("docs").filter((file) => file.name);
      if (files.length > 8 || files.reduce((n, f) => n + f.size, 0) > 12582912)
        throw Error("Choose up to 8 files totaling 12 MB or less.");
      f.delete("docs");
      await manual(aircraft, row.entry ? "correct" : "add", {
        ...Object.fromEntries(f),
        id,
        version: row.seq,
        verified: true,
        files: await Promise.all(files.map(attachment)),
      });
      cancel();
      refresh();
    } catch (error) {
      M(error.message);
      B(false);
    }
  }
  return (
    <form
      className="mpgroup"
      onSubmit={save}
      onChange={(e) => {
        const f = new FormData(e.currentTarget);
        A(
          ["parts", "labor", "other"].reduce(
            (n, k) => n + Math.round(Number(f.get(k)) * 100),
            0,
          ) / 100,
        );
      }}
    >
      <fieldset disabled={busy} style={{ border: 0, minWidth: 0 }}>
        <h3>
          {row.entry ? "Correct entry" : "Add logbook entry"} ·{" "}
          {aircraft.tail_number}
        </h3>
        <small>
          For one-time work or historical records. This does not change aircraft
          meters or reset any scheduled item. Enter each expense only once.
        </small>
        <div className="form-grid">
          <label>
            Date performed
            <input
              className="input"
              required
              name="date"
              type="date"
              defaultValue={x.date}
            />
          </label>
          <label>
            Component
            <select
              className="input"
              name="area"
              defaultValue={x.area || ""}
              required
            >
              <option value="">Choose component</option>
              {[
                "Airframe",
                "Left engine",
                "Right engine",
                "Propellers",
                "Avionics",
                "Other",
              ].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Item
            <input
              className="input"
              required
              name="item"
              defaultValue={x.item}
              placeholder="e.g. Tire replacement"
            />
          </label>
          <label>
            Mechanic or shop
            <input
              className="input"
              name="provider"
              list="oneProviders"
              defaultValue={x.provider}
            />
          </label>
          <datalist id="oneProviders">
            {book.providers.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </datalist>
          {["tach", "total", "parts", "labor", "other"].map((k, i) => (
            <label key={k}>
              {
                [
                  "Tach",
                  "Airframe total time",
                  "Parts ($)",
                  "Labor ($)",
                  "Other ($)",
                ][i]
              }
              <input
                className="input"
                name={k}
                type="number"
                min="0"
                step={i < 2 ? "any" : "0.01"}
                defaultValue={x[k] ?? ""}
              />
            </label>
          ))}
        </div>
        <p>Total · {usd(amount)}</p>
        <label>
          Work performed and notes
          <textarea
            className="input"
            name="work"
            required
            defaultValue={x.work}
          />
        </label>
        {row.entry && (
          <label>
            Reason for correction
            <input className="input" required name="reason" />
          </label>
        )}
        <label>
          Photos or invoices · PDF, JPEG or PNG · 8 files, 12 MB total
          <input
            className="input"
            type="file"
            multiple
            name="docs"
            accept="application/pdf,image/jpeg,image/png"
          />
        </label>
        <small>Earlier attachments remain under Versions &amp; files.</small>
        <label>
          <input type="checkbox" required /> I checked this entry against the
          work record.
        </label>
        {err && <p role="alert">{err}</p>}
        <div className="mpbar">
          <button className="primary-button">
            {busy
              ? "Saving…"
              : row.entry
                ? "Save correction"
                : "Save logbook entry"}
          </button>
          <button type="button" className="secondary-button" onClick={cancel}>
            Cancel
          </button>
        </div>
      </fieldset>
    </form>
  );
}
function Versions({ aircraft, row, edit, disabled }) {
  const [versions, V] = useState([]),
    [error, M] = useState("");
  const id = row.event_key.slice(7);
  async function download(seq) {
    try {
      const files = await manual(aircraft, "files", { id, seq });
      for (const f of files) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(
          new Blob([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], {
            type: "application/octet-stream",
          }),
        );
        a.download = f.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      }
    } catch (e) {
      M(e.message);
    }
  }
  return (
    <>
      <button
        type="button"
        className="secondary-button"
        disabled={disabled}
        onClick={edit}
      >
        Correct entry
      </button>
      <details
        onToggle={(e) => {
          if (e.currentTarget.open)
            manual(aircraft, "versions", { id })
              .then(V)
              .catch((e) => M(e.message));
        }}
      >
        <summary>Versions &amp; files</summary>
        {error && <p role="alert">{error}</p>}
        {versions.map(({ seq, entry, at, by, reason, files }) => (
          <div className="mpentry" key={seq}>
            <b>
              {seq === row.seq ? "Current" : "Earlier"} · {by} ·{" "}
              {new Date(at).toLocaleString()}
            </b>
            <p>
              {Object.entries(entry)
                .filter(([, v]) => v != null && v !== "")
                .map(([k, v]) => cap(k) + ": " + v)
                .join(" · ")}
            </p>
            {reason && <small>{reason}</small>}
            {files > 0 && (
              <button
                className="secondary-button"
                type="button"
                onClick={() => download(seq)}
              >
                Download files ({files})
              </button>
            )}
          </div>
        ))}
      </details>
    </>
  );
}
const identity = (c) => [c.position, c.make, c.model, c.serial_number];
function projection(d, a) {
  const num = (k) => (d[k] == null || d[k] === "" ? null : Number(d[k]));
  const raw = a[d.basis],
    meter = raw == null || raw === "" ? null : Number(raw);
  const manual = d.basis === "manual",
    delta = manual
      ? 0
      : meter == null || num("meter") == null
        ? null
        : meter - num("meter");
  const hours =
    num("hours") == null || delta == null || delta < 0
      ? null
      : num("hours") + delta;
  const left =
    hours != null && num("limit") > 0
      ? Math.round((num("limit") - hours) * 100) / 100
      : null;
  const end =
    d.overhaul && num("months") ? due(d.overhaul, num("months"), false) : null;
  const now = new Date(),
    today = new Date(+now - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
  const days = end ? day(end) - day(today) : null;
  const rate =
    num("cost") != null && num("limit") > 0 ? num("cost") / num("limit") : null;
  return {
    hours,
    left,
    end,
    days,
    rate,
    manual,
    hit: (left != null && left <= 0) || (days != null && days <= 0),
  };
}
function Lifecycle({ initialUnit, aircraft, parts, rows, book, setup, openSetup }) {
  const [records, R] = useState(null),
    [err, M] = useState(""),
    [busy, B] = useState(false),
    [edit, E] = useState(initialUnit && parts.some(c=>c.id===initialUnit)?initialUnit+":unit":null);
  useEffect(()=>{
    if(records && edit) document.getElementById("life-"+edit)?.scrollIntoView({block:"start"});
  },[edit,!!records]);
  async function load(payload = null) {
    B(true);
    M("");
    try {
      const data = await read(
        db.rpc("mx_lifecycle", { aid: String(aircraft.id), payload }),
      );
      R(data);
      if(payload) E(null);
    } catch (e) {
      M(e.message);
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    load();
  }, [aircraft.id]);
  const units = parts.flatMap((c) => {
    const slots = ["unit"];
    if (
      c.component_type === "engine" &&
      (setup["mag_" + c.id] ||
        rows.some(
          (p) => p.component_id === c.id && /^m0:mag-/.test(p.plan_code),
        ) ||
        records?.some(
          (r) => r.component_key === String(c.id) && r.slot !== "unit",
        ))
    )
      slots.push("left", "right");
    return slots.map((slot) => {
      const mag = slot !== "unit",
        key = c.id + ":" + slot;
      const versions = (records || []).filter(
        (r) => r.component_key === String(c.id) && r.slot === slot,
      );
      const last = versions[0],
        changed =
          last &&
          JSON.stringify(last.details.identity) !== JSON.stringify(identity(c));
      const d = changed ? {} : last?.details || {};
      const label = [
        cap(c.position||""),
        cap(c.component_type),
        c.model,
        mag ? cap(slot) + " magneto" : "",
      ]
        .filter(Boolean)
        .join(" · ");
      const ids = rows
        .filter(
          (p) =>
            p.component_id === c.id &&
            p.event_id &&
            (mag
              ? p.plan_code?.startsWith("m0:mag-" + slot + ":")
              : !/^m0:mag/.test(p.plan_code)),
        )
        .map((p) => String(p.event_id));
      const logs = book?.rows.filter((r) => ids.includes(r.event_key)) || [];
      return {
        c,
        slot,
        key,
        versions,
        last,
        changed,
        d,
        label,
        logs,
        mag,
        ...projection(d, aircraft),
      };
    });
  });
  const priced = units.filter((u) => u.rate != null);
  return (
    <section>
      <h3>Components · {aircraft.tail_number}</h3>
      <small>
        Planning estimates only. Calendar limits may occur earlier. Enter verified intervals for each unit. These
        targets do not change the maintenance schedule or aircraft meters.
      </small>
      {err && (
        <p role="alert">
          {err}{" "}
          {!records && (
            <button type="button" onClick={() => load()}>
              Retry
            </button>
          )}
        </p>
      )}
      {!records ? (
        busy && "Loading components…"
      ) : (
        <>
          <div className="mpgroup">
            <b>
              Hourly reserve ·{" "}
              {priced.length
                ? usd(priced.reduce((n, u) => n + u.rate, 0)) + "/hr"
                : "Not configured"}
            </b>
            <small>
              {priced.length} of {units.length} units included · Estimated cost
              ÷ target hours. Assumes one unit hour per flight hour. Calendar
              limits may occur earlier. Exclude costs already covered by another
              unit.
            </small>
          </div>
          <div className="mpbar">
            <button
              type="button"
              className="secondary-button"
              disabled={!!edit}
              onClick={openSetup}
            >
              Add or edit installed equipment
            </button>
          </div>
          {!parts.length && <p>Add installed equipment to start tracking.</p>}
          {units.map(
            ({
              c,
              slot,
              key,
              versions,
              last,
              changed,
              d,
              label,
              logs,
              mag,
              hours,
              left,
              end,
              days,
              rate,
              manual,
              hit,
            }) => (
              <article
                key={key} id={"life-"+key}
                className="mpgroup"
                style={{ marginBottom: 12, overflowWrap: "anywhere" }}
              >
                <b>{label}</b>
                <small>
                  {mag ? d.make : c.make} · S/N{" "}
                  {(mag ? d.serial : c.serial_number) || "unknown"} · Installed{" "}
                  {d.installed || "unknown"}
                </small>
                {changed && (
                  <p>
                    Equipment identity changed. Verify prior snapshots before
                    entering a new baseline.
                  </p>
                )}
                {hit && (
                  <strong style={{ color: "#ffc084" }}>
                    Planning target reached
                  </strong>
                )}
                <div className="form-grid">
                  <div>
                    <small>Time since overhaul</small>
                    {hours == null ? "Unknown" : hours.toFixed(1) + " h"}
                    <small>
                      {manual
                        ? "As of " + (d.asof || "unknown")
                        : d.basis === "current_tach"
                          ? "Aircraft tach"
                          : d.basis === "total_time"
                            ? "Airframe time"
                            : "Baseline needed"}
                    </small>
                  </div>
                  <div>
                    <small>Hour target · {d.limit || "—"}</small>
                    {left == null
                      ? "Unknown"
                      : Math.abs(left) + (left < 0 ? " h past" : " h left")}
                    {manual && left != null && <small>At baseline date</small>}
                  </div>
                  <div>
                    <small>Calendar target</small>
                    {end || "Unknown"}
                    {days != null && (
                      <small>
                        {Math.abs(days)} days {days < 0 ? "past" : "left"}
                      </small>
                    )}
                  </div>
                  <div>
                    <small>Estimated cost · {d.cost ? usd(d.cost) : "—"}</small>
                    {rate == null ? "Reserve unknown" : usd(rate) + "/hr"}
                  </div>
                </div>
                {!mag&&["engine","propeller"].includes(c.component_type)&&!changed&&<TboBar left={left} limit={d.limit} manual={manual}/>}
                {d.hours && hours == null && (
                  <p>
                    Check the selected meter and baseline. No hours estimated.
                  </p>
                )}
                {d.notes && <p>{d.notes}</p>}
                {edit === key ? (
                  <LifeForm
                    error={err}
                    {...{ d, mag, aircraft, busy }}
                    cancel={() => E(null)}
                    save={(details) =>
                      load({
                        component: c.id,
                        slot,
                        rev: last?.rev || 0,
                        identity: identity(c),
                        details,
                      })
                    }
                  />
                ) : (
                  <button
                    type="button"
                    disabled={!!edit}
                    className="secondary-button"
                    onClick={() => {
                      E(key);
                      M("");
                    }}
                  >
                    {d.basis ? "Edit hours, TBO & cost" : "Set hours, TBO & cost"}
                  </button>
                )}
                <details>
                  <summary>
                    Linked service history ·{" "}
                    {book ? logs.length : "Unavailable"}
                  </summary>
                  <small>
                    Scheduled records linked to this equipment position. Verify
                    serial numbers for earlier installations. One-time entries
                    remain in Maintenance history.
                  </small>
                  {logs.map((r) => (
                    <p key={r.event_key + ":" + r.root}>
                      {r.entry.date || "Undated"} · {r.title} · Tach{" "}
                      {r.entry.tach ?? "—"} {r.entry.work}
                    </p>
                  ))}
                </details>
                {!!versions.length && (
                  <details>
                    <summary>Saved snapshots · {versions.length}</summary>
                    {versions.map((v) => (
                      <p key={v.rev}>
                        {new Date(v.recorded).toLocaleString()} ·{" "}
                        {Object.entries(v.details)
                          .filter(([, val]) => val)
                          .map(([k, val]) => k + ": " + val)
                          .join(" · ")}
                      </p>
                    ))}
                  </details>
                )}
              </article>
            ),
          )}
        </>
      )}
    </section>
  );
}
function LifeForm({ d, mag, aircraft, busy, cancel, save, error }) {
  const [basis, S] = useState(d.basis || "manual");
  const baseline=useMeter(d,aircraft,basis);
  function field(k, label, type = "number") {
    return (
      <label key={k}>
        {label}
        <input
          className="input"
          name={k}
          type={type}
          min={
            type === "number"
              ? k === "months"
                ? 1
                : k === "limit"
                  ? 0.01
                  : 0
              : undefined
          }
          step={type === "number" ? (k === "months" ? 1 : 0.01) : undefined}
          defaultValue={d[k] ?? ""} {...(k==="asof"?baseline.date:{})}
        />
      </label>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(Object.fromEntries(new FormData(e.currentTarget)));
      }}
    >
      <h4>Hours, TBO &amp; cost</h4>
      <p>
        Leave unknown values blank. Use the meter reading from the same date as
        the recorded hours since overhaul.
      </p>
      <div className="form-grid">
        {mag && field("make", "Magneto make / model", "text")}
        {mag && field("serial", "Magneto serial", "text")}
        {field("installed", "Installation date", "date")}
        {field("overhaul", "Overhaul or new date", "date")}
        {field("asof", "Baseline date", "date")}
        {field("hours", "Hours since overhaul at baseline")}
        <label>
          Time basis
          <select
            className="input"
            name="basis"
            value={basis}
            onChange={(e) => S(e.target.value)}
          >
            <option value="manual">Manual snapshot</option>
            <option value="current_tach">Aircraft tach</option>
            <option value="total_time">Airframe total time</option>
          </select>
        </label>
        {basis !== "manual" && (
          <label key={basis}>
            {baseline.label}
            <input
              name="meter"
              type="number"
              step="any"
              min="0"
              className="input"
              {...baseline.input}
            />
          </label>
        )}
        {field("limit", "Target hours since overhaul")}
        {field("months", "Months from overhaul or new")}
        {field("cost", "Estimated overhaul / replacement ($)")}
      </div>
      <small>
        Automatic estimates add the selected meter change to baseline hours. Use
        manual mode if the meter changed or does not track this unit.
      </small>
      <label>
        Reference and notes
        <textarea name="notes" className="input" defaultValue={d.notes} />
      </label>
      <label>
        <input type="checkbox" required /> I verified the component, time basis
        and entered targets.
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="mpbar">
        <button disabled={busy} className="primary-button">
          Save hours & targets
        </button>
        <button
          disabled={busy}
          type="button"
          className="secondary-button"
          onClick={cancel}
        >
          {d.basis?"Cancel":"Finish later"}
        </button>
      </div>
    </form>
  );
}

function engineRow(c,records,plane){
 const last=records.find(r=>r.component_key===String(c.id)&&r.slot==="unit");
 const changed=last&&JSON.stringify(last.details.identity)!==JSON.stringify(identity(c));
 const d=changed?{}:last?.details||{};
 const p=projection(d,plane);
 const known=!!d.asof&&Number.isFinite(p.hours)&&p.hours>=0;
 const gaps=[!c.serial_number&&"serial",!known&&"baseline",!(Number(d.limit)>0)&&"TBO target"].filter(Boolean);
 return {c,d,last,changed,known,gaps,...p};
}
function TboBar({left,limit,manual}){
 if(!Number.isFinite(left)||!(Number(limit)>0))return null;
 const pct=Math.max(0,Math.min(100,100*left/Number(limit)));
 const color=left<=0?"#ff7777":pct<10?"#ffac60":pct<=25?"#ffdb62":"#52deb1";
 return <div style={{marginBlock:12}}>
   <small style={{color}}>{pct.toFixed(1)}% TBO remaining{manual?" at baseline":""}</small>
   <div aria-hidden="true" style={{height:7,background:left<=0?"#962f40":"#314966",borderRadius:8,overflow:"hidden",marginTop:5}}>
     <div style={{width:pct+"%",height:"100%",background:color,borderRadius:8}}/>
   </div>
 </div>
}
export function EngineReadings({plane,report}){
 const [result,set]=useState(null),[edit,choose]=useState(null),[busy,lock]=useState(false),[error,warn]=useState("");
 useEffect(()=>{
   let live=true;
   Promise.all([
     read(db.from("aircraft_components").select("*").eq("aircraft_id",plane.id).in("component_type",["engine","propeller"])),
     read(db.rpc("mx_lifecycle",{aid:String(plane.id),payload:null}))
   ]).then(([parts,records])=>{if(live)set({parts,records:records||[]})}).catch(()=>{if(live)set({failed:true})});
   return ()=>{live=false};
 },[plane.id]);
 const rows=[...(result?.parts||[])].sort((a,b)=>a.component_type.localeCompare(b.component_type)||(a.position||"").localeCompare(b.position||"")).map(c=>engineRow(c,result.records,plane));
 const gaps=rows.filter(r=>r.gaps.length).map(r=>(r.c.position||"")+" "+r.c.component_type+": "+r.gaps.join(", "));
 const note=!result?"Checking components":result.failed?"Component records unavailable":!rows.length?"No components recorded":!rows.some(r=>r.c.component_type==="engine")?"No engine recorded":gaps.length?"Incomplete · "+gaps.join(" · "):"";
 useEffect(()=>{report?.(note)},[note,report]);
 if(!rows.length)return <p>{note}</p>;
 async function save(ev,r){
   ev.preventDefault();
   const f=Object.fromEntries(new FormData(ev.currentTarget));
   const {c,last,d}=r;
   if(f.basis!=="manual"&&(plane[f.basis]==null||plane[f.basis]===""||!Number.isFinite(+plane[f.basis])||+f.meter>+plane[f.basis]))return warn("Check the aircraft meter and baseline.");
   if((d.overhaul&&d.overhaul>f.asof)||(d.installed&&d.installed>f.asof))return warn("Baseline predates installation or overhaul. Check Components.");
   const details={};
   for(const k of ["installed","overhaul","months","cost","notes"])details[k]=d[k]??"";
   Object.assign(details,f);
   lock(true);warn("");
   try{
     const records=await read(db.rpc("mx_lifecycle",{aid:String(plane.id),payload:{component:c.id,slot:"unit",rev:last?.rev||0,identity:identity(c),details}}));
     if(!Array.isArray(records))throw Error();
     set({...result,records});choose(null);
   }catch{warn("Could not confirm save. Refresh and check Components before retrying.")}
   finally{lock(false)}
 }
 return <>{rows.map(r=>{
  const {c,d,hours,left,manual,known,changed}=r;
  const prop=c.component_type==="propeller";
  return <article key={c.id} style={{marginTop:16,borderTop:"1px solid #ffffff22",paddingTop:14}}>
    <div className="so-line"><b style={{textTransform:"capitalize"}}>{cap(c.position||"")} {prop?"Propeller":"Engine"} · {c.model}</b>
    <small>S/N {c.serial_number||"not entered"}</small></div>
    <div className="so-line" style={{margin:"12px 0"}}>
      <div><small>{prop?"TSO":"SMOH"}</small><b>{known?hours.toFixed(1)+" h":"Unknown"}</b></div>
      <div><small>TBO target</small><b>{+d.limit>0?d.limit+" h":"Not set"}</b></div>
      <div><small>{manual?"Remaining at baseline":"Hours to TBO"}</small><b style={{color:known&&left!=null&&left<=0?"#ff8989":undefined}}>{known&&Number.isFinite(left)?Math.abs(left).toFixed(1)+(left<0?" h over":" h"):"—"}</b></div>
    </div>
    {known&&<TboBar left={left} limit={d.limit} manual={manual}/>}
    {known&&manual&&<small>{manual?"Manual snapshot":"Meter estimate · baseline"} · {new Date(d.asof+"T00:00:00Z").toLocaleDateString("en-US",{timeZone:"UTC",month:"short",day:"numeric",year:"numeric"})}</small>}
    {changed?<p>Component identity changed. Verify the installation under Maintenance → Components.</p>:prop?(known?null:<small>Set baseline in Maintenance → Components.</small>):edit===c.id?
     <Baseline {...{r,plane,busy,error}} save={save} cancel={()=>choose(null)}/>:
     <button type="button" disabled={!!edit} onClick={()=>{choose(c.id);warn("")}}>{known?"Edit":"Set"} {cap(c.position||"")} baseline</button>}
   </article>
 })}</>;
}
function useMeter(d,plane,basis){
 const now=new Date(), today=new Date(+now-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
 const [date,setDate]=useState(d.asof||"");
 const [values,setValues]=useState(()=>d.meter!=null&&d.meter!==""?{[d.basis]:d.meter}:{});
 const value=values[basis]??(date===today&&basis==="current_tach"?plane.current_tach??"":"");
 return {date:{onChange:e=>{setDate(e.target.value);setValues(e.target.value===d.asof&&d.meter!=null?{[d.basis]:d.meter}:{});}},
 label:basis==="current_tach"?"Aircraft tach at baseline":"Airframe total time at baseline",
 input:{value,onChange:e=>setValues({...values,[basis]:e.target.value})}};
}
function Baseline({r,plane,busy,error,save,cancel}){
 const {d}=r;
 const [basis,setBasis]=useState(d.basis||"manual");
 const now=new Date(),today=new Date(+now-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
 const baseline=useMeter(d,plane,basis);
 function field(name,label,type="number"){
  return <label style={{display:"block",marginTop:10}} key={name+basis.slice(0,name==="meter"?20:0)}>{label}
   <input className="input" style={{width:"100%",boxSizing:"border-box"}} name={name} type={type} required={name!=="limit"} min={type==="number"?name==="limit"?0.01:0:undefined} max={type==="date"?today:undefined} step={type==="number"?"any":undefined} {...(name==="meter"?baseline.input:{defaultValue:d[name]??"",...(name==="asof"?baseline.date:{})})}/></label>
 }
 return <form onSubmit={ev=>save(ev,r)}>
  <fieldset disabled={busy} style={{padding:0,border:0,minWidth:0}}>
   <p>Use one verified logbook entry for this engine. Keep manual mode if the meter changed or does not track this engine.</p>
   {field("asof","Logbook date","date")}{field("hours","SMOH on that date")}
   <label>Update hours using<select className="input" name="basis" value={basis} onChange={e=>setBasis(e.target.value)}>
    <option value="manual">Manual snapshot</option><option value="current_tach">Aircraft tach</option><option value="total_time">Airframe total time</option>
   </select></label>
   {basis!=="manual"&&field("meter",baseline.label)}
   {field("limit","Verified TBO target (hours, optional)")}
   <label><input required type="checkbox"/> I verified the engine, hours, basis and any target entered.</label>
   {error&&<p role="alert">{error}</p>}
   <div className="so-actions"><button>Save baseline</button><button type="button" onClick={cancel}>Cancel</button></div>
  </fieldset>
 </form>
}

function IssuePanel({aircraft,company,issues,refreshIssues}){
 const [closed,setClosed]=useState(null), [version,reset]=useState(0),
 [editing,edit]=useState(null), [busy,lock]=useState(false), [error,warn]=useState("");
 const scope=q=>q.eq("aircraft_id",aircraft.id).eq("company_id",company.id);
 const table=()=>db.from("aircraft_discrepancies");
 const ground=r=>r.is_grounding||r.severity==="red";
 const date=v=>v?new Date(v).toLocaleDateString():"Date unavailable";
 useEffect(()=>{
   let live=true;
   loadClosed(scope,table,()=>live).then(rows=>{if(live)setClosed(rows)}).catch(e=>{if(live)warn(e.message)});
   return ()=>{live=false};
 },[version,aircraft.id,company.id]);
 async function resolve(e,r){
   e.preventDefault();
   if(busy)return;
   const f=new FormData(e.currentTarget);
   lock(true);warn("");
   try{
     const action=f.get("action").trim();
     if(!action)throw Error("Enter corrective action.");
     const docs=f.getAll("docs").filter(x=>x.name);
     if(docs.length>8||docs.reduce((n,x)=>n+x.size,0)>12582912)throw Error("Maximum 8 files and 12 MB total.");
     const ss_evidence=await Promise.all(docs.map(attachment));
     const ss_resolution={action,shop:f.get("shop").trim(),cost:f.get("cost")||null,files:docs.map(x=>x.name)};
     const {error,data}=await scope(table().update({status:"closed",ss_resolution,ss_evidence}))
        .eq("id",r.id).eq("status","open").select("id").single();
     if(error||!data)throw Error("Closure could not be confirmed. Refresh and check history before retrying.");
     edit(null);setClosed(null);reset(n=>n+1);refreshIssues();
   }catch(ex){warn(ex.message)}finally{lock(false)}
 }
 async function download(id,index){
   try{
     const row=await read(scope(table().select("ss_evidence")).eq("id",id).single());
     const file=row.ss_evidence[index];
     if(!["image/jpeg","image/png","application/pdf"].includes(file.type))throw Error();
     const a=document.createElement("a");
     a.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(file.data),c=>c.charCodeAt(0))],{type:file.type}));
     a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
   }catch{warn("Could not download this file.")}
 }
 function card(r,done){
   const d=r.ss_resolution;
   return <article className="card" key={r.id} style={{overflowWrap:"anywhere"}}>
     <b style={{color:done?"#becde3":ground(r)?"#ff9393":"#fadc82"}}>{done?"Closed · ":""}{ground(r)?"Grounding":"Non-grounding"}</b>
     <h3>{r.title||"Discrepancy"}</h3>
     <small>{r.category} · Reported {date(r.reported_at)} · {r.ss_reporter||"Reporter not recorded"}</small>
     <p style={{whiteSpace:"pre-wrap"}}>{r.description}</p>
     {done?<><b>Closed {date(r.resolved_at)} {d?.by}</b>
       <p>{d?.action||"No corrective action recorded"}</p>
       {d?.shop} {d?.cost!=null&&" · $"+Number(d.cost).toFixed(2)}
       {d?.files?.map((name,i)=><button type="button" className="secondary-button" key={i} onClick={()=>download(r.id,i)}>Download {name}</button>)}
     </>:editing===r.id?<form onSubmit={e=>resolve(e,r)}>
       <label>Corrective action<textarea required className="input textarea" name="action"/></label>
       <div className="form-grid">
       <label>Mechanic or shop (optional)<input className="input" name="shop"/></label>
       <label>Total cost (USD, optional)<input className="input" type="number" name="cost" min="0" step="0.01"/></label>
       </div>
       <label>Supporting documents (PDF, JPEG, PNG · 12 MB total)<input className="input" type="file" name="docs" multiple accept="application/pdf,image/png,image/jpeg"/></label>
       {ground(r)&&<label><input type="checkbox" required/> I reviewed the corrective action for this grounding discrepancy.</label>}
       <div className="mpbar"><button disabled={busy} className="primary-button">{busy?"Saving…":"Save resolution"}</button>
       <button disabled={busy} type="button" className="secondary-button" onClick={()=>edit(null)}>Cancel</button></div>
     </form>:<button type="button" className="secondary-button" disabled={editing!=null} onClick={()=>edit(r.id)}>Resolve discrepancy</button>}
   </article>
 }
 return <section><h3>Open discrepancies · {aircraft.tail_number}</h3>
 {error&&<p role="alert">{error}</p>}
 {!issues?<button type="button" onClick={refreshIssues}>Reload open records</button>:issues.length?
 [...issues].sort((a,b)=>Number(ground(b))-Number(ground(a))).map(r=>card(r,false)):<p>No open discrepancies.</p>}
 <details><summary>Closed discrepancies · {closed?.length??"—"}</summary>{closed?.map(r=>card(r,true))}</details></section>
}
