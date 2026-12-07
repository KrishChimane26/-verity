import os
import time

from contextlib import contextmanager
from threading import BoundedSemaphore
from uuid import UUID
from typing import Literal

import httpx

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Response
)

from fastapi.security import (
    HTTPBearer,
    HTTPAuthorizationCredentials
)

from app.config import (
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
)

from app.extraction_api import verify_user

from app.ai.provider import DEFAULT_MODEL, AIProviderError

from app.ai.hybrid_extractor_v3 import extract_hybrid_chunk as extract_hybrid_chunk_v3
from app.ai.hybrid_extractor_v4 import extract_hybrid_chunk as extract_hybrid_chunk_v4

from app.ai.hybrid_extractor import (
    extract_hybrid_chunk,
    validate_hybrid_batch
)

from app.ai.source_snapshot import (
    prepare_claim_source,
    verify_saved_snapshot,
    SourcePreparationError
)

from app.ai.claim_extractor import (
    extract_claim_candidates,
    ClaimExtractionError
)

from app.ai.evidence_validator import (
    validate_batch,
    EvidenceValidationError
)


router = APIRouter(
    prefix="/api/claims",
    tags=["AI Claims"]
)

security = HTTPBearer(auto_error=False)

processing_slots = BoundedSemaphore(1)


STATUS_FIELDS = (
    "id,document_id,model,status,"
    "total_chunks,next_chunk_index,"
    "claim_count,rejected_count,"
    "duplicate_count,limited_chunks,"
    "source_truncated,processing_seconds,"
    "created_at,completed_at,extraction_version"
)


# ========================================
# AUTHENTICATED USER CONNECTION
# ========================================

@contextmanager
def user_connection(credentials):

    if credentials is None:

        raise HTTPException(
            status_code=401,
            detail="Authentication required."
        )

    try:

        with httpx.Client(

            base_url=SUPABASE_URL,

            headers={
                "apikey": SUPABASE_PUBLISHABLE_KEY,
                "Authorization": (
                    f"Bearer {credentials.credentials}"
                )
            },

            timeout=30,

            follow_redirects=False,

            trust_env=False

        ) as client:

            user_id = verify_user(client)

            yield client, user_id

    except httpx.RequestError:

        raise HTTPException(
            status_code=502,
            detail="Supabase connection failed."
        ) from None


# ========================================
# TRUSTED BACKEND CONNECTION
# ========================================

@contextmanager
def backend_connection():

    secret = os.getenv(
        "SUPABASE_SECRET_KEY", ""
    ).strip()

    if not secret.startswith("sb_secret_"):

        raise HTTPException(
            status_code=503,
            detail="Backend database access unavailable."
        )

    try:

        with httpx.Client(

            base_url=SUPABASE_URL,

            headers={
                "apikey": secret
            },

            timeout=30,

            follow_redirects=False,

            trust_env=False

        ) as client:

            yield client

    except httpx.RequestError:

        raise HTTPException(
            status_code=502,
            detail="Database connection failed."
        ) from None


# ========================================
# LIMIT CONCURRENT AI OPERATIONS
# ========================================

@contextmanager
def processing_slot():

    if not processing_slots.acquire(
        blocking=False
    ):

        raise HTTPException(
            status_code=429,
            detail="Another claim analysis is processing."
        )

    try:

        yield

    finally:

        processing_slots.release()


# ========================================
# READ DATABASE RESPONSE
# ========================================

def read_response(response):

    if not response.is_success:

        raise HTTPException(
            status_code=502,
            detail="Claims database operation failed."
        )

    try:

        return response.json()

    except ValueError:

        raise HTTPException(
            status_code=502,
            detail="Invalid database response."
        ) from None


# ========================================
# CALL PROTECTED DATABASE FUNCTION
# ========================================

def call_rpc(function_name, payload):

    if function_name not in {
        "start_claim_run",
        "start_claim_run_v2",
        "start_claim_run_v3",
        "start_claim_run_v4",
        "save_claim_chunk"
    }:

        raise HTTPException(
            status_code=500,
            detail="Unsupported database operation."
        )

    with backend_connection() as client:

        response = client.post(

            f"/rest/v1/rpc/{function_name}",

            json=payload

        )

        return read_response(response)


