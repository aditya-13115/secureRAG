import io

import pytest

from app.console import make_console_output_safe


def _cp1252_stream() -> tuple[io.BytesIO, io.TextIOWrapper]:
    # What stdout looks like on Windows when server output is redirected to
    # a file or pipe.
    raw = io.BytesIO()
    return raw, io.TextIOWrapper(raw, encoding="cp1252", write_through=True)


def test_default_cp1252_output_raises_on_registry_log_lines():
    _, stream = _cp1252_stream()

    with pytest.raises(UnicodeEncodeError):
        print("[NEW] technology/launch – plan.md → PENDING_POLICY", file=stream)


def test_safe_output_escapes_instead_of_raising():
    raw, stream = _cp1252_stream()
    make_console_output_safe([stream])

    print("[NEW] technology/launch – plan.md → PENDING_POLICY", file=stream)

    assert b"\u2192 PENDING_POLICY" in raw.getvalue()
    assert b"launch \x96 plan.md" in raw.getvalue()  # cp1252 can encode the en dash


def test_streams_without_reconfigure_are_skipped():
    make_console_output_safe([io.StringIO(), object()])
