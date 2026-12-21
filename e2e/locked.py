"""Copies a PDF and protects it with the password 1234 (for the e2e test)."""
import sys
from pypdf import PdfReader, PdfWriter

reader = PdfReader(sys.argv[1])
writer = PdfWriter()
for page in reader.pages:
    writer.add_page(page)
writer.encrypt(user_password="1234", owner_password="owner-1234")
with open(sys.argv[2], "wb") as f:
    writer.write(f)
