from __future__ import annotations

import sys
from collections.abc import Iterable


def make_console_output_safe(streams: Iterable[object] | None = None) -> None:
    """
    Make print() unable to fail a request because of an unencodable character.

    The ingestion log lines print arrows and file names. When the server's
    output goes to a file or pipe on Windows, Python encodes it as cp1252, so
    print() raised UnicodeEncodeError inside register_file() and the upload
    ended in a 500 with the file deleted. Unencodable characters are now
    written as escapes (e.g. \u2192); UTF-8 consoles print exactly as before.
    """

    for stream in streams if streams is not None else (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)

        if reconfigure is None:
            continue

        reconfigure(errors="backslashreplace")
