
from pathlib import Path
from threading import BoundedSemaphore
from uuid import UUID

import httpx

from fastapi import (
    APIRouter,
    Depends,
    HTTPException
)

from fastapi.responses import Response

from fastapi.security import (
    HTTPAuthorizationCredentials
)

from app.config import (
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    REQUEST_TIMEOUT
)

from app.extraction_api import (
    security,
    authentication_error,
    verify_user,
    get_document,
    download_file
)

from app.preview import (
    convert_to_pdf,
    PreviewError
)


# ========================================
# PREVIEW API CONFIGURATION
# ========================================

router = APIRouter(
    prefix="/api/previews",
    tags=["Document Preview"]
)

preview_slots = BoundedSemaphore(1)


# ========================================
# GENERATE DOCUMENT PREVIEW
# ========================================

@router.get(
    "/{document_id}",
    response_class=Response,
    responses={
        200: {
            "content": {
                "application/pdf": {}
            },
            "description": "Generated PDF preview"
        }
    }
)
def generate_preview(

    document_id: UUID,

    credentials: HTTPAuthorizationCredentials = Depends(
        security
    )

):

    # Verify authentication credentials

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

    try:

        with httpx.Client(

            base_url=SUPABASE_URL,

            headers=headers,

            timeout=REQUEST_TIMEOUT,

            follow_redirects=False

        ) as client:

            # Verify user identity

            user_id = verify_user(client)


            # Verify document ownership

            document = get_document(
                client,
                document_id,
                user_id
            )


            # Check supported preview format

            extension = Path(
                document["name"]
            ).suffix.lower()

            if extension not in (
                ".docx",
                ".pptx"
            ):

                raise HTTPException(
                    status_code=415,
                    detail=(
                        "PDF conversion is supported "
                        "only for DOCX and PPTX files."
                    )
                )


            # Limit simultaneous conversions

            if not preview_slots.acquire(
                blocking=False
            ):

                raise HTTPException(
                    status_code=429,
                    detail=(
                        "Another preview is being generated. "
                        "Please try again shortly."
                    )
                )

            try:

                # Retrieve private document

                content = download_file(
                    client,
                    document,
                    user_id
                )


                # Convert document into PDF

                try:

                    pdf_content = convert_to_pdf(
                        document["name"],
                        content
                    )

                except PreviewError as error:

                    raise HTTPException(
                        status_code=422,
                        detail=str(error)
                    ) from error


                # Return private PDF preview

                return Response(

                    content=pdf_content,

                    media_type="application/pdf",

                    headers={

                        "Content-Disposition":
                            'inline; filename="preview.pdf"',

                        "Cache-Control":
                            "private, no-store",

                        "X-Content-Type-Options":
                            "nosniff"

                    }

                )

            finally:

                preview_slots.release()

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
