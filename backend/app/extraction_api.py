
from datetime import datetime, timezone
from threading import BoundedSemaphore
from uuid import UUID

import httpx

from fastapi import (
    APIRouter,
    Depends,
    HTTPException
)

from fastapi.security import (
    HTTPBearer,
    HTTPAuthorizationCredentials
)

from app.config import (
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    STORAGE_BUCKET,
    MAX_FILE_SIZE,
    REQUEST_TIMEOUT
)

from app.extractor import (
    extract_document,
    ExtractionError
)


# ========================================
# API CONFIGURATION
# ========================================

router = APIRouter(
    prefix="/api/extractions",
    tags=["Document Extraction"]
)

security = HTTPBearer(auto_error=False)

processing_slots = BoundedSemaphore(1)


# ========================================
# AUTHENTICATION ERROR
# ========================================

def authentication_error():

    return HTTPException(
        status_code=401,
        detail="A valid authentication session is required.",
        headers={
            "WWW-Authenticate": "Bearer"
        }
    )


# ========================================
# VERIFY SUPABASE USER
# ========================================

def verify_user(client):

    response = client.get(
        "/auth/v1/user"
    )

    if response.status_code in (401, 403):
        raise authentication_error()

    if not response.is_success:
        raise HTTPException(
            status_code=502,
            detail="Unable to verify authentication."
        )

    user = response.json()

    try:
        return str(UUID(user["id"]))

    except (KeyError, ValueError, TypeError):

        raise authentication_error()


# ========================================
# RETRIEVE DOCUMENT METADATA
# ========================================

def get_document(client, document_id, user_id):

    response = client.get(

        "/rest/v1/documents",

        params={
            "select": (
                "id,project_id,user_id,name,"
                "storage_path,size_bytes,mime_type"
            ),
            "id": f"eq.{document_id}",
            "user_id": f"eq.{user_id}",
            "limit": 1
        }

    )

    if response.status_code == 401:
        raise authentication_error()

    if response.status_code == 403:
        raise HTTPException(
            status_code=404,
            detail="Document not found."
        )

    if not response.is_success:
        raise HTTPException(
            status_code=502,
            detail="Unable to retrieve document metadata."
        )

    documents = response.json()

    if not documents:
        raise HTTPException(
            status_code=404,
            detail="Document not found."
        )

    return documents[0]


# ========================================
# VALIDATE STORAGE PATH
# ========================================

def validate_storage_path(document, user_id):

    expected_path = (
        f"{user_id}/"
        f"{document['project_id']}/"
        f"{document['id']}"
    )

    if document["storage_path"] != expected_path:

        raise HTTPException(
            status_code=400,
            detail="Invalid document storage path."
        )

    return expected_path


# ========================================
# DOWNLOAD PRIVATE DOCUMENT
# ========================================

def download_file(client, document, user_id):

    path = validate_storage_path(
        document,
        user_id
    )

    storage_url = (
        f"/storage/v1/object/authenticated/"
        f"{STORAGE_BUCKET}/{path}"
    )

    content = bytearray()

    with client.stream(
        "GET",
        storage_url
    ) as response:

        if response.status_code in (400, 403, 404):

            raise HTTPException(
                status_code=404,
                detail="Document file is unavailable."
            )

        if response.status_code == 401:
            raise authentication_error()

        if not response.is_success:

            raise HTTPException(
                status_code=502,
                detail="Unable to download document."
            )

        for chunk in response.iter_bytes():

            if len(content) + len(chunk) > MAX_FILE_SIZE:

                raise HTTPException(
                    status_code=413,
                    detail="Document exceeds the 25 MB limit."
                )

            content.extend(chunk)

    if len(content) != document["size_bytes"]:

        raise HTTPException(
            status_code=409,
            detail="Document size does not match its metadata."
        )

    return bytes(content)


# ========================================
# SAVE EXTRACTION RESULT
# ========================================

def save_extraction(
    client,
    document_id,
    user_id,
    result
):

    extracted_at = datetime.now(
        timezone.utc
    ).isoformat()

    payload = {

        "document_id": document_id,

        "user_id": user_id,

        "status": result["status"],

        "segments": result["segments"],

        "character_count":
            result["character_count"],

        "truncated": result["truncated"],

        "error_message":
            result["error_message"],

        "extracted_at": extracted_at

    }

    response = client.post(

        "/rest/v1/document_extractions",

        params={
            "on_conflict": "document_id"
        },

        headers={
            "Prefer": (
                "resolution=merge-duplicates,"
                "return=minimal"
            )
        },

        json=payload

    )

    if response.status_code == 401:
        raise authentication_error()

    if not response.is_success:

        raise HTTPException(
            status_code=502,
            detail="Unable to save extraction result."
        )

    return extracted_at


# ========================================
# DOCUMENT EXTRACTION ENDPOINT
# ========================================

@router.post("/{document_id}")

def process_document(

    document_id: UUID,

    credentials: HTTPAuthorizationCredentials = Depends(
        security
    )

):

    if not credentials:
        raise authentication_error()

    if credentials.scheme.lower() != "bearer":
        raise authentication_error()

    document_id = str(document_id)

    headers = {

        "apikey":
            SUPABASE_PUBLISHABLE_KEY,

        "Authorization":
            f"Bearer {credentials.credentials}"

    }

    if not processing_slots.acquire(
        blocking=False
    ):

        raise HTTPException(
            status_code=429,
            detail=(
                "Another document is being processed. "
                "Please try again shortly."
            )
        )

    try:

        with httpx.Client(

            base_url=SUPABASE_URL,

            headers=headers,

            timeout=REQUEST_TIMEOUT,

            follow_redirects=False

        ) as client:

            # Verify authenticated identity

            user_id = verify_user(client)


            # Retrieve the user's document

            document = get_document(
                client,
                document_id,
                user_id
            )


            # Download the private file

            content = download_file(
                client,
                document,
                user_id
            )


            # Extract document text

            try:

                result = extract_document(
                    document["name"],
                    content
                )

            except ExtractionError as error:

                result = {

                    "status": "failed",

                    "segments": [],

                    "character_count": 0,

                    "truncated": False,

                    "error_message":
                        str(error)[:2000]

                }


            # Save the extraction result

            extracted_at = save_extraction(
                client,
                document_id,
                user_id,
                result
            )


            # Return processing summary

            return {

                "document_id": document_id,

                "filename": document["name"],

                "status": result["status"],

                "character_count":
                    result["character_count"],

                "segment_count":
                    len(result["segments"]),

                "truncated":
                    result["truncated"],

                "error_message":
                    result["error_message"],

                "extracted_at": extracted_at

            }

    except httpx.TimeoutException:

        raise HTTPException(
            status_code=504,
            detail="Supabase request timed out."
        )

    except httpx.RequestError:

        raise HTTPException(
            status_code=502,
            detail="Unable to communicate with Supabase."
        )

    finally:

        processing_slots.release()
