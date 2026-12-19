import unittest
from datetime import date
from io import BytesIO
from unittest.mock import patch
from uuid import uuid4

from docx import Document
from fastapi import HTTPException, UploadFile
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from api._extract import extract
from api.index import visible, read_document, register, save, Task, change, Change

BASE = date(2026, 12, 7)
PEOPLE = [
    {"id": str(i), "name": n}
    for i, n in enumerate(["Neel Gamit", "Priya Shah", "Rahul Rao", "Rahul Singh"])
]


class Extraction(unittest.TestCase):
    def test_workflow(self):
        text = """Neel will send the API report to Priya by tomorrow at 5 PM.
        Priya is working on the presentation.
        Database migration has been completed by Rahul Rao.
        We discussed the possibility of redesigning the homepage.
        Rahul will not attend."""
        rows = extract(text, BASE, PEOPLE)
        self.assertEqual(rows, extract(text, BASE, PEOPLE))
        self.assertEqual(
            [r["status"] for r in rows], ["To-do", "In Progress", "Completed"]
        )
        self.assertEqual([r["owner_id"] for r in rows], ["0", "1", "2"])
        self.assertEqual(rows[0]["title"], "Send the API report to Priya")
        self.assertEqual((rows[0]["due"], rows[0]["hour"]), ("2026-12-08", "17:00"))

    def test_missing_or_ambiguous(self):
        rows = extract(
            "Rahul should prepare minutes next week. Send report to Priya. Neel will review the draft before Friday.",
            BASE,
            PEOPLE,
        )
        self.assertEqual(rows[0]["owner_id"], "")
        self.assertIn("Multiple matches", rows[0]["flags"])
        self.assertEqual(rows[0]["due"], "")
        self.assertEqual(rows[1]["owner_id"], "")
        self.assertIn("Exclusive cutoff", rows[2]["flags"])

    def test_dates(self):
        for value, expected in [
            ("Friday", "2026-12-11"),
            ("12 January", "2027-01-12"),
            ("within 2 days", "2026-12-09"),
            ("15/12/2026", "2026-12-15"),
            ("31 February", ""),
            ("ASAP", ""),
        ]:
            with self.subTest(value=value):
                self.assertEqual(
                    extract("• Neel: Prepare deck " + value, BASE, PEOPLE)[0]["due"],
                    expected,
                )

    def test_docx(self):
        out = BytesIO()
        doc = Document()
        doc.add_paragraph("Neel will send the agenda.")
        doc.add_table(rows=1, cols=1).cell(0, 0).text = "Priya must prepare a summary."
        doc.save(out)
        out.seek(0)
        self.assertEqual(
            len(
                extract(
                    read_document(UploadFile(out, filename="notes.docx")), BASE, PEOPLE
                )
            ),
            2,
        )

    def test_pdf(self):
        pdf = PdfWriter()
        page = pdf.add_blank_page(600, 800)
        font = DictionaryObject(
            {
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica"),
            }
        )
        page[NameObject("/Resources")] = DictionaryObject(
            {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})}
        )
        stream = DecodedStreamObject()
        stream.set_data(
            b"BT /F1 12 Tf 20 600 Td (Neel will send slides by Friday.) Tj ET"
        )
        page[NameObject("/Contents")] = stream
        out = BytesIO()
        pdf.write(out)
        out.seek(0)
        rows = extract(
            read_document(UploadFile(out, filename="notes.pdf")), BASE, PEOPLE
        )
        self.assertEqual(rows[0]["due"], "2026-12-11")

    def test_invalid_upload(self):
        with self.assertRaises(HTTPException):
            read_document(UploadFile(BytesIO(b"no"), filename="bad.docx"))


class Permissions(unittest.TestCase):
    me = {"id": str(uuid4()), "role": "employee", "team": "Design"}

    def test_visibility(self):
        task = {"scope": "Individual", "team": "Design", "owner_id": str(uuid4())}
        self.assertFalse(visible(task, self.me))
        self.assertTrue(visible(task, dict(self.me, role="admin")))
        self.assertTrue(visible(dict(task, owner_id=self.me["id"]), self.me))
        self.assertTrue(visible(dict(task, scope="Team"), self.me))
        self.assertFalse(visible(dict(task, scope="Team", team="Engineering"), self.me))
        self.assertTrue(visible(dict(task, scope="Company"), self.me))

    def test_registration(self):
        with self.assertRaises(HTTPException) as error:
            register(None, self.me)
        self.assertEqual(error.exception.status_code, 403)

    @patch("api.index.request")
    def test_company_creation(self, request):
        request.return_value = [self.me]
        task = Task(
            title="Share roadmap",
            scope="Company",
            owner_id=None,
            due=None,
            hour=None,
            status="To-do",
        )
        with self.assertRaises(HTTPException) as error:
            save([task], self.me)
        self.assertEqual(error.exception.status_code, 403)
        save([task], dict(self.me, role="admin"))
        self.assertEqual(request.call_args.kwargs["json"][0]["creator"], self.me["id"])

    @patch("api.index.request")
    def test_cannot_edit_peer(self, request):
        request.return_value = [
            {"scope": "Team", "team": "Design", "owner_id": str(uuid4())}
        ]
        with self.assertRaises(HTTPException) as error:
            change(uuid4(), Change(status="Completed"), self.me)
        self.assertEqual(error.exception.status_code, 403)
        request.assert_called_once()