# ========================================
# RETRIEVE OWNED CLAIM RUN
# ========================================

def get_owned_run(
    client,
    run_id,
    user_id,
    include_source=False
):

    fields = STATUS_FIELDS

    if include_source:

        fields += (
            ",source_segments,segments_hash"
        )

    response = client.get(

        "/rest/v1/claim_extraction_runs",

        params={

            "select": fields,

            "id": f"eq.{run_id}",

            "user_id": f"eq.{user_id}",

            "limit": 1

        }

    )

    data = read_response(response)

    if not isinstance(data, list) or not data:

        raise HTTPException(
            status_code=404,
            detail="Claim run not found."
        )

    return data[0]


# ========================================
# FORMAT PUBLIC RUN STATUS
# ========================================

def format_status(run):

    result = {

        field: run.get(field)

        for field in STATUS_FIELDS.split(",")

    }

    total = run["total_chunks"]

    completed = run["next_chunk_index"]

    result["remaining_chunks"] = (
        total - completed
    )

    result["progress_percent"] = (

        round(completed / total * 100, 2)

        if total else 0

    )

    result["can_resume"] = (
        run["status"] == "processing"
        and completed < total
    )

    return result


# ========================================
# START DOCUMENT ANALYSIS
# ========================================


def find_cached_analysis(
    client,
    document_id,
    user_id,
    snapshot,
    extraction_version
):

    if snapshot["source_truncated"]:
        return None

    response = client.get(
        f"{SUPABASE_URL}/rest/v1/claim_extraction_runs",
        params={
            "select": "id",
            "document_id": f"eq.{document_id}",
            "user_id": f"eq.{user_id}",
            "source_hash":
                f'eq.{snapshot["source_hash"]}',
            "segments_hash":
                f'eq.{snapshot["segments_hash"]}',
            "model": f"eq.{DEFAULT_MODEL}",
            "extraction_version":
                f"eq.{extraction_version}",
            "total_chunks":
                f'eq.{snapshot["total_chunks"]}',
            "status": "eq.completed",
            "source_truncated": "eq.false",
            "rejected_count": "eq.0",
            "limited_chunks": "eq.{}",
            "order": "created_at.desc,id.desc",
            "limit": "1"
        }
    )

    if response.status_code != 200:
        raise HTTPException(
            status_code=502,
            detail="Unable to check cached analysis."
        )

    rows = response.json()

    if not rows:
        return None

    try:
        return UUID(str(rows[0]["id"]))
    except (ValueError, TypeError, KeyError):
        raise HTTPException(
            status_code=502,
            detail="Invalid cached analysis identifier."
        ) from None


@router.post("/start/{document_id}")
def start_analysis(

    document_id: UUID,

    response: Response,

    extraction_version: Literal["1.0", "2.0", "3.0", "4.0"] = Query("1.0"),

    reuse_cached: bool = Query(False),

    credentials: HTTPAuthorizationCredentials | None
        = Depends(security)

):

    response.headers["Cache-Control"] = "no-store"

    with user_connection(credentials) as (
        client, user_id
    ):

        with processing_slot():

            try:

                snapshot = prepare_claim_source(
                    client,
                    document_id,
                    user_id
                )

            except SourcePreparationError as error:

                raise HTTPException(
                    status_code=422,
                    detail=str(error)
                ) from None


            # Verify authentication again before writing

            if verify_user(client) != user_id:

                raise HTTPException(
                    status_code=401,
                    detail="Authentication changed."
                )


            # Reuse compatible completed extraction results.

            if reuse_cached:

                cached_id = find_cached_analysis(
                    client,
                    document_id,
                    user_id,
                    snapshot,
                    extraction_version
                )

                if cached_id is not None:

                    cached = get_owned_run(
                        client,
                        cached_id,
                        user_id
                    )

                    if cached["status"] == "completed":

                        result = format_status(cached)
                        result["cache_hit"] = True

                        print(
                            "[VERITY CACHE] Saved analysis reused.",
                            flush=True
                        )

                        return result


            # Create protected source snapshot

            run_id = call_rpc(

                (
                    "start_claim_run_v4"
                    if extraction_version == "4.0"
                    else "start_claim_run_v3"
                    if extraction_version == "3.0"
                    else "start_claim_run_v2"
                    if extraction_version == "2.0"
                    else "start_claim_run"
                ),

                {

                    "p_document_id":
                        str(document_id),

                    "p_user_id":
                        str(user_id),

                    "p_model":
                        DEFAULT_MODEL,

                    "p_source_hash":
                        snapshot["source_hash"],

                    "p_segments_hash":
                        snapshot["segments_hash"],

                    "p_source_segments":
                        snapshot["source_segments"],

                    "p_source_extracted_at":
                        snapshot["source_extracted_at"],

                    "p_source_truncated":
                        snapshot["source_truncated"],

                    "p_total_chunks":
                        snapshot["total_chunks"]

                }

            )

            try:

                run_id = UUID(str(run_id))

            except (ValueError, TypeError):

                raise HTTPException(
                    status_code=502,
                    detail="Invalid analysis run identifier."
                ) from None

            run = get_owned_run(
                client,
                run_id,
                user_id
            )

            result = format_status(run)
            result["cache_hit"] = False

            return result


