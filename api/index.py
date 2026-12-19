import os
from datetime import date
from io import BytesIO
from typing import Literal
from uuid import UUID
from zipfile import ZipFile

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Depends, UploadFile, Form, Body
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, Field, ConfigDict
from docx import Document
from pypdf import PdfReader
from api._extract import extract

load_dotenv()
app = FastAPI()
URL = os.getenv("SUPABASE_URL", "").rstrip("/")
PUBLIC = os.getenv("SUPABASE_PUBLISHABLE_KEY")
SECRET = os.getenv("SUPABASE_SECRET_KEY")
configured = bool(URL and PUBLIC and SECRET)
demo = not any((URL, PUBLIC, SECRET))
bearer = HTTPBearer(auto_error=False)


def request(path, method="GET", token=None, public=False, **options):
    key = PUBLIC if public else SECRET
    headers = {"apikey": key, "Prefer": "return=representation"}
    if token or key.startswith("eyJ"):
        headers["Authorization"] = "Bearer " + (token or key)
    try:
        response = httpx.request(
            method, URL + path, headers=headers, timeout=12, **options
        )
    except httpx.HTTPError:
        raise HTTPException(503, "Database unavailable")
    if response.is_error:
        if public:
            raise HTTPException(401, "Check your credentials or sign in again")
        if path.startswith("/auth"):
            raise HTTPException(400, "Check email, password and existing accounts")
        raise HTTPException(503, "Check database schema and configuration")
    return response.json() if response.content else None


