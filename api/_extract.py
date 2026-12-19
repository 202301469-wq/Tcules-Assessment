"""Deterministic English action extraction. All results are drafts."""

import re
from datetime import date, timedelta, datetime
from dateutil.parser import parse
from rapidfuzz.fuzz import ratio

MONTH = r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
DAY = r"\d{1,2}(?:st|nd|rd|th)?"
WEEK = "monday tuesday wednesday thursday friday saturday sunday".split()
DATE = re.compile(
    rf"\b(?:today|tomorrow|tonight|(?:next |this )?(?:{'|'.join(WEEK)})|"
    rf"(?:in|within) \d+ days?|\d{{4}}-\d\d-\d\d|\d{{1,2}}/\d{{1,2}}(?:/\d{{2,4}})?|"
    rf"(?:{DAY} {MONTH}|{MONTH} {DAY})(?:,? \d{{4}})?|next week|asap|eod|the \d+(?:st|nd|rd|th))\b",
    re.I,
)
TIME = re.compile(r"\b(?:\d{1,2}(?::\d\d)?\s?(?:am|pm)|\d{1,2}:\d\d)\b", re.I)
ACTION = re.compile(
    r"\b(?:will(?: be)?|needs? to|has to|have to|must|should|to do|is responsible for|is assigned to|agreed to|decided to|please|(?:is |are |currently )?working on|(?:has |have |was |is )?(?:completed|finished|done|delivered)|in progress|assigned to)\b",
    re.I,
)
VERBS = r"send|share|update|prepare|write|review|fix|follow up|complete|coordinate|finali[sz]e|deploy|schedule|create|build|draft|submit|check|design|finish|test|call|email|organize|publish|implement|investigate|deliver|confirm|book|set up|resolve|contact|plan|add|remove|merge|launch|upload|document|approve|present|track|arrange|collect|discuss|migrate"
IMPERATIVE = re.compile(rf"^(?:{VERBS})\b", re.I)


def deadline(source, base, flags):
    when, clock = DATE.search(source), TIME.search(source)
    due = hour = ""
    if when:
        value = when[0].lower()
        try:
            if value in ("today", "tonight", "tomorrow"):
                d = base + timedelta(days=int(value == "tomorrow"))
            elif value.split()[-1] in WEEK:
                delta = (WEEK.index(value.split()[-1]) - base.weekday()) % 7
                d = base + timedelta(
                    days=delta or (7 if value.startswith("next") else 0)
                )
                if value.startswith("next"):
                    flags.append("Check weekday")
            elif value.endswith((" day", " days")):
                d = base + timedelta(days=int(value.split()[1]))
            else:
                d = parse(
                    value,
                    default=datetime(base.year, base.month, 1),
                    dayfirst="/" in value,
                ).date()
                if d < base and not re.search(r"\d{4}", value) and value.count("/") < 2:
                    d = d.replace(year=d.year + 1)
            due = d.isoformat()
        except (ValueError, OverflowError, AttributeError):
            flags.append("Clarify date")
        if re.search(r"\bbefore\b", source, re.I):
            flags.append("Exclusive cutoff")
        if len(DATE.findall(source)) > 1:
            flags.append("Multiple dates")
    if clock:
        try:
            hour = parse(clock[0], default=datetime(2000, 1, 1)).strftime("%H:%M")
        except ValueError:
            flags.append("Check time")
    if re.search(r"\b(?:morning|evening|afternoon|tonight|eod)\b", source, re.I):
        flags.append("Clarify time")
    if not due:
        flags.append("Missing date")
    return due, hour