# ========================================
# PROCESS THE NEXT CHUNK
# ========================================

@router.post("/process/{run_id}")
def process_analysis(

    run_id: UUID,

    response: Response,

    expected_chunk: int = Query(ge=0),

    credentials: HTTPAuthorizationCredentials | None
        = Depends(security)

):

    response.headers["Cache-Control"] = "no-store"

    with user_connection(credentials) as (
        client, user_id
    ):

        with processing_slot():

            run = get_owned_run(

                client,
                run_id,
                user_id,

                include_source=True

            )
            if (
                run["status"] == "processing"
                and get_queue_job(client, run_id, user_id) is not None
            ):
                raise HTTPException(
                    status_code=409,
                    detail="This analysis is managed by the queue."
                )


            # Completed runs cannot advance again

            if run["status"] != "processing":

                return format_status(run)


            # Prevent stale requests processing
            # the wrong chunk

            if expected_chunk != run["next_chunk_index"]:

                raise HTTPException(
                    status_code=409,
                    detail="Processing position changed. Refresh status."
                )


            # Check processing compatibility

            if (

                run["model"] != DEFAULT_MODEL

                or run["extraction_version"] not in {"1.0", "2.0", "3.0", "4.0"}

            ):

                raise HTTPException(
                    status_code=409,
                    detail="Analysis version is incompatible."
                )


            started = time.perf_counter()

            try:

                chunks = verify_saved_snapshot(run)

                segments = run["source_segments"]

                if run["extraction_version"] in {"2.0", "3.0", "4.0"}:

                    engine = (
                        extract_hybrid_chunk_v4
                        if run["extraction_version"] == "4.0"
                        else extract_hybrid_chunk_v3
                        if run["extraction_version"] == "3.0"
                        else extract_hybrid_chunk
                    )

                    extracted = engine(chunks[expected_chunk])

                    limited = (
                        extracted["more_claims"]
                        or (
                            extracted["engine"] == "original_fallback"
                            and len(extracted["candidates"]) >= 6
                        )
                    )

                    batch = {
                        "results": [extracted],
                        "limited_chunks": (
                            [expected_chunk] if limited else []
                        ),
                        "remaining_chunks": (
                            len(chunks) - expected_chunk - 1
                        ),
                        "failed_chunk": None
                    }

                    validated = validate_hybrid_batch(
                        batch,
                        segments
                    )

                else:

                    batch = extract_claim_candidates(
                        segments,
                        start_chunk=expected_chunk,
                        max_chunks=1
                    )

                    if (
                        batch["failed_chunk"] is not None
                        or batch["processed_chunks"] != 1
                    ):
                        raise HTTPException(
                            status_code=503,
                            detail="AI processing failed. Saved progress is unchanged."
                        )

                    validated = validate_batch(
                        batch,
                        segments
                    )

            except AIProviderError:

                raise HTTPException(
                    status_code=503,
                    detail="AI processing failed. Saved progress is unchanged."
                ) from None


            except (

                SourcePreparationError,

                ClaimExtractionError,

                EvidenceValidationError

            ):

                import sys as _diag_sys
                import traceback as _diag_trace
                _diag_error = _diag_sys.exc_info()[1]
                print("\n=== VERITY_VALIDATION_DIAGNOSTIC ===", flush=True)
                print("Error type:", type(_diag_error).__name__, flush=True)
                for _frame in _diag_trace.extract_tb(_diag_error.__traceback__):
                    print(_frame.filename, _frame.name, _frame.lineno, flush=True)
                print("=== END DIAGNOSTIC ===\n", flush=True)
                raise HTTPException(
                    status_code=422,
                    detail="Source or evidence validation failed."
                ) from None


            # Check authentication before privileged save

            if verify_user(client) != user_id:

                raise HTTPException(
                    status_code=401,
                    detail="Authentication changed."
                )


            # Save claims, evidence and progress together

            call_rpc(

                "save_claim_chunk",

                {

                    "p_run_id":
                        str(run_id),

                    "p_user_id":
                        str(user_id),

                    "p_chunk_index":
                        expected_chunk,

                    "p_claims":
                        validated["accepted_claims"],

                    "p_rejected_count":
                        validated["rejected_count"],

                    "p_duplicate_count":
                        validated["duplicate_count"],

                    "p_limited":
                        expected_chunk in
                        validated["limited_chunks"],

                    "p_processing_seconds":
                        round(
                            time.perf_counter() - started,
                            3
                        )

                }

            )

            updated = get_owned_run(

                client,

                run_id,

                user_id

            )

            return format_status(updated)


