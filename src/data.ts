export const states = ["To-do", "In Progress", "Completed"];
export const scopes = ["Individual", "Team", "Company"];
export type Person = { id: string; name: string; team: string; role: string };
export type Task = {
  id: string;
  title: string;
  owner_id: string;
  scope: string;
  team: string;
  due: string;
  hour: string;
  status: string;
  meeting: string;
  meeting_date: string;
  source?: string;
  flags?: string[];
};
export type Workspace = { me: Person; people: Person[]; tasks: Task[] };
export function day(offset = 0) {
  return new Date(Date.now() + offset * 86400000).toLocaleDateString("sv-SE", {
    timeZone: "Asia/Kolkata",
  });
}
export function display(date: string) {
  return date
    ? new Date(date + "T00:00:00").toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: date.slice(0, 4) === day().slice(0, 4) ? undefined : "numeric",
      })
    : "No date";
}
export function blank(me: Person, status = states[0]): Task {
  return {
    id: crypto.randomUUID(),
    title: "",
    owner_id: me.id,
    scope: "Individual",
    team: me.team,
    due: "",
    hour: "",
    status,
    meeting: "",
    meeting_date: "",
  };
}
export function sample(): Workspace {
  const people = [
    "Neel Gamit",
    "Priya Shah",
    "Rahul Patel",
    "Amit Roy",
    "Maya Chen",
    "Sara Khan",
  ].map((name, i) => ({
    id: String(i),
    name,
    team: [
      "Product",
      "Design",
      "Engineering",
      "Engineering",
      "Product",
      "Design",
    ][i],
    role: i ? "employee" : "admin",
  }));
  const meeting = [
    "Product weekly",
    "Design sync",
    "Engineering standup",
    "Launch planning",
  ];
  const tasks = (
    [
      ["Finalize the onboarding flow", 1, 0, -1, 1, 1],
      ["Prepare Q1 product roadmap", 0, 0, 0, 0, 0],
      ["Review launch checklist", 4, 0, 2, 3, 2],
      ["Update API documentation", 2, 1, 0, 2, 1],
      ["Design empty states for dashboard", 5, 1, 1, 1, 1],
      ["Collect feedback from beta users", 0, 1, 4, 0, 0],
      ["Set up staging environment", 3, 2, -2, 2, 1],
      ["Share release notes with the team", 4, 2, -1, 3, 2],
      ["Audit mobile navigation", 1, 2, -1, 1, 1],
    ] as [string, number, number, number, number, number][]
  ).map(([title, i, s, d, m, k]) => ({
    ...blank(people[i]),
    title,
    status: states[s],
    due: day(d),
    hour: d === 0 ? "17:00" : "",
    meeting: meeting[m],
    meeting_date: day(-3),
    scope: scopes[k],
  }));
  return { people, me: people[0], tasks };
}
export async function api(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
) {
  const token = sessionStorage.getItem("token");
  const form = body instanceof FormData;
  const res = await fetch("/api/" + path, {
    method,
    headers: {
      ...(!form && body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: form ? body : JSON.stringify(body),
  });
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw Error("Cannot reach FastAPI. Check the backend server.");
  const data = await res.json();
  if (!res.ok) {
    if (res.status === 401 && token) {
      sessionStorage.clear();
      location.reload();
    }
    throw Error(
      typeof data.detail === "string"
        ? data.detail
        : "Check all required fields and try again.",
    );
  }
  return data;
}
