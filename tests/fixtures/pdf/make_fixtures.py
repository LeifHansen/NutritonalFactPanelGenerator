# Regenerates the PDF fixtures that do not come from a browser:
#   python3 tests/fixtures/pdf/make_fixtures.py
# Needs reportlab, Pillow, openpyxl and python-docx, plus LibreOffice (soffice) for the office exports.
# Everything in them is synthetic test data. Each file imitates a different way batch sheets
# reach people as PDFs: a fixed-width report from an older ERP, a report-generator table with
# wrapped cells, a landscape page, a table printed sideways, a scan with an OCR text layer, a
# password-protected file, spreadsheets saved as PDF and a word-processor table.
import csv
import io
import os
import shutil
import subprocess
import tempfile

from PIL import Image, ImageDraw
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.pdfencrypt import StandardEncryption
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

HERE = os.path.dirname(os.path.abspath(__file__))
LABEL = "SYNTHETIC TEST DATA - not a real formula"

ROWS = [
    ("1001", "Filtered water", "850.00", "kg", ""),
    ("1002", "Cane sugar", "95.00", "kg", "Granulated"),
    ("1003", "Lemon juice concentrate", "45.50", "kg", "65 Brix"),
    ("1004", "Citric acid", "2.250", "kg", ""),
    ("1005", "Natural lemon lime flavor", "1,150", "g", "Lot on receiving"),
    ("1006", "Ascorbic acid", "350", "g", ""),
]
HEAD = ("Item No", "Ingredient", "Quantity", "Unit", "Notes")
TOTAL = ("", "Total", "994.25", "kg", "")


def out(name):
    return os.path.join(HERE, name)


def new_canvas(name, **kw):
    # invariant=1 keeps dates and ids out of the file so a rerun gives the same bytes.
    return canvas.Canvas(out(name), pagesize=kw.pop("pagesize", letter), invariant=1, **kw)


def monospace_report():
    """Every line is one string padded with spaces, the way a fixed-width ERP report prints."""
    c = new_canvas("monospace-report.pdf")
    c.setFont("Courier", 10)
    lines = [
        "BATCH SHEET REPORT                                      PAGE 1",
        LABEL,
        "",
        "PRODUCT: TEST LEMON LIME SODA",
        "FINISHED BATCH VOLUME: 1,000 L",
        "",
        f"{'ITEM NO':<9}{'INGREDIENT':<30}{'QUANTITY':>10}  {'UNIT':<6}{'NOTES'}",
        "-" * 72,
    ]
    for r in ROWS + [TOTAL]:
        lines.append(f"{r[0]:<9}{r[1]:<30}{r[2]:>10}  {r[3]:<6}{r[4]}".rstrip())
    lines += ["", "END OF REPORT"]
    y = 740
    for line in lines:
        c.drawString(54, y, line)
        y -= 13
    c.save()