# ========================================
# READ SAVED ANALYSIS PROGRESS
# ========================================

@router.get("/status/{run_id}")
def analysis_status(

    run_id: UUID,

    response: Response,

    credentials: HTTPAuthorizationCredentials | None
        = Depends(security)

):

    response.headers["Cache-Control"] = "no-store"

    with user_connection(credentials) as (
        client, user_id
    ):

        run = get_owned_run(
            client,
            run_id,
            user_id
        )

        return format_status(run)



# ========================================
# PERSISTENT ANALYSIS QUEUE API
# ========================================

from fastapi.security import (
    HTTPBearer as QueueBearer,
    HTTPAuthorizationCredentials as QueueCredentials
)

queue_auth = QueueBearer(auto_error=False)


def get_queue_job(client, run_id, user_id):

    response = client.get(
        f"{SUPABASE_URL}/rest/v1/claim_analysis_jobs",
        params={
            "run_id": f"eq.{run_id}",
            "user_id": f"eq.{user_id}",
            "select": (
                "run_id,document_id,status,"
                "pause_requested,attempt_count,"
                "last_error,created_at,updated_at"
            ),
            "limit": "1"
        }
    )

    if response.status_code != 200:
        raise HTTPException(
            status_code=502,
            detail="Analysis queue is unavailable."
        )

    rows = response.json()

    return rows[0] if rows else None


@router.get("/jobs/{run_id}")
def get_analysis_job(
    run_id: UUID,
    response: Response,
    credentials: QueueCredentials | None = Depends(queue_auth)
):

    with user_connection(credentials) as (client, user_id):

        run = get_owned_run(
            client, run_id, user_id
        )

        job = get_queue_job(
            client, run_id, user_id
        )

        response.headers["Cache-Control"] = "no-store"

        return {
            "run": format_status(run),
            "job": job
        }


@router.post("/jobs/{run_id}/{action}")
def control_analysis_job(
    run_id: UUID,
    action: Literal["enqueue", "pause", "resume"],
    response: Response,
    credentials: QueueCredentials | None = Depends(queue_auth)
):

    with user_connection(credentials) as (client, user_id):

        get_owned_run(
            client, run_id, user_id
        )

        with backend_connection() as service:

            result = service.post(
                f"{SUPABASE_URL}/rest/v1/rpc/control_claim_job",
                json={
                    "p_run_id": str(run_id),
                    "p_user_id": str(user_id),
                    "p_action": action
                }
            )

            if result.status_code != 200:

                raise HTTPException(
                    status_code=502,
                    detail="Unable to update analysis queue."
                )

        run = get_owned_run(
            client, run_id, user_id
        )

        job = get_queue_job(
            client, run_id, user_id
        )

        response.headers["Cache-Control"] = "no-store"

        return {
            "run": format_status(run),
            "job": job
        }
