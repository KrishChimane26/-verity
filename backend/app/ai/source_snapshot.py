import hashlib
import json

from datetime import datetime, timezone

from app.extractor import (
    extract_document,
    ExtractionError
)

from app.extraction_api import (
    get_document,
    download_file
)

from app.ai.chunker import (
    build_chunks,
    validate_segments,
    ChunkingError
)


class SourcePreparationError(Exception):
    pass


# ========================================
# SHA-256 FILE FINGERPRINT
# ========================================

def fingerprint_file(content):

    if not isinstance(content, bytes) or not content:

        raise SourcePreparationError(
            "Invalid original document content."
        )

    return hashlib.sha256(content).hexdigest()


# ========================================
# SHA-256 SOURCE SEGMENT FINGERPRINT
# ========================================

def fingerprint_segments(segments):

    serialized = json.dumps(
        segments,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
        allow_nan=False
    )

    return hashlib.sha256(
        serialized.encode("utf-8")
    ).hexdigest()


# ========================================
# CREATE TRUSTED SOURCE SNAPSHOT
# ========================================

def build_source_snapshot(filename, content):

    source_hash = fingerprint_file(content)

    try:

        extraction = extract_document(
            filename,
            content
        )

    except ExtractionError as error:

        raise SourcePreparationError(
            "Original document extraction failed."
        ) from error


    if extraction.get("status") != "completed":

        raise SourcePreparationError(
            "Document contains no usable extracted text."
        )


    segments = extraction.get("segments")

    try:

        validate_segments(segments)

        # Preserve only supported source fields

        segments = [

            {
                "source_type": segment["source_type"],
                "source_number": segment["source_number"],
                "text": segment["text"]
            }

            for segment in segments

        ]

        if any(
            "\x00" in segment["text"]
            for segment in segments
        ):

            raise SourcePreparationError(
                "Source contains unsupported null characters."
            )

        chunks = build_chunks(segments)

    except ChunkingError as error:

        raise SourcePreparationError(
            "Source chunking failed."
        ) from error


    if not chunks or not any(

        segment["text"].strip()

        for segment in segments

    ):

        raise SourcePreparationError(
            "No usable document chunks."
        )


    return {

        "source_hash": source_hash,

        "segments_hash":
            fingerprint_segments(segments),

        "source_segments": segments,

        "source_extracted_at":
            datetime.now(timezone.utc).isoformat(),

        "source_truncated":
            bool(extraction.get("truncated", False)),

        "total_chunks": len(chunks)

    }


# ========================================
# RETRIEVE ORIGINAL PRIVATE DOCUMENT
# ========================================

def prepare_claim_source(
    client,
    document_id,
    user_id
):

    # Use the authenticated user's client
    # and existing document ownership checks

    document = get_document(
        client,
        document_id,
        user_id
    )

    content = download_file(
        client,
        document,
        user_id
    )

    return build_source_snapshot(
        document["name"],
        content
    )


# ========================================
# VERIFY SNAPSHOT BEFORE RESUMING
# ========================================

def verify_saved_snapshot(run):

    segments = run.get("source_segments")

    try:

        validate_segments(segments)

        calculated_hash = fingerprint_segments(
            segments
        )

        if calculated_hash != run.get("segments_hash"):

            raise SourcePreparationError(
                "Source snapshot fingerprint mismatch."
            )

        chunks = build_chunks(segments)

    except ChunkingError as error:

        raise SourcePreparationError(
            "Invalid saved source snapshot."
        ) from error


    if not chunks or len(chunks) != run.get("total_chunks"):

        raise SourcePreparationError(
            "Saved document chunk count mismatch."
        )


    return chunks
