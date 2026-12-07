
from app.ai.chunker import build_chunks

from app.ai.provider import (
    DEFAULT_MODEL,
    AIProviderError,
    generate_structured
)

from app.ai.schemas import (
    ClaimExtractionResponse
)

from app.ai.prompts import (
    CLAIM_SYSTEM_PROMPT,
    build_claim_prompt
)


# ========================================
# EXTRACTION CONFIGURATION
# ========================================

MAX_PROMPT_BYTES = 1400

MAX_CHUNKS_PER_BATCH = 5

DEFAULT_BATCH_SIZE = 3


class ClaimExtractionError(Exception):
    pass


# ========================================
# EXTRACT CLAIMS FROM ONE CHUNK
# ========================================

def extract_chunk_candidates(chunk):

    fragments = chunk["fragments"]

    prompt = build_claim_prompt(fragments)

    prompt_bytes = len(
        (
            CLAIM_SYSTEM_PROMPT + prompt
        ).encode("utf-8")
    )

    if prompt_bytes > MAX_PROMPT_BYTES:

        raise ClaimExtractionError(
            "Claim extraction prompt exceeds its size limit."
        )


    # Generate structured AI output

    result = generate_structured(

        prompt=prompt,

        response_schema=ClaimExtractionResponse,

        model=DEFAULT_MODEL,

        system_prompt=CLAIM_SYSTEM_PROMPT,

        max_output_tokens=512

    )


    # Prepare unverified claim candidates

    candidates = []

    for item in result["data"]["claims"]:

        candidates.append({

            "fragment_index":
                item["fragment_index"],

            "claim_text":
                item["quotation"],

            "quotation":
                item["quotation"],

            "category":
                item["category"],

            "polarity":
                item["polarity"],

            "time_sensitive":
                item["time_sensitive"],

            "validation_status":
                "pending"

        })


    return {

        "chunk_index": chunk["chunk_index"],

        "fragments": fragments,

        "candidates": candidates,

        "more_claims": result["data"]["more_claims"],

        "metrics": result["metrics"]

    }


# ========================================
# PROCESS DOCUMENT IN SMALL BATCHES
# ========================================

def extract_claim_candidates(

    segments,

    start_chunk=0,

    max_chunks=DEFAULT_BATCH_SIZE

):

    if type(max_chunks) is not int or not (
        1 <= max_chunks <= MAX_CHUNKS_PER_BATCH
    ):

        raise ClaimExtractionError(
            "Invalid claim extraction batch size."
        )

    chunks = build_chunks(segments)

    total_chunks = len(chunks)

    if type(start_chunk) is not int or not (
        0 <= start_chunk <= total_chunks
    ):

        raise ClaimExtractionError(
            "Invalid starting chunk."
        )

    results = []

    limited_chunks = []

    failed_chunk = None

    error_message = None

    end_chunk = min(

        start_chunk + max_chunks,

        total_chunks

    )


    # Process one chunk at a time

    for chunk in chunks[start_chunk:end_chunk]:

        try:

            result = extract_chunk_candidates(
                chunk
            )

            results.append(result)

            if result["more_claims"] or (
                len(result["candidates"]) == 6
            ):

                limited_chunks.append(
                    chunk["chunk_index"]
                )

        except (
            AIProviderError,
            ClaimExtractionError
        ) as error:

            failed_chunk = chunk["chunk_index"]

            error_message = str(error)

            break


    # Preserve the resume position

    next_chunk = start_chunk + len(results)

    remaining_chunks = (
        total_chunks - next_chunk
    )

    candidate_count = sum(

        len(result["candidates"])

        for result in results

    )


    return {

        "model": DEFAULT_MODEL,

        "total_chunks": total_chunks,

        "processed_chunks": len(results),

        "next_chunk_index": next_chunk,

        "remaining_chunks": remaining_chunks,

        "candidate_count": candidate_count,

        "limited_chunks": limited_chunks,

        "failed_chunk": failed_chunk,

        "error_message": error_message,

        "batch_complete": (
            failed_chunk is None
        ),

        "document_complete": (
            remaining_chunks == 0
            and failed_chunk is None
        ),

        "results": results

    }
