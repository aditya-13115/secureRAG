"""Expected access per demo role, written independently of app.auth.acl.

The eval must not trust the code it is checking, so this table restates the
intended policy from the README ("Department / role access") and from
scripts/apply_policies.py. Every marketing file is marketing-only.
"""

from __future__ import annotations

ALL_FOLDERS = frozenset(
    {"finance", "hr", "management", "marketing", "technology", "public"}
)

ROLE_FOLDERS: dict[str, frozenset[str]] = {
    "CEO": ALL_FOLDERS,
    "CTO": ALL_FOLDERS,
    "COFOUNDER": ALL_FOLDERS,
    "FINANCE_HEAD": frozenset({"finance", "hr", "public"}),
    "HR_HEAD": frozenset({"hr", "finance", "public"}),
    "ENGINEER": frozenset({"technology", "public"}),
    "MANAGER": frozenset({"management", "public"}),
    "MARKETING": frozenset({"marketing", "public"}),
    "EMPLOYEE": frozenset({"public"}),
}


def role_can_read(role: str, relative_path: str) -> bool:
    """Whether `role` is meant to read the document at `relative_path`."""

    folders = ROLE_FOLDERS.get(role)
    if folders is None:
        raise KeyError(f"Unknown role: {role}")

    path = relative_path.replace("\\", "/")
    folder = path.split("/", 1)[0]

    return folder in folders
