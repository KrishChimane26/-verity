
import re

from app.ai.classification_safeguards import HEADING_PATTERN


# Conservative list of common standalone slide headings.

GENERIC_HEADINGS = {
    "introduction",
    "overview",
    "contents",
    "table of contents",
    "learning objectives",
    "objectives",
    "advantages",
    "disadvantages",
    "advantages and disadvantages",
    "applications",
    "summary",
    "conclusion",
    "references",
    "bibliography",
    "thank you",
    "questions"
}


TOPIC_PATTERN = re.compile(
    r"^[A-Z][A-Za-z-]*"
    r"(?:\s+(?:[A-Z][A-Za-z-]*|of|and|for)){0,6}"
    r"\s+(?:Methods|Types|Techniques|Approaches|"
    r"Algorithms|Strategies|Models)"
    r"\s*[-\u2013\u2014:]\s*"
    r"(?:Contiguous|Non[- ]Contiguous|Linked|Indexed|"
    r"Sequential|Random|Direct|Indirect|Hybrid|"
    r"Static|Dynamic)$"
)


def is_slide_heading(text):

    clean = text.strip()

    if not clean or len(clean) > 120:
        return False

    if HEADING_PATTERN.fullmatch(clean):
        return True

    normalized = clean.rstrip(":").strip().casefold()

    if normalized in GENERIC_HEADINGS:
        return True

    if TOPIC_PATTERN.fullmatch(clean):
        return True

    return False


def heading_for_fragment(fragment):

    # Restrict descriptive heading exclusion to the
    # beginning of a slide's source segment.

    if fragment.get("source_type") != "slide":
        return None

    if fragment.get("start") != 0:
        return None

    lines = fragment["text"].splitlines()

    if not lines:
        return None

    first = lines[0].strip()

    if is_slide_heading(first):
        return first

    return None


def remove_leading_heading(fragment):

    text = fragment["text"]

    if heading_for_fragment(fragment) is None:
        return text

    lines = text.splitlines(keepends=True)

    # Preserve all original text following the heading.

    return "".join(lines[1:])
