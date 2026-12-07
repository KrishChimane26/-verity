
from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field
)


# ========================================
# SUPPORTED CLAIM CATEGORIES
# ========================================

ClaimCategory = Literal[
    "factual",
    "numerical",
    "temporal",
    "comparative",
    "causal",
    "definitional",
    "predictive",
    "policy",
    "other"
]

ClaimPolarity = Literal[
    "affirmative",
    "negative",
    "uncertain",
    "unknown"
]


# ========================================
# AI CLAIM CANDIDATE
# ========================================

class ClaimCandidate(BaseModel):

    model_config = ConfigDict(
        extra="forbid",
        strict=True
    )

    fragment_index: int = Field(
        ge=0,
        le=5
    )

    quotation: str = Field(
        min_length=1,
        max_length=1000
    )

    category: ClaimCategory

    polarity: ClaimPolarity

    time_sensitive: bool


# ========================================
# STRUCTURED AI RESPONSE
# ========================================

class ClaimExtractionResponse(BaseModel):

    model_config = ConfigDict(
        extra="forbid",
        strict=True
    )

    claims: list[ClaimCandidate] = Field(
        max_length=6
    )

    more_claims: bool
