import fcntl
import signal
import time

from pathlib import Path

from app.config import SUPABASE_URL
from app.claims_api import backend_connection

from app.ai.provider import DEFAULT_MODEL

from app.ai.source_snapshot import verify_saved_snapshot

from app.ai.claim_extractor import extract_claim_candidates

from app.ai.evidence_validator import validate_batch

from app.ai.hybrid_extractor_v3 import extract_hybrid_chunk as extract_hybrid_chunk_v3
from app.ai.hybrid_extractor_v4 import extract_hybrid_chunk as extract_hybrid_chunk_v4

from app.ai.hybrid_extractor import (
    extract_hybrid_chunk,
    validate_hybrid_batch
)


STOP = False
POLL_SECONDS = 3

RPC_NAMES = {
    "acquire_claim_job",
    "release_claim_job",
    "save_claim_chunk_for_job"
}


def rpc(client, name, payload):

    if name not in RPC_NAMES:
        raise ValueError("Unsupported worker operation.")

    response = client.post(
        f"{SUPABASE_URL}/rest/v1/rpc/{name}",
        json=payload
    )

    response.raise_for_status()

    return response.json()


def load_run(client, job):

    response = client.get(
        f"{SUPABASE_URL}/rest/v1/claim_extraction_runs",
        params={
            "id": f'eq.{job["run_id"]}',
            "user_id": f'eq.{job["user_id"]}',
            "document_id": f'eq.{job["document_id"]}',
            "select": (
                "id,user_id,document_id,model,status,"
                "extraction_version,source_segments,"
                "segments_hash,total_chunks,next_chunk_index"
            ),
            "limit": "1"
        }
    )

    response.raise_for_status()

    rows = response.json()

    if len(rows) != 1:
        raise RuntimeError("Analysis not found.")

    return rows[0]


def process_job(client, job):

    run = load_run(client, job)

    if run["status"] in {"completed", "partial"}:
        return

    if run["status"] != "processing":
        raise RuntimeError("Analysis is not processable.")

    if run["model"] != DEFAULT_MODEL:
        raise RuntimeError("Unsupported model.")

    started = time.monotonic()

    chunks = verify_saved_snapshot(run)
    index = run["next_chunk_index"]
    segments = run["source_segments"]

    if not 0 <= index < len(chunks):
        raise RuntimeError("Invalid chunk position.")

    print(
        "[WORKER] Processing chunk",
        index + 1,
        "of",
        len(chunks),
        flush=True
    )

    if run["extraction_version"] not in {
        "1.0", "2.0", "3.0", "4.0"
    }:
        raise RuntimeError("Unsupported extraction version.")

    if run["extraction_version"] in {"2.0", "3.0", "4.0"}:

        engine = (
            extract_hybrid_chunk_v4
            if run["extraction_version"] == "4.0"
            else extract_hybrid_chunk_v3
            if run["extraction_version"] == "3.0"
            else extract_hybrid_chunk
        )

        extracted = engine(chunks[index])

        limited = (
            extracted["more_claims"]
            or (
                extracted["engine"] == "original_fallback"
                and len(extracted["candidates"]) >= 6
            )
        )

        batch = {
            "results": [extracted],
            "limited_chunks": [index] if limited else [],
            "remaining_chunks": len(chunks) - index - 1,
            "failed_chunk": None
        }

        validated = validate_hybrid_batch(
            batch,
            segments
        )

    elif run["extraction_version"] == "1.0":

        batch = extract_claim_candidates(
            segments,
            start_chunk=index,
            max_chunks=1
        )

        if (
            batch["failed_chunk"] is not None
            or batch["processed_chunks"] != 1
        ):
            raise RuntimeError("AI processing failed.")

        validated = validate_batch(batch, segments)

    else:
        raise RuntimeError("Unsupported extraction version.")

    elapsed = round(time.monotonic() - started, 3)

    rpc(
        client,
        "save_claim_chunk_for_job",
        {
            "p_run_id": job["run_id"],
            "p_user_id": job["user_id"],
            "p_lease_token": job["lease_token"],
            "p_chunk_index": index,
            "p_claims": validated["accepted_claims"],
            "p_rejected_count": validated["rejected_count"],
            "p_duplicate_count": validated["duplicate_count"],
            "p_limited": index in batch["limited_chunks"],
            "p_processing_seconds": elapsed
        }
    )

    print(
        "[WORKER] Chunk saved.",
        "Claims:", validated["accepted_count"],
        "Seconds:", elapsed,
        flush=True
    )


def execute_job(client, job):

    success = False

    try:

        process_job(client, job)
        success = True

    except Exception as error:

        print(
            "[WORKER] Processing error:",
            type(error).__name__,
            flush=True
        )

    finally:

        status = rpc(
            client,
            "release_claim_job",
            {
                "p_run_id": job["run_id"],
                "p_lease_token": job["lease_token"],
                "p_success": success
            }
        )

        print(
            "[WORKER] Job status:",
            status,
            flush=True
        )


def request_stop(signum, frame):

    global STOP

    STOP = True

    print(
        "[WORKER] Stop requested.",
        flush=True
    )


def main():

    signal.signal(signal.SIGINT, request_stop)
    signal.signal(signal.SIGTERM, request_stop)

    lock_path = (
        Path(__file__).resolve().parents[1]
        / ".venv"
        / "claim-worker.lock"
    )

    with lock_path.open("a") as lock:

        try:

            fcntl.flock(
                lock.fileno(),
                fcntl.LOCK_EX | fcntl.LOCK_NB
            )

        except BlockingIOError:

            raise SystemExit(
                "Another local analysis worker is running."
            )

        print(
            "[VERITY] Independent analysis worker started.",
            flush=True
        )

        while not STOP:

            try:

                with backend_connection() as client:

                    job = rpc(
                        client,
                        "acquire_claim_job",
                        {}
                    )

                    if job is not None:

                        execute_job(client, job)
                        continue

                time.sleep(POLL_SECONDS)

            except Exception as error:

                print(
                    "[WORKER] Queue error:",
                    type(error).__name__,
                    flush=True
                )

                time.sleep(10)

        print("[VERITY] Worker stopped.", flush=True)


if __name__ == "__main__":
    main()