def wrapped_cells():
    """A report-generator table: long names wrap inside the cell, quantities are right-aligned."""
    styles = getSampleStyleSheet()
    body = styles["BodyText"]
    doc = SimpleDocTemplate(out("wrapped-cells.pdf"), pagesize=letter, invariant=1, title="Batch sheet (synthetic)")
    long_rows = [
        ("1001", "Filtered water", "850.00", "kg", ""),
        ("1002", "Organic cane sugar, granulated, bulk tote from the test supplier warehouse", "95.00", "kg", "Granulated"),
        ("1003", "Lemon juice concentrate", "45.50", "kg", "65 Brix, keep frozen until the day of the batch"),
        ("1004", "Citric acid", "2.250", "kg", ""),
    ]
    data = [list(HEAD)] + [[r[0], Paragraph(r[1], body), r[2], r[3], Paragraph(r[4], body)] for r in long_rows]
    table = Table(data, colWidths=[55, 190, 70, 40, 150], repeatRows=1)
    table.setStyle(TableStyle([
        ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("ALIGN", (2, 0), (2, -1), "RIGHT"),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    doc.build([
        Paragraph("Batch sheet", styles["Title"]),
        Paragraph(LABEL, body),
        Paragraph("Product: Test Lemon Lime Soda", body),
        Paragraph("Finished batch volume: 1,000 L", body),
        Spacer(1, 12),
        table,
    ])


def draw_table(c, x, y, widths, rows, size=10, leading=16):
    """Draws rows as separate strings per cell; numbers (third column) are right-aligned."""
    for r in rows:
        cx = x
        for i, (text, w) in enumerate(zip(r, widths)):
            if i == 2:
                c.drawRightString(cx + w - 8, y, text)
            else:
                c.drawString(cx, y, text)
            cx += w
        y -= leading
    return y


def rotated_page():
    """A landscape sheet stored as a portrait page with /Rotate 90, as many print drivers do."""
    c = new_canvas("rotated-page.pdf")
    c.setPageRotation(90)
    # With /Rotate 90 the reader turns the page clockwise, so draw turned the other way.
    c.translate(612, 0)
    c.rotate(90)
    c.setFont("Helvetica-Bold", 14)
    c.drawString(40, 560, "Batch sheet (landscape)")
    c.setFont("Helvetica", 10)
    c.drawString(40, 542, LABEL)
    c.drawString(40, 526, "Product: Test Lemon Lime Soda")
    c.drawString(40, 510, "Finished batch volume: 1,000 L")
    draw_table(c, 40, 480, [70, 220, 90, 60, 200], [HEAD] + ROWS + [TOTAL])
    c.save()


def sideways_table():
    """Text drawn sideways on a portrait page with no /Rotate, plus a diagonal watermark."""
    c = new_canvas("sideways-table.pdf")
    c.saveState()
    c.translate(306, 396)
    c.rotate(45)
    c.setFont("Helvetica-Bold", 60)
    c.setFillColorRGB(0.85, 0.85, 0.85)
    c.drawCentredString(0, 0, "SAMPLE")
    c.restoreState()
    c.translate(612, 0)
    c.rotate(90)
    c.setFont("Helvetica", 10)
    c.drawString(40, 560, "Batch sheet (sideways)")
    c.drawString(40, 542, LABEL)
    c.drawString(40, 526, "Product: Test Lemon Lime Soda")
    draw_table(c, 40, 490, [70, 220, 90, 60, 200], [HEAD] + ROWS + [TOTAL])
    c.save()


def ocr_layer():
    """A page that is one picture with the recognised text stored invisibly on top, like a scan after OCR."""
    img = Image.new("L", (850, 1100), 245)
    d = ImageDraw.Draw(img)
    for i in range(12):
        d.line([(60, 150 + i * 40), (790, 150 + i * 40)], fill=120, width=2)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    c = new_canvas("ocr-layer.pdf")
    c.drawImage(ImageReader(buf), 0, 0, width=612, height=792)
    rows = [HEAD] + ROWS + [TOTAL]
    y = 660
    for line in ["Batch sheet", LABEL, "Product: Test Lemon Lime Soda"]:
        t = c.beginText(54, y)
        t.setFont("Helvetica", 10)
        t.setTextRenderMode(3)
        t.textOut(line)
        c.drawText(t)
        y -= 16
    y -= 10
    for r in rows:
        x = 54
        for text, w in zip(r, [70, 200, 80, 50, 150]):
            t = c.beginText(x, y)
            t.setFont("Helvetica", 10)
            t.setTextRenderMode(3)
            t.textOut(text)
            c.drawText(t)
            x += w
        y -= 16
    c.save()


def encrypted():
    """Needs a password to open. The password is 'test-only'."""
    c = new_canvas("password-protected.pdf", encrypt=StandardEncryption("test-only", ownerPassword="test-owner", strength=128))
    c.setFont("Helvetica", 10)
    c.drawString(54, 720, LABEL)
    draw_table(c, 54, 690, [70, 200, 80, 50, 150], [HEAD] + ROWS)
    c.save()


def spreadsheet_export():
    """A sheet saved as PDF by LibreOffice Calc, which lays text out the way Excel's export does."""
    soffice = shutil.which("soffice")
    if not soffice:
        print("soffice not found; skipped spreadsheet-export.pdf")
        return
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, "spreadsheet-export.csv")
        with open(src, "w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["Batch sheet"])
            w.writerow([LABEL])
            w.writerow(["Product:", "Test Lemon Lime Soda"])
            w.writerow(["Finished batch volume:", "1,000 L"])
            w.writerow([])
            w.writerow(HEAD)
            for r in ROWS + [TOTAL]:
                w.writerow(r)
        subprocess.run([soffice, "--headless", "--convert-to", "pdf", "--outdir", tmp, src], check=True, capture_output=True, timeout=180)
        shutil.copyfile(os.path.join(tmp, "spreadsheet-export.pdf"), out("spreadsheet-export.pdf"))


def soffice_to_pdf(src, name):
    soffice = shutil.which("soffice")
    if not soffice:
        print(f"soffice not found; skipped {name}")
        return
    tmp = os.path.dirname(src)
    subprocess.run([soffice, "--headless", "--convert-to", "pdf", "--outdir", tmp, src], check=True, capture_output=True, timeout=180)
    shutil.copyfile(os.path.splitext(src)[0] + ".pdf", out(name))


def styled_spreadsheet():
    """A formatted workbook saved as PDF: centred bold headings, number formats, set column widths."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font

    wb = Workbook()
    ws = wb.active
    ws.title = "Batch"
    ws["A1"] = "Batch sheet"
    ws["A1"].font = Font(bold=True, size=14)
    ws["A2"] = LABEL
    ws["A3"], ws["B3"] = "Product:", "Test Lemon Lime Soda"
    ws["A4"], ws["B4"] = "Finished batch volume:", "1,000 L"
    head = ["Item No", "Ingredient", "Quantity", "Unit", "Formula %", "Notes"]
    for i, h in enumerate(head, start=1):
        c = ws.cell(row=6, column=i, value=h)
        c.font = Font(bold=True)
        c.alignment = Alignment(horizontal="center")
    rows = [
        (1001, "Filtered water", 850, "kg", 85.49, ""),
        (1002, "Cane sugar", 95, "kg", 9.55, "Granulated"),
        (1003, "Lemon juice concentrate", 45.5, "kg", 4.58, "65 Brix"),
        (1004, "Citric acid", 2.25, "kg", 0.23, ""),
        (1005, "Natural lemon lime flavor", 1.15, "kg", 0.12, "Lot on receiving"),
        (1006, "Ascorbic acid", 0.35, "kg", 0.04, ""),
    ]
    for r, row in enumerate(rows, start=7):
        for i, v in enumerate(row, start=1):
            c = ws.cell(row=r, column=i, value=v if v != "" else None)
            if i in (3, 5):
                c.number_format = "#,##0.00"
    ws.cell(row=13, column=2, value="Total").font = Font(bold=True)
    t = ws.cell(row=13, column=3, value=994.25)
    t.number_format = "#,##0.00"
    t.font = Font(bold=True)
    ws.cell(row=13, column=4, value="kg")
    for col, width in zip("ABCDEF", [22, 28, 11, 6, 11, 20]):
        ws.column_dimensions[col].width = width
    ws.page_setup.orientation = "landscape"
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToHeight = 0
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, "styled-spreadsheet.xlsx")
        wb.save(src)
        soffice_to_pdf(src, "styled-spreadsheet.pdf")


def word_table():
    """A table typed into a word processor and saved as PDF."""
    from docx import Document
    from docx.enum.text import WD_ALIGN_PARAGRAPH

    doc = Document()
    doc.add_heading("Batch sheet", level=1)
    doc.add_paragraph(LABEL)
    doc.add_paragraph("Product: Test Lemon Lime Soda")
    doc.add_paragraph("Finished batch volume: 1,000 L")
    table = doc.add_table(rows=1, cols=5)
    table.style = "Table Grid"
    for cell, h in zip(table.rows[0].cells, HEAD):
        cell.text = h
        cell.paragraphs[0].runs[0].bold = True
    for r in ROWS + [TOTAL]:
        cells = table.add_row().cells
        for i, (cell, v) in enumerate(zip(cells, r)):
            cell.text = v
            if i == 2:
                cell.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.RIGHT
    doc.add_paragraph("")
    doc.add_paragraph("Mix in the order listed. Hold at 4 C until filling.")
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, "word-table.docx")
        doc.save(src)
        soffice_to_pdf(src, "word-table.pdf")


if __name__ == "__main__":
    monospace_report()
    wrapped_cells()
    rotated_page()
    sideways_table()
    ocr_layer()
    encrypted()
    spreadsheet_export()
    styled_spreadsheet()
    word_table()
    print("done")