def owner_for(source, people, flags):
    hits = []
    for person in people:
        for name in {person["name"], person["name"].split()[0]}:
            match = re.search(r"(?<!\w)" + re.escape(name) + r"(?!\w)", source, re.I)
            if match:
                hits.append((len(name), person["id"], match.span()))
    exact = {
        pid
        for _, pid, (a, b) in hits
        if not any(c <= a and d >= b and size > b - a for size, _, (c, d) in hits)
    }
    if len(exact) == 1:
        return exact.pop()
    if not exact and source.split():
        first = source.split()[0].strip(",:@").lower()
        guesses = [
            p["name"]
            for p in people
            if ratio(first, p["name"].split()[0].lower()) >= 80
        ]
        if guesses:
            flags.append("Possible owner " + ", ".join(guesses))
    flags.append("Multiple matches" if exact else "Missing owner")
    return ""


def extract(notes: str, base: date, people: list):
    rows = []
    for raw in re.split(
        r"[\n;]+|(?<=[.!?])\s+|\s+and\s+(?=[A-Z]\w+ (?:will|must|needs to))", notes
    ):
        source = re.sub(r"^\s*(?:[-*•]+|\d+[.)]|\[[ xX]\])\s*", "", raw).strip()
        if not source or source.endswith("?"):
            continue
        text = re.sub(
            r"^(?:action(?: item)?|task|todo)\s*:\s*", "", source, flags=re.I
        ).rstrip(".!")
        if re.search(
            r"\b(?:will not|won't|don't|should not|must not|no need to|might|could consider|cancelled)\b",
            text,
            re.I,
        ):
            continue
        marker = ACTION.search(text)
        subject = re.split(r"\s+(?:to|with|for)\s+", text, flags=re.I)[0]
        title = text
        status = "To-do"
        if marker:
            before, after = (
                text[: marker.start()].strip(),
                text[marker.end() :].strip(" :-,"),
            )
            subject = before
            if marker[0].lower().endswith("assigned to") or after.lower().startswith(
                "by "
            ):
                subject = after
            if not after and not re.search(
                "completed|finished|done|in progress|delivered", marker[0], re.I
            ):
                continue
            if re.search("completed|finished|done|delivered", marker[0], re.I):
                status = "Completed"
                title = (
                    re.sub(r"\s+(?:has been|was|is)$", "", before, flags=re.I)
                    if not after or after.lower().startswith("by ")
                    else after
                )
            elif re.search("working on|in progress", marker[0], re.I):
                status = "In Progress"
                title = after or before
            elif "assigned to" in marker[0].lower() and before:
                title = before
            else:
                title = after
        else:
            title = (
                re.sub(
                    r"^@?[\w .'-]{1,40}?(?:\s*[:,–—-]\s*|\s+to\s+)",
                    "",
                    text,
                    flags=re.I,
                )
                if not IMPERATIVE.match(text)
                else text
            )
            explicit = source.rstrip(".!") != text or re.search(
                r"\b(?:owner|deadline)\s*:", text, re.I
            )
            if not IMPERATIVE.match(title) and not explicit:
                continue
            if explicit:
                subject = text
            if re.search(r"\b(?:discussed|considered|suggested)\b", text, re.I):
                continue
        flags = []
        due, hour = deadline(text, base, flags)
        owner = owner_for(subject, people, flags)
        title = re.split(
            r"\s+(?:by|before|due|at|on|within|in)?\s*(?="
            + DATE.pattern
            + "|"
            + TIME.pattern
            + ")",
            title,
            flags=re.I,
        )[0]
        title = re.sub(
            r"\s*(?:[-–—|,]\s*)?(?:owner|deadline|due)\s*:\s*.*$", "", title, flags=re.I
        ).strip(" ,:-")
        if not title:
            title = text
        if re.search(r"\b(?:and|then)\b", title, re.I):
            flags.append("Check for multiple actions")
        rows.append(
            dict(
                title=title[:300].capitalize()
                if title.islower()
                else title[0].upper() + title[1:300],
                owner_id=owner,
                due=due,
                hour=hour,
                status=status,
                source=source,
                flags=flags,
            )
        )
        if len(rows) > 100:
            raise ValueError("Review up to 100 actions at a time")
    return rows
