
import os
import signal
import shutil
import subprocess
import tempfile

from pathlib import Path

from app.extractor import (
    validate_file,
    validate_office_archive,
    ExtractionError
)


# ========================================
# PREVIEW CONFIGURATION
# ========================================

SUPPORTED_PREVIEW_FORMATS = {
    ".docx": "writer_pdf_Export",
    ".pptx": "impress_pdf_Export"
}

CONVERSION_TIMEOUT = 60

MAX_PREVIEW_SIZE = 30_000_000


# ========================================
# CUSTOM PREVIEW ERROR
# ========================================

class PreviewError(Exception):
    pass


# ========================================
# CONVERT OFFICE DOCUMENT TO PDF
# ========================================

def convert_to_pdf(filename, content):

    # Validate the original document

    try:

        extension = validate_file(
            filename,
            content
        )

        if extension not in SUPPORTED_PREVIEW_FORMATS:

            raise PreviewError(
                "This file format does not support PDF conversion."
            )

        validate_office_archive(
            content,
            extension
        )

    except ExtractionError as error:

        raise PreviewError(str(error)) from error


    # Locate LibreOffice

    libreoffice = shutil.which("libreoffice")

    if not libreoffice:

        raise PreviewError(
            "LibreOffice is not installed on the backend."
        )


    # Create temporary conversion workspace

    with tempfile.TemporaryDirectory(
        prefix="verity_preview_"
    ) as temp_dir:

        workspace = Path(temp_dir)

        input_file = workspace / f"document{extension}"

        output_file = workspace / "document.pdf"

        profile_dir = workspace / "profile"

        profile_dir.mkdir()

        input_file.write_bytes(content)


        # Select the appropriate PDF export filter

        export_filter = SUPPORTED_PREVIEW_FORMATS[
            extension
        ]


        # Build the conversion command

        command = [

            libreoffice,

            f"-env:UserInstallation={profile_dir.as_uri()}",

            "--headless",

            "--nologo",

            "--nodefault",

            "--norestore",

            "--convert-to",

            f"pdf:{export_filter}",

            "--outdir",

            str(workspace),

            str(input_file)

        ]


        # Avoid inheriting application secrets

        environment = {

            "PATH": os.environ.get(
                "PATH",
                os.defpath
            ),

            "HOME": str(workspace),

            "TMPDIR": str(workspace),

            "LANG": "C.UTF-8"

        }


        # Execute LibreOffice

        try:

            process = subprocess.Popen(

                command,

                cwd=workspace,

                env=environment,

                stdout=subprocess.DEVNULL,

                stderr=subprocess.DEVNULL,

                start_new_session=True

            )

            try:

                return_code = process.wait(
                    timeout=CONVERSION_TIMEOUT
                )

            except subprocess.TimeoutExpired:

                try:

                    os.killpg(
                        process.pid,
                        signal.SIGKILL
                    )

                except ProcessLookupError:

                    pass

                process.wait()

                raise PreviewError(
                    "Document preview generation timed out."
                )

        except OSError as error:

            raise PreviewError(
                "Unable to start the document converter."
            ) from error


        # Verify conversion result

        if return_code != 0:

            raise PreviewError(
                "LibreOffice could not convert the document."
            )

        if not output_file.is_file():

            raise PreviewError(
                "No PDF preview was generated."
            )

        output_size = output_file.stat().st_size

        if output_size == 0:

            raise PreviewError(
                "The generated PDF is empty."
            )

        if output_size > MAX_PREVIEW_SIZE:

            raise PreviewError(
                "The generated preview exceeds the 30 MB limit."
            )


        # Read generated PDF

        pdf_content = output_file.read_bytes()

        if not pdf_content.startswith(b"%PDF-"):

            raise PreviewError(
                "The generated preview is not a valid PDF."
            )

        return pdf_content
