import { useState, useEffect } from "react";
import {
  PanelsTopLeft,
  Users,
  NotebookText,
  Plus,
  Search,
  CalendarDays,
  FileText,
  MoreHorizontal,
  Layers,
  LogOut,
  CircleDashed,
  CircleDot,
  CircleCheck,
  LayoutGrid,
  List,
  ChevronRight,
  CheckCheck,
  Menu,
  X,
  Building2,
  UserRound,
} from "lucide-react";
import {
  api,
  blank,
  day,
  display,
  sample,
  scopes,
  states,
  type Person,
  type Workspace,
  type Task,
} from "./data";
import Editor from "./Editor";
const pages = ["Task board", "Meetings", "Employees"];
const brand = (
  <div className="brand">
    <i>
      <CheckCheck size={23} />
    </i>
    Actionline
  </div>
);
function Avatar({ p }: { p?: Person }) {
  return p ? (
    <span className={"avatar a" + (p.name.charCodeAt(0) % 6)}>
      {p.name
        .split(" ")
        .slice(0, 2)
        .map((n) => n[0])
        .join("")}
    </span>
  ) : (
    <UserRound />
  );
}
export default function App() {
  const [data, setData] = useState<Workspace>(),
    [demo, setDemo] = useState(false),
    [ready, setReady] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [page, go] = useState(0),
    [mobile, toggle] = useState(false),
    [scope, filter] = useState("All tasks"),
    [query, search] = useState(""),
    [list, setList] = useState(false),
    [meeting, select] = useState("");
  const [editor, open] = useState<Task | "meeting" | "employee" | null>(null);
  function persist(next: Workspace) {
    localStorage.setItem("actionline-demo", JSON.stringify(next));
    setData(next);
  }
  async function reload() {
    setData(await api("workspace"));
  }
  useEffect(() => {
    (async () => {
      try {
        const c = await api("config");
        if (c.demo) {
          setDemo(true);
          setData(
            JSON.parse(localStorage.getItem("actionline-demo") || "null") ||
              sample(),
          );
        } else if (!c.configured)
          throw Error("Complete all three Supabase settings in .env");
        else if (sessionStorage.getItem("token")) await reload();
      } catch (e) {
        setError(String(e));
      } finally {
        setReady(true);
      }
    })();
  }, []);
  if (!data)
    return (
      <main className="login">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const { token } = await api(
                "login",
                Object.fromEntries(new FormData(e.currentTarget)),
              );
              sessionStorage.setItem("token", token);
              await reload();
            } catch (e) {
              setError(String(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {brand}
          <h1>{ready ? "Sign in" : "Opening workspace…"}</h1>
          {ready && (
            <>
              <label>
                Work email
                <input type="email" name="email" required />
              </label>
              <label>
                Password
                <input type="password" name="password" required minLength={8} />
              </label>
              <button className="primary" disabled={busy}>
                Sign in
              </button>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </form>
      </main>
    );
  const { me, people, tasks } = data,
    admin = me.role === "admin";
  const owner = (t: Task) => people.find((p) => p.id === t.owner_id);
  const key = (t: Task) => t.meeting + " · " + display(t.meeting_date);
  const meetings = [...new Set(tasks.filter((t) => t.meeting).map(key))];
  const visible = tasks.filter(
    (t) =>
      (scope === "All tasks" || t.scope === scope) &&
      (!meeting || key(t) === meeting) &&
      [t.title, t.meeting, owner(t)?.name, t.team]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  function navigate(i: number) {
    go(i);
    toggle(false);
    search("");
    select("");
    filter("All tasks");
    setError("");
  }
  async function change(task: Task, status: string) {
    try {
      setBusy(true);
      setError("");
      if (demo)
        persist({
          ...data!,
          tasks: tasks.map((t) => (t.id === task.id ? { ...t, status } : t)),
        });
      else {
        await api("tasks/" + task.id, { status }, "PATCH");
        await reload();
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  function card(t: Task) {
    const p = owner(t),
      can = admin || p?.id === me.id || (!p && t.scope === "Team");
    const Icon =
      t.scope === "Company"
        ? Building2
        : t.scope === "Team"
          ? Users
          : UserRound;
    return (
      <article key={t.id}>
        <div className="line">
          <small>
            <FileText />
            {t.meeting || "Manual task"}
          </small>
          {can && (
            <label className="move" title="Change status">
              <MoreHorizontal />
              <select
                aria-label={"Status for " + t.title}
                disabled={busy}
                value={t.status}
                onChange={(e) => change(t, e.target.value)}
              >
                {states.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        <h3>{t.title}</h3>
        <span className={"pill p" + scopes.indexOf(t.scope)}>
          <Icon />
          {t.scope === "Team" ? t.team : t.scope}
        </span>
        <footer>
          <small>
            <Avatar p={p} />
            {p?.name || "Shared"}
          </small>
          <small
            title={t.due || ""}
            className={
              t.due && t.due < day() && t.status !== states[2] ? "late" : ""
            }
          >
            <CalendarDays />
            {t.due === day() ? "Today" : display(t.due)} {t.hour?.slice(0, 5)}
          </small>
        </footer>
      </article>
    );
  }
  return (
    <div className="shell">
      {mobile && (
        <button
          aria-label="Close navigation"
          className="shade"
          onClick={() => toggle(false)}
        />
      )}
      <aside className={mobile ? "shown" : ""}>
        {brand}
        <b>Workspace</b>
        {pages.map((p, i) => {
          const Icon = [PanelsTopLeft, NotebookText, Users][i];
          return (
            <button
              key={p}
              className={page === i ? "active" : ""}
              onClick={() => navigate(i)}
            >
              <Icon />
              {p}
              {!i && <span>{tasks.length}</span>}
            </button>
          );
        })}
        <div className="spacer" />
        {demo && (
          <section className="demo">
            <strong>
              <Layers /> Demo workspace
            </strong>
            <p>
              Use fictional data only. Notes are processed on the server.
              Changes stay in this browser.
            </p>
            <button
              onClick={() => {
                if (confirm("Replace demo changes with sample data?")) {
                  persist(sample());
                  navigate(0);
                }
              }}
            >
              Reset demo
            </button>
          </section>
        )}
        <div className="profile">
          <Avatar p={me} />
          <div>
            {me.name}
            <small>{admin ? "Administrator" : me.team}</small>
          </div>
          {!demo && (
            <button
              title="Sign out"
              onClick={() => {
                sessionStorage.removeItem("token");
                location.reload();
              }}
            >
              <LogOut />
            </button>
          )}
        </div>
      </aside>
      <main>
        <header>
          <button
            className="hamb"
            aria-label="Navigation"
            onClick={() => toggle(true)}
          >
            <Menu />
          </button>
          <span>Workspace</span>
          <ChevronRight />
          {pages[page]}
          <small>
            <CalendarDays />
            {new Date(day() + "T12:00:00Z").toLocaleDateString("en-US", {
              weekday: "short",
              month: "short",
              day: "numeric",
              year: "numeric",
              timeZone: "Asia/Kolkata",
            })}
          </small>
        </header>
        <div className="body">
          <div className="heading">
            <h1>{pages[page]}</h1>
            <div className="row">
              {!page && (
                <button onClick={() => open(blank(me))}>
                  <Plus />
                  Add task
                </button>
              )}
              {page !== 2 ? (
                <button className="primary" onClick={() => open("meeting")}>
                  <NotebookText />
                  New meeting
                </button>
              ) : (
                admin && (
                  <button className="primary" onClick={() => open("employee")}>
                    <Plus />
                    Add employee
                  </button>
                )
              )}
            </div>
          </div>
          {error && <p role="alert">{error}</p>}
          {page === 0 ? (
            <>
              <div className="tools">
                <div className="tabs">
                  {["All tasks", ...scopes].map((s) => (
                    <button
                      className={scope === s ? "current" : ""}
                      key={s}
                      onClick={() => filter(s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <div className="row">
                  <label className="search">
                    <Search />
                    <input
                      aria-label="Search tasks"
                      placeholder="Search tasks..."
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                  </label>
                  <div className="switch">
                    {[LayoutGrid, List].map((I, i) => (
                      <button
                        key={i}
                        aria-label={i ? "List" : "Board"}
                        className={list === !!i ? "selected" : ""}
                        onClick={() => setList(!!i)}
                      >
                        <I />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              {meeting && (
                <button onClick={() => select("")}>
                  {meeting}
                  <X />
                </button>
              )}
              <div className={list ? "board list" : "board"}>
                {states.map((s, i) => {
                  const Icon = [CircleDashed, CircleDot, CircleCheck][i],
                    group = visible.filter((t) => t.status === s);
                  return (
                    <section className={"lane lane" + i} key={s}>
                      <div className="line">
                        <Icon />
                        {s}
                        <span>{group.length}</span>
                        <button
                          aria-label={"Add " + s}
                          onClick={() => open(blank(me, s))}
                        >
                          <Plus />
                        </button>
                      </div>
                      {group.map(card)}
                      {!group.length && (
                        <p>{query ? "No matching tasks" : "No tasks yet"}</p>
                      )}
                    </section>
                  );
                })}
              </div>
            </>
          ) : page === 1 ? (
            <>
              {meetings.map((m) => (
                <button
                  className="entry"
                  key={m}
                  onClick={() => {
                    navigate(0);
                    select(m);
                  }}
                >
                  <NotebookText />
                  {m}
                  <small>
                    {tasks.filter((t) => key(t) === m).length} tasks
                    <ChevronRight />
                  </small>
                </button>
              ))}
              {!meetings.length && (
                <p>Approved meeting tasks will appear here.</p>
              )}
            </>
          ) : (
            people.map((p) => (
              <div className="entry" key={p.id}>
                <Avatar p={p} />
                {p.name}
                <small>
                  {p.team} · {p.role}
                </small>
              </div>
            ))
          )}
        </div>
      </main>
      {editor && (
        <Editor
          mode={editor}
          data={data}
          demo={demo}
          close={() => open(null)}
          done={async (rows, person) => {
            if (demo)
              persist({
                ...data,
                people: person ? [...people, person] : people,
                tasks: [...rows, ...tasks],
              });
            else await reload();
            open(null);
            navigate(person ? 2 : 0);
          }}
        />
      )}
    </div>
  );
}
