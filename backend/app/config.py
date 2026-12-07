
import os

from pathlib import Path
from urllib.parse import urlparse
from dotenv import load_dotenv


# ========================================
# LOAD ENVIRONMENT VARIABLES
# ========================================

BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BASE_DIR / ".env")


# ========================================
# SUPABASE CONFIGURATION
# ========================================

SUPABASE_URL = os.getenv(
    "SUPABASE_URL", ""
).strip().rstrip("/")

SUPABASE_PUBLISHABLE_KEY = os.getenv(
    "SUPABASE_PUBLISHABLE_KEY", ""
).strip()

STORAGE_BUCKET = "verity-documents"

MAX_FILE_SIZE = 25_000_000

MAX_EXTRACTED_CHARACTERS = 1_000_000

REQUEST_TIMEOUT = 30.0


# ========================================
# VALIDATE CONFIGURATION
# ========================================

def validate_config():

    if not SUPABASE_URL:
        raise RuntimeError(
            "SUPABASE_URL is missing."
        )

    parsed_url = urlparse(SUPABASE_URL)

    if (
        parsed_url.scheme != "https"
        or not parsed_url.hostname
        or not parsed_url.hostname.endswith(".supabase.co")
    ):
        raise RuntimeError(
            "Invalid Supabase project URL."
        )

    if not SUPABASE_PUBLISHABLE_KEY.startswith(
        "sb_publishable_"
    ):
        raise RuntimeError(
            "A valid Supabase publishable key is required."
        )

    return True


validate_config()
