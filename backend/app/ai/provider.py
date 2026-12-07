
from threading import BoundedSemaphore

import httpx

from pydantic import BaseModel, ValidationError


# ========================================
# AI PROVIDER CONFIGURATION
# ========================================

OLLAMA_URL = "http://127.0.0.1:11434"

DEFAULT_MODEL = "qwen3:1.7b"

SUPPORTED_MODELS = {
    "qwen3:1.7b"
}

CONTEXT_LENGTH = 2048

CPU_THREADS = 2

MAX_OUTPUT_TOKENS = 512

REQUEST_TIMEOUT = 300.0

ai_slots = BoundedSemaphore(1)


# ========================================
# CUSTOM AI ERROR
# ========================================

class AIProviderError(Exception):
    pass


# ========================================
# CHECK AI SERVER STATUS
# ========================================

def check_provider():

    try:

        with httpx.Client(
            timeout=5.0,
            trust_env=False
        ) as client:

            response = client.get(
                f"{OLLAMA_URL}/api/tags"
            )

            response.raise_for_status()

            result = response.json()

        models = [
            model.get("name")
            for model in result.get("models", [])
        ]

        return {
            "available": DEFAULT_MODEL in models,
            "provider": "ollama",
            "default_model": DEFAULT_MODEL,
            "installed_models": models
        }

    except (httpx.HTTPError, ValueError, TypeError, AttributeError):

        return {
            "available": False,
            "provider": "ollama",
            "default_model": DEFAULT_MODEL,
            "installed_models": []
        }


# ========================================
# GENERATE STRUCTURED AI RESPONSE
# ========================================

def generate_structured(
    prompt,
    response_schema,
    *,
    model=DEFAULT_MODEL,
    system_prompt=None,
    max_output_tokens=MAX_OUTPUT_TOKENS
):

    if model not in SUPPORTED_MODELS:

        raise AIProviderError(
            "Unsupported AI model."
        )

    if not isinstance(prompt, str) or not prompt.strip():

        raise AIProviderError(
            "AI prompt cannot be empty."
        )

    if not isinstance(response_schema, type) or not issubclass(
        response_schema, BaseModel
    ):

        raise AIProviderError(
            "A Pydantic response schema is required."
        )

    if not isinstance(max_output_tokens, int) or not (
        1 <= max_output_tokens <= MAX_OUTPUT_TOKENS
    ):

        raise AIProviderError(
            "Invalid AI output token limit."
        )


    # Prevent simultaneous AI inference requests

    if not ai_slots.acquire(blocking=False):

        raise AIProviderError(
            "The AI engine is busy. Please try again."
        )

    try:

        payload = {

            "model": model,

            "prompt": prompt,

            "stream": False,

            "think": False,

            "format": response_schema.model_json_schema(),

            "options": {

                "temperature": 0,

                "num_ctx": CONTEXT_LENGTH,

                "num_predict": max_output_tokens,

                "num_thread": CPU_THREADS,

                "seed": 42

            },

            "keep_alive": "10m"

        }

        if system_prompt:

            payload["system"] = system_prompt


        # Communicate only with the local AI server

        with httpx.Client(

            timeout=httpx.Timeout(
                REQUEST_TIMEOUT,
                connect=5.0
            ),

            trust_env=False,

            follow_redirects=False

        ) as client:

            response = client.post(

                f"{OLLAMA_URL}/api/generate",

                json=payload

            )

            response.raise_for_status()

            result = response.json()


        # Reject incomplete generations

        if not isinstance(result, dict):

            raise AIProviderError(
                "Invalid AI server response."
            )

        if result.get("done") is not True:

            raise AIProviderError(
                "AI generation did not complete."
            )

        if result.get("done_reason") != "stop":

            raise AIProviderError(
                "AI response was interrupted or truncated."
            )


        # Validate generated content

        raw_output = result.get("response")

        if not isinstance(raw_output, str) or not raw_output.strip():

            raise AIProviderError(
                "AI returned an empty response."
            )

        try:

            validated = response_schema.model_validate_json(

                raw_output,

                strict=True

            )

        except ValidationError as error:

            raise AIProviderError(
                "AI output failed schema validation."
            ) from error


        # Return validated data and performance information

        return {

            "model": model,

            "data": validated.model_dump(mode="json"),

            "metrics": {

                "input_tokens": result.get(
                    "prompt_eval_count", 0
                ),

                "output_tokens": result.get(
                    "eval_count", 0
                ),

                "total_seconds": round(

                    result.get("total_duration", 0)
                    / 1_000_000_000,

                    3

                )

            }

        }

    except httpx.TimeoutException as error:

        raise AIProviderError(
            "The local AI request timed out."
        ) from error

    except httpx.HTTPStatusError as error:

        raise AIProviderError(

            f"AI server returned HTTP "
            f"{error.response.status_code}."

        ) from error

    except httpx.RequestError as error:

        raise AIProviderError(

            "Unable to connect to Ollama. "
            "Ensure the local AI server is running."

        ) from error

    except ValueError as error:

        raise AIProviderError(
            "AI server returned invalid data."
        ) from error

    finally:

        ai_slots.release()
