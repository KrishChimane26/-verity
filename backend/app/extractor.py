
import io
import codecs
import zipfile

from pathlib import Path

import pymupdf

from docx import Document
from docx.text.paragraph import Paragraph
from docx.table import Table

from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

from app.config import (
    MAX_FILE_SIZE,
    MAX_EXTRACTED_CHARACTERS
)


# ========================================
# EXTRACTION CONFIGURATION
# ========================================

SUPPORTED_EXTENSIONS = {
    ".pdf",
    ".docx",
    ".pptx",
    ".txt",
    ".md"
}

MAX_SEGMENTS = 10000

MAX_ARCHIVE_SIZE = 100_000_000

MAX_ARCHIVE_ENTRIES = 10000


# ========================================
# CUSTOM EXTRACTION ERROR
# ========================================

class ExtractionError(Exception):
    pass


# ========================================
# VALIDATE DOCUMENT
# ========================================

def validate_file(filename, content):

    extension = Path(filename).suffix.lower()

    if extension not in SUPPORTED_EXTENSIONS:
        raise ExtractionError(
            "Unsupported document format."
        )

    if not isinstance(content, bytes):
        raise ExtractionError(
            "Invalid document content."
        )

    if not content:
        raise ExtractionError(
            "The document is empty."
        )

    if len(content) > MAX_FILE_SIZE:
        raise ExtractionError(
            "Document exceeds the 10 MB limit."
        )

    return extension


# ========================================
# VALIDATE OFFICE DOCUMENT ARCHIVES
# ========================================

def validate_office_archive(content, extension):

    required_file = (
        "word/document.xml"
        if extension == ".docx"
        else "ppt/presentation.xml"
    )

    try:

        with zipfile.ZipFile(
            io.BytesIO(content)
        ) as archive:

            entries = archive.infolist()

            if len(entries) > MAX_ARCHIVE_ENTRIES:
                raise ExtractionError(
                    "Document contains too many archive entries."
                )

            total_size = sum(
                entry.file_size
                for entry in entries
            )

            if total_size > MAX_ARCHIVE_SIZE:
                raise ExtractionError(
                    "Expanded document exceeds the processing limit."
                )

            if required_file not in archive.namelist():
                raise ExtractionError(
                    "Invalid Office document structure."
                )

            if any(
                entry.flag_bits & 1
                for entry in entries
            ):
                raise ExtractionError(
                    "Encrypted Office documents are not supported."
                )

    except zipfile.BadZipFile as error:

        raise ExtractionError(
            "The Office document is corrupted or invalid."
        ) from error


# ========================================
# PDF TEXT EXTRACTION
# ========================================

def extract_pdf(content):

    if b"%PDF-" not in content[:1024]:
        raise ExtractionError(
            "The file does not contain a valid PDF header."
        )

    with pymupdf.open(
        stream=content,
        filetype="pdf"
    ) as document:

        if document.needs_pass:
            raise ExtractionError(
                "Password-protected PDFs are not supported."
            )

        for page_number, page in enumerate(
            document,
            start=1
        ):

            yield {
                "source_type": "page",
                "source_number": page_number,
                "text": page.get_text(
                    "text",
                    sort=True
                )
            }


# ========================================
# WORD TEXT EXTRACTION
# ========================================

def extract_docx(content):

    validate_office_archive(
        content,
        ".docx"
    )

    document = Document(
        io.BytesIO(content)
    )

    paragraph_number = 0
    table_number = 0

    for block in document.iter_inner_content():

        if isinstance(block, Paragraph):

            paragraph_number += 1

            yield {
                "source_type": "paragraph",
                "source_number": paragraph_number,
                "text": block.text
            }

        elif isinstance(block, Table):

            table_number += 1

            rows = []

            for row in block.rows:

                cells = [
                    cell.text.strip()
                    for cell in row.cells
                ]

                rows.append(
                    " | ".join(cells)
                )

            yield {
                "source_type": "table",
                "source_number": table_number,
                "text": "\n".join(rows)
            }


