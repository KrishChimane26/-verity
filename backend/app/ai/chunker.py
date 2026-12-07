
import json


# ========================================
# CHUNKING CONFIGURATION
# ========================================

MAX_CHUNK_BYTES = 900

MAX_FRAGMENTS_PER_CHUNK = 6

MAX_SOURCE_SEGMENTS = 10_000

MAX_SOURCE_CHARACTERS = 1_000_000

SUPPORTED_SOURCE_TYPES = {
    "page",
    "paragraph",
    "table",
    "slide",
    "line"
}


class ChunkingError(Exception):
    pass


# ========================================
# SERIALIZE DOCUMENT FRAGMENTS
# ========================================

def serialize_fragments(fragments):

    return json.dumps(
        fragments,
        ensure_ascii=False,
        separators=(",", ":")
    )


def measure_bytes(fragments):

    return len(
        serialize_fragments(fragments)
        .encode("utf-8")
    )


# ========================================
# CREATE SOURCE FRAGMENT
# ========================================

def make_fragment(
    segment,
    segment_index,
    start,
    end
):

    return {
        "segment_index": segment_index,
        "source_type": segment["source_type"],
        "source_number": segment["source_number"],
        "start": start,
        "end": end,
        "text": segment["text"][start:end]
    }


# ========================================
# VALIDATE SOURCE SEGMENTS
# ========================================

def validate_segments(segments):

    if not isinstance(segments, list):

        raise ChunkingError(
            "Source segments must be a list."
        )

    if len(segments) > MAX_SOURCE_SEGMENTS:

        raise ChunkingError(
            "Too many source segments."
        )

    total_characters = 0

    for index, segment in enumerate(segments):

        if not isinstance(segment, dict):

            raise ChunkingError(
                f"Invalid segment at index {index}."
            )

        text = segment.get("text")

        source_type = segment.get("source_type")

        source_number = segment.get("source_number")

        if not isinstance(text, str):

            raise ChunkingError(
                f"Invalid source text at index {index}."
            )

        if (
            not isinstance(source_type, str)
            or source_type not in SUPPORTED_SOURCE_TYPES
        ):

            raise ChunkingError(
                f"Invalid source type at index {index}."
            )

        if (
            type(source_number) is not int
            or not 1 <= source_number <= 2_147_483_647
        ):

            raise ChunkingError(
                f"Invalid source number at index {index}."
            )

        total_characters += len(text)

        if total_characters > MAX_SOURCE_CHARACTERS:

            raise ChunkingError(
                "Source character limit exceeded."
            )


# ========================================
# SPLIT LARGE SOURCE SEGMENTS
# ========================================

def split_segment(
    segment,
    segment_index,
    max_bytes
):

    text = segment["text"]

    start = 0

    while start < len(text):

        low = start + 1

        high = min(
            len(text),
            start + max_bytes
        )

        best_end = start


        # Find the largest fragment within the limit

        while low <= high:

            middle = (low + high) // 2

            candidate = make_fragment(
                segment,
                segment_index,
                start,
                middle
            )

            if measure_bytes([candidate]) <= max_bytes:

                best_end = middle

                low = middle + 1

            else:

                high = middle - 1


        if best_end == start:

            raise ChunkingError(
                "Chunk limit is too small."
            )


        # Prefer a natural whitespace boundary

        if best_end < len(text):

            minimum_end = start + max(
                1,
                int((best_end - start) * 0.75)
            )

            for position in range(
                best_end,
                minimum_end - 1,
                -1
            ):

                if text[position - 1].isspace():

                    best_end = position

                    break


        yield make_fragment(
            segment,
            segment_index,
            start,
            best_end
        )

        start = best_end


# ========================================
# BUILD DOCUMENT CHUNKS
# ========================================

def build_chunks(
    segments,
    max_bytes=MAX_CHUNK_BYTES
):

    if (
        type(max_bytes) is not int
        or not 256 <= max_bytes <= MAX_CHUNK_BYTES
    ):

        raise ChunkingError(
            "Invalid chunk byte limit."
        )

    validate_segments(segments)

    chunks = []

    current = []


    def flush():

        if not current:
            return

        chunks.append({
            "chunk_index": len(chunks),
            "fragments": current.copy(),
            "byte_count": measure_bytes(current),
            "character_count": sum(
                len(fragment["text"])
                for fragment in current
            )
        })

        current.clear()


    for index, segment in enumerate(segments):

        if not segment["text"]:
            continue

        for fragment in split_segment(
            segment,
            index,
            max_bytes
        ):

            candidate = current + [fragment]

            if (
                len(candidate) > MAX_FRAGMENTS_PER_CHUNK
                or measure_bytes(candidate) > max_bytes
            ):

                flush()

            current.append(fragment)

    flush()

    return chunks
