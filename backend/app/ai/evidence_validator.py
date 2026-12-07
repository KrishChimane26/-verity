
from pydantic import ValidationError

from app.ai.chunker import build_chunks

from app.ai.schemas import ClaimCandidate


# ========================================
# EVIDENCE VALIDATION CONFIGURATION
# ========================================

SENTENCE_ENDINGS = (
    ".", "!", "?", "।", "。", "！", "？"
)


class EvidenceValidationError(Exception):
    pass


# ========================================
# CHECK QUOTATION CONTEXT
# ========================================

def has_clear_boundaries(text, start, end):

    before = text[:start]

    after = text[end:]

    quotation = text[start:end]

    start_clear = (
        not before.strip()
        or before.rstrip().endswith(
            SENTENCE_ENDINGS
        )
        or before.rstrip(" \t").endswith("\n")
    )

    end_clear = (
        not after.strip()
        or quotation.rstrip().endswith(
            SENTENCE_ENDINGS
        )
        or after.lstrip(" \t").startswith("\n")
    )

    return start_clear and end_clear


# ========================================
# VALIDATE INDIVIDUAL CLAIM
# ========================================

def validate_candidate(
    candidate,
    fragments,
    source_segments
):

    if not isinstance(candidate, dict):

        raise EvidenceValidationError(
            "Invalid claim candidate."
        )

    try:

        parsed = ClaimCandidate.model_validate({

            "fragment_index":
                candidate.get("fragment_index"),

            "quotation":
                candidate.get("quotation"),

            "category":
                candidate.get("category"),

            "polarity":
                candidate.get("polarity"),

            "time_sensitive":
                candidate.get("time_sensitive")

        }, strict=True)

    except ValidationError as error:

        raise EvidenceValidationError(
            "Claim schema validation failed."
        ) from error


    # Validate original fragment reference

    index = parsed.fragment_index

    if not 0 <= index < len(fragments):

        raise EvidenceValidationError(
            "Invalid fragment reference."
        )

    fragment = fragments[index]

    segment_index = fragment["segment_index"]

    original = source_segments[segment_index]


    # Validate original source text

    quotation = parsed.quotation

    if not quotation.strip():

        raise EvidenceValidationError(
            "Empty evidence quotation."
        )

    if candidate.get("claim_text") != quotation:

        raise EvidenceValidationError(
            "Claim text differs from its quotation."
        )


    # Locate quotation in the exact source fragment

    local_start = fragment["text"].find(
        quotation
    )

    if local_start == -1:

        raise EvidenceValidationError(
            "Quotation not found in source fragment."
        )

    start = fragment["start"] + local_start

    end = start + len(quotation)

    if original["text"][start:end] != quotation:

        raise EvidenceValidationError(
            "Quotation does not match original source."
        )


    # Check for incomplete or ambiguous context

    repeated = fragment["text"].find(

        quotation,

        local_start + 1

    ) != -1

    clear_boundaries = has_clear_boundaries(
        original["text"],
        start,
        end
    )

    status = "source_matched"

    reason = (
        "Exact quotation matched original source. "
        "Factual accuracy has not been verified."
    )

    if repeated or not clear_boundaries:

        status = "requires_review"

        reason = (
            "Quotation matches, but its location "
            "or surrounding context requires review."
        )


    # Return validated claim and evidence

    return {

        "claim_text": quotation,

        "category": parsed.category,

        "polarity": parsed.polarity,

        "time_sensitive": parsed.time_sensitive,

        "validation_status": status,

        "validation_reason": reason,

        "evidence": {

            "segment_index": segment_index,

            "source_type": original["source_type"],

            "source_number": original["source_number"],

            "quotation": quotation,

            "quotation_matched": True,

            "start_offset": start,

            "end_offset": end

        }

    }


# ========================================
# VALIDATE EXTRACTION BATCH
# ========================================

def validate_batch(batch, source_segments):

    canonical_chunks = build_chunks(
        source_segments
    )

    if not isinstance(batch, dict):

        raise EvidenceValidationError(
            "Invalid extraction batch."
        )

    results = batch.get("results")

    if not isinstance(results, list):

        raise EvidenceValidationError(
            "Invalid extraction results."
        )

    accepted = []

    rejected = []

    duplicates = 0

    seen = set()

    seen_chunks = set()


    # Validate each processed chunk

    for chunk in results:

        if not isinstance(chunk, dict):

            raise EvidenceValidationError(
                "Invalid chunk result."
            )

        chunk_index = chunk.get("chunk_index")

        if (
            type(chunk_index) is not int
            or not 0 <= chunk_index < len(
                canonical_chunks
            )
        ):

            raise EvidenceValidationError(
                "Invalid chunk index."
            )

        if chunk_index in seen_chunks:

            raise EvidenceValidationError(
                "Repeated chunk result."
            )

        seen_chunks.add(chunk_index)

        canonical = canonical_chunks[chunk_index]

        fragments = canonical["fragments"]


        # Never trust modified source fragments

        if chunk.get("fragments") != fragments:

            raise EvidenceValidationError(
                "Source fragment integrity check failed."
            )

        candidates = chunk.get("candidates")

        if not isinstance(candidates, list):

            raise EvidenceValidationError(
                "Invalid claim candidates."
            )


        # Validate individual claims

        for candidate in candidates:

            try:

                validated = validate_candidate(
                    candidate,
                    fragments,
                    source_segments
                )

                evidence = validated["evidence"]

                key = (

                    evidence["segment_index"],

                    evidence["start_offset"],

                    evidence["end_offset"]

                )


                # Remove duplicate source quotations

                if key in seen:

                    duplicates += 1

                    continue

                seen.add(key)

                accepted.append(validated)

            except EvidenceValidationError as error:

                rejected.append({

                    "chunk_index": chunk_index,

                    "candidate": candidate,

                    "reason": str(error)

                })


    # Generate validation summary

    matched_count = sum(

        claim["validation_status"] == "source_matched"

        for claim in accepted

    )

    review_count = sum(

        claim["validation_status"] == "requires_review"

        for claim in accepted

    )

    return {

        "accepted_count": len(accepted),

        "source_matched_count": matched_count,

        "review_count": review_count,

        "rejected_count": len(rejected),

        "duplicate_count": duplicates,

        "limited_chunks": batch.get(
            "limited_chunks", []
        ),

        "remaining_chunks": batch.get(
            "remaining_chunks"
        ),

        "failed_chunk": batch.get(
            "failed_chunk"
        ),

        "accepted_claims": accepted,

        "rejected_claims": rejected

    }
