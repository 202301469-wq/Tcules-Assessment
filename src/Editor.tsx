import { useEffect, useRef, useState } from "react";
import { X, Trash2, Plus } from "lucide-react";
import {
  api,
  day,
  blank,
  states,
  scopes,
  type Workspace,
  type Task,
  type Person,
} from "./data";
export default function Editor({
  mode,
  data,
  demo,
  close,
  done,
}: {
  mode: Task | "meeting" | "employee";
  data: Workspace;
  demo: boolean;
  close: () => void;
  done: (rows: Task[], person?: Person) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const { me, people } = data,
    admin = me.role === "admin",
    meeting = mode === "meeting",
    employee = mode === "employee";
  const [rows, set] = useState<Task[]>(typeof mode === "string" ? [] : [mode]),
    [review, show] = useState(!meeting),
    [error, warn] = useState(""),
    [busy, lock] = useState(false);
  const [title, name] = useState(""),
    [date, when] = useState(day()),
    [notes, type] = useState(""),
    [file, upload] = useState<File>();
  const available = people.filter((p) => admin || p.team === me.team);
  function patch(id: string, fields: Partial<Task>) {
    set(rows.map((t) => (t.id === id ? { ...t, ...fields } : t)));
  }
  return (
    <dialog
      ref={dialog}
      onCancel={(e) => (busy ? e.preventDefault() : close())}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          warn("");
          lock(true);
          try {
            const form = new FormData(e.currentTarget);
            if (employee) {
              const values = Object.fromEntries(form) as Record<string, string>;
              if (!values.name.trim() || !values.team.trim())
                throw Error("Enter a name and team");
              if (!demo) await api("employees", values);
              await done([], {
                name: values.name.trim(),
                team: values.team.trim(),
                role: "employee",
                id: String(people.length),
              });
            } else if (!review) {
              if (!title.trim() || (!file && !notes.trim()))
                throw Error("Add a title and meeting notes");
              form.set("meeting_date", date);
              form.set("notes", notes);
              if (file) form.set("file", file);
              if (demo)
                form.set("directory", people.map((p) => p.name).join("\n"));
              const drafts: Task[] = await api("extract", form);
              set(
                drafts.map((d) => ({
                  ...blank(me),
                  ...d,
                  owner_id: available.some((p) => p.id === d.owner_id)
                    ? d.owner_id
                    : "",
                })),
              );
              show(true);
              dialog.current?.scrollTo(0, 0);
            } else {
              const tasks = rows.map((t) => ({
                ...t,
                title: t.title.trim(),
                meeting: title.trim(),
                meeting_date: meeting ? date : "",
                source: undefined,
                flags: undefined,
              }));
              if (tasks.some((t) => !t.title || (!t.due && t.hour)))
                throw Error(
                  "Check each title and add a date for any time entered",
                );
              if (!demo)
                await api(
                  "tasks",
                  tasks.map((t) => ({
                    ...t,
                    owner_id: t.owner_id || null,
                    due: t.due || null,
                    hour: t.hour || null,
                    meeting_date: t.meeting_date || null,
                  })),
                );
              await done(tasks);
            }
          } catch (e) {
            warn(String(e));
          } finally {
            lock(false);
          }
        }}
      >
        <div className="line">
          <h2>
            {employee
              ? "Add employee"
              : meeting
                ? review
                  ? "Review tasks"
                  : "New meeting"
                : "Add task"}
          </h2>
          <button
            type="button"
            disabled={busy}
            aria-label="Close"
            onClick={close}
          >
            <X />
          </button>
        </div>
        {employee ? (
          <>
            <label>
              Full name
              <input required name="name" maxLength={80} />
            </label>
            <label>
              Team
              <input required name="team" maxLength={60} list="teams" />
              <datalist id="teams">
                {people.map((p) => (
                  <option key={p.id}>{p.team}</option>
                ))}
              </datalist>
            </label>
            {demo ? (
              <p>Demo employees are for assignment only.</p>
            ) : (
              <>
                <label>
                  Work email
                  <input type="email" name="email" required />
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    name="password"
                    minLength={8}
                    required
                  />
                </label>
              </>
            )}
          </>
        ) : !review ? (
          <>
            {demo && (
              <p>
                Use fictional notes only. Extraction runs on the API server.
              </p>
            )}
            <label>
              Meeting title
              <input
                required
                maxLength={120}
                value={title}
                onChange={(e) => name(e.target.value)}
              />
            </label>
            <label>
              Meeting date (IST)
              <input
                required
                type="date"
                value={date}
                onChange={(e) => when(e.target.value)}
              />
            </label>
            <label>
              Meeting notes
              <textarea
                disabled={!!file}
                rows={7}
                placeholder="Neel will send the proposal by Friday at 5 PM."
                value={notes}
                onChange={(e) => type(e.target.value)}
              />
            </label>
            <label>
              Or upload a PDF, DOCX or TXT file (4 MB max)
              <input
                type="file"
                accept=".pdf,.docx,.txt"
                onChange={(e) => upload(e.target.files?.[0])}
              />
            </label>
            {file && <small>{file.name} replaces pasted text</small>}
          </>
        ) : (
          <>
            {meeting && (
              <p>
                {rows.length
                  ? title + " · Verify each action before assigning."
                  : "No drafts left. Add a task or revise the notes."}
              </p>
            )}
            {rows.map((t) => (
              <section className="draft" key={t.id}>
                {meeting && (
                  <div className="line">
                    <p>{t.source || "Added manually"}</p>
                    <button
                      type="button"
                      aria-label="Remove draft"
                      onClick={() => set(rows.filter((r) => r.id !== t.id))}
                    >
                      <Trash2 />
                    </button>
                  </div>
                )}
                {!!t.flags?.length && (
                  <small className="warn">
                    Extraction notes · {t.flags.join(" · ")}
                  </small>
                )}
                <label>
                  Task title
                  <input
                    required
                    maxLength={300}
                    value={t.title}
                    onChange={(e) => patch(t.id, { title: e.target.value })}
                  />
                </label>
                <div className="fields">
                  <label>
                    Scope
                    <select
                      value={t.scope}
                      onChange={(e) =>
                        patch(t.id, {
                          scope: e.target.value,
                          team: me.team,
                          owner_id: "",
                        })
                      }
                    >
                      {scopes.slice(0, admin ? 3 : 2).map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  {t.scope === "Team" && (
                    <label>
                      Team
                      <select
                        value={t.team}
                        onChange={(e) =>
                          patch(t.id, { team: e.target.value, owner_id: "" })
                        }
                      >
                        {[...new Set(available.map((p) => p.team))].map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    Owner
                    <select
                      required={t.scope === "Individual"}
                      value={t.owner_id}
                      onChange={(e) =>
                        patch(t.id, { owner_id: e.target.value })
                      }
                    >
                      <option value="">
                        {t.scope === "Individual"
                          ? "Choose employee"
                          : "Shared"}
                      </option>
                      {available
                        .filter((p) => t.scope !== "Team" || p.team === t.team)
                        .map((p) => (
                          <option value={p.id} key={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Deadline
                    <input
                      type="date"
                      value={t.due}
                      onChange={(e) => patch(t.id, { due: e.target.value })}
                    />
                  </label>
                  <label>
                    Time (IST)
                    <input
                      type="time"
                      value={t.hour}
                      onChange={(e) => patch(t.id, { hour: e.target.value })}
                    />
                  </label>
                  <label>
                    Status
                    <select
                      value={t.status}
                      onChange={(e) => patch(t.id, { status: e.target.value })}
                    >
                      {states.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                </div>
              </section>
            ))}
            {meeting && (
              <div className="row">
                <button
                  type="button"
                  onClick={() => {
                    show(false);
                    upload(undefined);
                  }}
                >
                  Revise notes
                </button>
                <button type="button" onClick={() => set([...rows, blank(me)])}>
                  <Plus />
                  Add draft
                </button>
              </div>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button
          className="primary"
          disabled={busy || (!employee && review && !rows.length)}
        >
          {busy
            ? "Working…"
            : employee
              ? "Add employee"
              : !meeting
                ? "Create task"
                : review
                  ? "Confirm & assign"
                  : "Extract tasks"}
        </button>
      </form>
    </dialog>
  );
}