# ========================================
# POWERPOINT SHAPE TEXT EXTRACTION
# ========================================

def extract_shape_text(shapes):

    for shape in shapes:

        if shape.shape_type == MSO_SHAPE_TYPE.GROUP:

            yield from extract_shape_text(
                shape.shapes
            )

        elif shape.has_text_frame:

            text = shape.text_frame.text.strip()

            if text:
                yield text

        elif shape.has_table:

            for row in shape.table.rows:

                cells = [
                    cell.text.strip()
                    for cell in row.cells
                ]

                yield " | ".join(cells)


# ========================================
# POWERPOINT TEXT EXTRACTION
# ========================================

def extract_pptx(content):

    validate_office_archive(
        content,
        ".pptx"
    )

    presentation = Presentation(
        io.BytesIO(content)
    )

    for slide_number, slide in enumerate(
        presentation.slides,
        start=1
    ):

        slide_text = "\n".join(
            extract_shape_text(slide.shapes)
        )

        yield {
            "source_type": "slide",
            "source_number": slide_number,
            "text": slide_text
        }


# ========================================
# TXT AND MARKDOWN TEXT EXTRACTION
# ========================================

def extract_plain_text(content):

    try:

        if content.startswith((
            codecs.BOM_UTF16_LE,
            codecs.BOM_UTF16_BE
        )):

            text = content.decode("utf-16")

        else:

            text = content.decode("utf-8-sig")

    except UnicodeDecodeError as error:

        raise ExtractionError(
            "Unsupported text encoding. "
            "Please save the document as UTF-8."
        ) from error

    if "\x00" in text:
        raise ExtractionError(
            "The document contains invalid text data."
        )

    for line_number, line in enumerate(
        text.splitlines(),
        start=1
    ):

        yield {
            "source_type": "line",
            "source_number": line_number,
            "text": line
        }


# ========================================
# NORMALIZE EXTRACTED TEXT
# ========================================

def normalize_text(text):

    return (
        text
        .replace("\x00", "\ufffd")
        .replace("\r\n", "\n")
        .replace("\r", "\n")
        .strip()
    )


# ========================================
# MAIN EXTRACTION ENGINE
# ========================================

def extract_document(filename, content):

    extension = validate_file(
        filename,
        content
    )

    extractors = {
        ".pdf": extract_pdf,
        ".docx": extract_docx,
        ".pptx": extract_pptx,
        ".txt": extract_plain_text,
        ".md": extract_plain_text
    }

    extractor = extractors[extension]

    segments = []

    character_count = 0

    truncated = False

    try:

        for segment in extractor(content):

            text = normalize_text(
                segment["text"]
            )

            if not text:
                continue

            if len(segments) >= MAX_SEGMENTS:

                truncated = True
                break

            remaining = (
                MAX_EXTRACTED_CHARACTERS
                - character_count
            )

            if remaining <= 0:

                truncated = True
                break

            if len(text) > remaining:

                text = text[:remaining]

                truncated = True

            segments.append({

                "source_type":
                    segment["source_type"],

                "source_number":
                    segment["source_number"],

                "text": text

            })

            character_count += len(text)

            if truncated:
                break

    except ExtractionError:

        raise

    except Exception as error:

        raise ExtractionError(
            "Unable to extract text. "
            "The document may be corrupted "
            "or contain unsupported features."
        ) from error


    # No extractable text found

    if not segments:

        return {
            "status": "no_text",
            "segments": [],
            "character_count": 0,
            "truncated": False,
            "error_message": (
                "No extractable text found. "
                "Scanned documents may require OCR."
            )
        }


    # Successful extraction

    return {
        "status": "completed",
        "segments": segments,
        "character_count": character_count,
        "truncated": truncated,
        "error_message": None
    }