def current(auth: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if demo:
        return None
    if not configured:
        raise HTTPException(503, "Incomplete Supabase configuration")
    if not auth:
        raise HTTPException(401, "Sign in required")
    user = request("/auth/v1/user", token=auth.credentials, public=True)
    rows = request("/rest/v1/employees", params={"id": "eq." + user["id"]})
    if not rows:
        raise HTTPException(
            403, "Ask an administrator to register your employee profile"
        )
    return rows[0]


def employee(me=Depends(current)):
    if not me:
        raise HTTPException(403, "Connect Supabase to access company data")
    return me


@app.get("/api/config")
def config():
    return {"demo": demo, "configured": configured}


class Login(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=8, max_length=256)


@app.post("/api/login")
def login(data: Login):
    if not configured:
        raise HTTPException(503, "Check Supabase settings")
    result = request(
        "/auth/v1/token?grant_type=password",
        "POST",
        public=True,
        json=data.model_dump(),
    )
    return {"token": result["access_token"]}


class Registration(Login):
    name: str = Field(min_length=1, max_length=80)
    team: str = Field(min_length=1, max_length=60)


@app.post("/api/employees")
def register(data: Registration, me=Depends(employee)):
    if me["role"] != "admin":
        raise HTTPException(403, "Admin required")
    if not data.name.strip() or not data.team.strip():
        raise HTTPException(422, "Enter name and team")
    account = request(
        "/auth/v1/admin/users",
        "POST",
        json={"email": data.email, "password": data.password, "email_confirm": True},
    )
    try:
        request(
            "/rest/v1/employees",
            "POST",
            json={
                "id": account["id"],
                "name": data.name.strip(),
                "team": data.team.strip(),
            },
        )
    except HTTPException:
        request("/auth/v1/admin/users/" + account["id"], "DELETE")
        raise
    return {"ok": True}


def visible(t, me):
    return (
        me["role"] == "admin"
        or t["scope"] == "Company"
        or (t["scope"] == "Team" and t["team"] == me["team"])
        or (t["scope"] == "Individual" and t["owner_id"] == me["id"])
    )


@app.get("/api/workspace")
def workspace(me=Depends(employee)):
    people = request("/rest/v1/employees?order=name")
    params = {"order": "created_at.desc"}
    if me["role"] != "admin":
        team = me["team"].replace("\\", "\\\\").replace('"', '\\"')
        params["or"] = (
            f'(scope.eq.Company,and(scope.eq.Team,team.eq."{team}"),and(scope.eq.Individual,owner_id.eq.{me["id"]}))'
        )
    tasks = request("/rest/v1/tasks", params=params)
    return {"me": me, "people": people, "tasks": [t for t in tasks if visible(t, me)]}


Status = Literal["To-do", "In Progress", "Completed"]


class Change(BaseModel):
    status: Status


class Task(Change):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=300)
    owner_id: UUID | None
    scope: Literal["Individual", "Team", "Company"]
    team: str | None = Field(None, max_length=60)
    due: date | None
    hour: str | None = Field(None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    meeting: str | None = Field(None, max_length=120)
    meeting_date: date | None = None


@app.post("/api/tasks")
def save(tasks: list[Task] = Body(min_length=1, max_length=100), me=Depends(employee)):
    directory = {p["id"]: p for p in request("/rest/v1/employees")}
    records = []
    for task in tasks:
        row = task.model_dump(mode="json")
        owner = directory.get(row["owner_id"])
        if (task.scope == "Individual" or task.owner_id) and not owner:
            raise HTTPException(422, "Choose a valid employee")
        if task.hour and not task.due:
            raise HTTPException(422, "Time requires date")
        if task.scope != "Team":
            row["team"] = None
        elif (
            not task.team
            or task.team not in {p["team"] for p in directory.values()}
            or (owner and owner["team"] != task.team)
        ):
            raise HTTPException(422, "Check team and owner")
        if me["role"] != "admin" and (
            task.scope == "Company"
            or (task.scope == "Team" and task.team != me["team"])
            or (owner and owner["team"] != me["team"])
        ):
            raise HTTPException(403, "Assign within your own team")
        records.append(dict(row, creator=me["id"]))
    request("/rest/v1/tasks", "POST", json=records)
    return {"ok": True}


@app.patch("/api/tasks/{task_id}")
def change(task_id: UUID, data: Change, me=Depends(employee)):
    path = "/rest/v1/tasks?id=eq." + str(task_id)
    rows = request(path)
    if not rows or not visible(rows[0], me):
        raise HTTPException(404, "Task not found")
    row = rows[0]
    if (
        me["role"] != "admin"
        and row["owner_id"] != me["id"]
        and not (row["scope"] == "Team" and not row["owner_id"])
    ):
        raise HTTPException(403, "Only the owner or administrator can update this task")
    request(path, "PATCH", json=data.model_dump())
    return {"ok": True}


def read_document(file):
    content = file.file.read(4_000_001)
    if len(content) > 4_000_000:
        raise HTTPException(413, "Maximum file size is 4 MB")
    stream = BytesIO(content)
    try:
        if file.filename.lower().endswith(".pdf"):
            pdf = PdfReader(stream)
            if len(pdf.pages) > 50:
                raise HTTPException(422, "Maximum 50 pages")
            return "\n".join(p.extract_text() for p in pdf.pages)
        if file.filename.lower().endswith(".docx"):
            with ZipFile(stream) as archive:
                if sum(item.file_size for item in archive.infolist()) > 20_000_000:
                    raise HTTPException(413, "Document too large")
            doc = Document(stream)
            lines = [p.text for p in doc.paragraphs]
            lines.extend(
                " ".join(c.text for c in r.cells) for t in doc.tables for r in t.rows
            )
            return "\n".join(lines)
        if file.filename.lower().endswith(".txt"):
            return content.decode("utf-8-sig")
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(422, "Cannot read document. Try pasting plain text.")
    raise HTTPException(422, "Use PDF, DOCX or TXT")


@app.post("/api/extract")
def drafts(
    meeting_date: date = Form(),
    notes: str = Form(""),
    file: UploadFile | None = None,
    directory: str = Form(""),
    me=Depends(current),
):
    text = read_document(file) if file else notes
    if not text.strip():
        raise HTTPException(
            422, "No text found. Paste notes or use a text-based document."
        )
    if len(text) > 50000:
        raise HTTPException(413, "Use up to 50,000 characters")
    people = (
        request("/rest/v1/employees")
        if me
        else [
            {"name": name[:80], "id": str(i)}
            for i, name in enumerate(directory.splitlines()[:100])
            if name.strip()
        ]
    )
    try:
        return extract(text, meeting_date, people)
    except ValueError as e:
        raise HTTPException(422, str(e))
