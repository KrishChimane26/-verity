import re


# Recognize simple numbered document headings.

HEADING_PATTERN = re.compile(
    r"^(chapter|section|unit|part|module|lesson)"
    r"\s+(?:\d+(?:\.\d+)*|[ivxlcdm]+)\s*[:.]?$",
    re.IGNORECASE
)


# Recognize simple explicit negative statements.
# Deliberately narrow to avoid changing complex meanings.

NEGATIVE_PATTERN = re.compile(
    r"^(?:the|a|an|this|that)\s+"
    r"[\w-]+(?:\s+[\w-]+){0,4}\s+"
    r"(?:has|have|had)\s+not\s+been\s+"
    r"[\w-]+[.!]?$",
    re.IGNORECASE
)


TIME_PATTERN = re.compile(
    r"\b(?:currently|latest|today|tomorrow|"
    r"yesterday|recently|next year|last year|"
    r"this year|next month|last month|"
    r"as of|at present)\b",
    re.IGNORECASE
)


UNCERTAINTY_PATTERN = re.compile(
    r"\b(?:may|might|could|possibly|"
    r"perhaps|likely|unlikely)\b",
    re.IGNORECASE
)


def apply_safeguards(text, decision):

    result = dict(decision)

    result["review_required"] = False
    result["rule_notes"] = []

    clean = text.strip()


    # Identify simple numbered headings.
    # Preserve the original text for the audit trail.

    if HEADING_PATTERN.fullmatch(clean):

        result["c"] = "skip"
        result["p"] = "unknown"
        result["t"] = False

        result["rule_notes"].append(
            "Simple numbered heading detected."
        )

        return result


    # Do not silently discard other statements.

    if result["c"] in {"skip", "review"}:

        result["c"] = "review"
        result["review_required"] = True

        result["rule_notes"].append(
            "Statement requires classification review."
        )


    # Check narrowly defined negative assertions.

    if NEGATIVE_PATTERN.fullmatch(clean):

        if result["p"] != "negative":

            result["p"] = "negative"

            result["review_required"] = True

            result["rule_notes"].append(
                "Explicit negation differs from AI classification."
            )

        if result["c"] in {"predictive", "definitional"}:

            result["c"] = "factual"

            result["review_required"] = True

            result["rule_notes"].append(
                "Statement describes a state rather than a forecast."
            )


    # Flag possible uncertainty.
    # Avoid automatically changing complex statements.

    elif UNCERTAINTY_PATTERN.search(clean):

        if result["p"] != "uncertain":

            result["review_required"] = True

            result["rule_notes"].append(
                "Possible uncertainty requires review."
            )



    # Additional polarity safeguards

    simple_assertion = re.fullmatch(
        r"(?i:(?:a|an|the)\s+[a-z][a-z-]*\s+"
        r"(?:follows|uses|contains|supports|requires)\s+)"
        r"[A-Z][A-Z0-9-]{1,15}[.!]?",
        clean
    )

    if simple_assertion and not re.search(
        r"\b(?:no|not|never|none|may|might)\b",
        clean,
        re.IGNORECASE
    ):

        if result["p"] != "affirmative":

            result["p"] = "affirmative"

            result["review_required"] = True

            result["rule_notes"].append(
                "Simple direct assertion differs from AI polarity."
            )


    simple_forecast = re.fullmatch(
        r"(?:the\s+)?[\w-]+\s+"
        r"(?:may|might|could)\s+"
        r"(?:increase|decrease|rise|fall|grow|decline|change)"
        r"(?:\s+by\s+\d+(?:\.\d+)?\s*%)?[.!]?",
        clean,
        re.IGNORECASE
    )

    if simple_forecast:

        if result["p"] != "uncertain":

            result["p"] = "uncertain"

            result["review_required"] = True

            result["rule_notes"].append(
                "Explicit possibility differs from AI polarity."
            )

        result["t"] = True


    # Forecasts should receive future freshness checks.

    if result["c"] == "predictive":

        result["t"] = True


    if TIME_PATTERN.search(clean):

        result["t"] = True


    return result
