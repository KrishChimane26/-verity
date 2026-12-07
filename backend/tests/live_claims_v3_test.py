import time
from getpass import getpass

import httpx

from app.config import (
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
)

API_URL = "http://127.0.0.1:8000"
FILENAME = "verity_claims_test.txt"

EXPECTED = {
    "A queue follows the FIFO principle.",
    "A stack follows the LIFO principle.",
    "The report predicts a 15 percent increase in revenue next year."
}


def login(label):

    print(f"\nSign in to {label}.")

    email = getpass("Email: ")
    password = getpass("Password: ")

    with httpx.Client(
        timeout=30,
        trust_env=False
    ) as client:

        response = client.post(
            SUPABASE_URL + "/auth/v1/token",
            params={"grant_type": "password"},
            headers={
                "apikey": SUPABASE_PUBLISHABLE_KEY
            },
            json={
                "email": email,
                "password": password
            }
        )

    if response.status_code != 200:
        raise SystemExit(
            f"Login failed: HTTP {response.status_code}"
        )

    data = response.json()

    print("Authentication: PASS")

    return (
        data["user"]["id"],
        data["access_token"]
    )


def database_get(token, table, params):

    with httpx.Client(
        timeout=30,
        trust_env=False
    ) as client:

        response = client.get(
            SUPABASE_URL + f"/rest/v1/{table}",
            params=params,
            headers={
                "apikey": SUPABASE_PUBLISHABLE_KEY,
                "Authorization": f"Bearer {token}"
            }
        )

    assert response.status_code == 200, (
        f"{table}: HTTP {response.status_code}"
    )

    return response.json()


def api_request(method, path, token):

    with httpx.Client(
        timeout=360,
        trust_env=False
    ) as client:

        return client.request(
            method,
            API_URL + path,
            headers={
                "Authorization": f"Bearer {token}"
            }
        )


def checked(response, expected=200):

    if response.status_code != expected:

        print("Unexpected HTTP:", response.status_code)

        try:
            print("Detail:", response.json().get("detail"))
        except ValueError:
            pass

        raise SystemExit("API test failed.")

    return response.json()


print("\n=== VERITY LIVE CLAIMS API TEST ===")

owner_id, owner_token = login("document owner")


# Find the uploaded test document

documents = database_get(
    owner_token,
    "documents",
    {
        "select": "id,name,user_id",
        "name": f"eq.{FILENAME}",
        "order": "created_at.desc",
        "limit": 1
    }
)

assert documents, (
    "Upload verity_claims_test.txt first."
)

document = documents[0]

assert document["user_id"] == owner_id

document_id = document["id"]

print("\nOwned document retrieval: PASS")


# Start a real analysis

run = checked(
    api_request(
        "POST",
        f"/api/claims/start/{document_id}?extraction_version=3.0",
        owner_token
    )
)

run_id = run["id"]

assert run["extraction_version"] == "3.0"

print("Hybrid engine version: PASS")

assert run["status"] == "processing"
assert run["next_chunk_index"] == 0
assert run["total_chunks"] >= 1

print("Analysis creation: PASS")
print("Run ID:", run_id)
print("Total chunks:", run["total_chunks"])


# Verify persisted starting progress

status = checked(
    api_request(
        "GET",
        f"/api/claims/status/{run_id}",
        owner_token
    )
)

assert status["next_chunk_index"] == 0

print("Saved run retrieval: PASS")


# Perform actual AI processing

started = time.perf_counter()

while status["can_resume"]:

    position = status["next_chunk_index"]

    print(
        f"\nProcessing chunk "
        f"{position + 1}/{status['total_chunks']}",
        flush=True
    )

    status = checked(
        api_request(
            "POST",
            f"/api/claims/process/{run_id}"
            f"?expected_chunk={position}",
            owner_token
        )
    )

    assert status["next_chunk_index"] == position + 1

    print(
        "Progress:",
        status["progress_percent"],
        "%"
    )

    print("Saved claims:", status["claim_count"])


# Verify saved processing state

assert status["status"] in {
    "completed",
    "partial"
}

assert status["remaining_chunks"] == 0

saved_status = checked(
    api_request(
        "GET",
        f"/api/claims/status/{run_id}",
        owner_token
    )
)

assert saved_status == status

print("\nAI processing: PASS")
print("Progress persistence: PASS")


# Retrieve saved claims as the document owner

claims = database_get(
    owner_token,
    "claims",
    {
        "select": (
            "id,claim_text,category,"
            "validation_status,time_sensitive"
        ),
        "run_id": f"eq.{run_id}"
    }
)

assert len(claims) == status["claim_count"]

assert len(claims) == 3

actual = {
    claim["claim_text"].rstrip(".")
    for claim in claims
}

expected = {
    text.rstrip(".")
    for text in EXPECTED
}

assert actual == expected

print("\nSaved claim accuracy: PASS")

for claim in claims:

    print("\nClaim:", claim["claim_text"])
    print("Category:", claim["category"])
    print("Validation:", claim["validation_status"])

    evidence = database_get(
        owner_token,
        "claim_evidence",
        {
            "select": (
                "quotation,quotation_matched,"
                "source_type,source_number,"
                "start_offset,end_offset"
            ),
            "claim_id": f"eq.{claim['id']}"
        }
    )

    assert evidence

    for item in evidence:

        assert item["quotation_matched"] is True

        assert item["quotation"] == claim["claim_text"]

        assert (
            item["end_offset"] - item["start_offset"]
            == len(item["quotation"])
        )

        print("Evidence matching: PASS")


# Test repeated processing after completion

repeated = checked(
    api_request(
        "POST",
        f"/api/claims/process/{run_id}"
        "?expected_chunk=0",
        owner_token
    )
)

assert repeated["claim_count"] == status["claim_count"]

assert (
    repeated["next_chunk_index"]
    == status["next_chunk_index"]
)

print("\nCompleted run protection: PASS")


# Test isolation using a different account

other_id, other_token = login("second test account")

assert other_id != owner_id, (
    "Use a genuinely different Verity account."
)

requests = [

    (
        "POST",
        f"/api/claims/start/{document_id}"
    ),

    (
        "GET",
        f"/api/claims/status/{run_id}"
    ),

    (
        "POST",
        f"/api/claims/process/{run_id}"
        "?expected_chunk=0"
    )

]

for method, path in requests:

    response = api_request(
        method,
        path,
        other_token
    )

    assert response.status_code == 404, (
        f"Cross-account protection: HTTP "
        f"{response.status_code}"
    )

    print(
        f"Cross-account {method} {path}: PASS"
    )


# Verify direct database isolation

hidden_claims = database_get(
    other_token,
    "claims",
    {
        "select": "id",
        "run_id": f"eq.{run_id}"
    }
)

assert hidden_claims == []

print("Direct database isolation: PASS")


print("\n=== FINAL ANALYSIS SUMMARY ===")

print("Status:", status["status"])
print("Chunks:", status["total_chunks"])
print("Saved claims:", status["claim_count"])
print("Rejected:", status["rejected_count"])
print("Duplicates:", status["duplicate_count"])
print("Limited chunks:", status["limited_chunks"])

print("Elapsed seconds:",
      round(time.perf_counter() - started, 2))

print("\nALL LIVE CLAIMS API TESTS PASSED.")
