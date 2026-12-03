#!/usr/bin/env python3
"""Validate the complete documentation taxonomy, metadata, ADRs, and local links."""

from __future__ import annotations

import re
import sys
from datetime import date
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
ROOT_FILES = {ROOT / "README.md", ROOT / "CONTRIBUTING.md"}
REQUIRED_KEYS = (
    "title",
    "kind",
    "status",
    "owner",
    "updated",
    "canonical_for",
    "supersedes",
    "superseded_by",
)
ACTIVE_STATUSES = {"active", "accepted"}
ALLOWED_STATUSES = {
    "active",
    "accepted",
    "draft",
    "proposed",
    "reference",
    "reviewed",
    "snapshot",
    "archived",
    "mixed",
}
ALLOWED_DOC_DIRS = {
    "canon",
    "decisions",
    "research",
    "reviews",
    "status",
    "plans",
    "templates",
    "archive",
    "reference",
    "fixtures",
    "content-submissions",
    "blueprints",
    "evidence",
    "content-submissions",
}
REQUIRED_DOC_DIRS = ALLOWED_DOC_DIRS
LINK_RE = re.compile(r"\[[^\]]*\]\(([^)]+)\)")
CONFLICT_RE = re.compile(r"^(?:<{7}(?: .*)?|={7}|>{7}(?: .*)?)$", re.MULTILINE)
ADR_NAME_RE = re.compile(r"^ADR-(\d{4})-[a-z0-9-]+\.md$")
ADR_REF_RE = re.compile(r"\bADR-(\d{4})\b")
LINK_SUFFIXES = {".md", ".json", ".png", ".jpg", ".jpeg", ".webp"}


def iter_markdown() -> list[Path]:
    files = [p for p in ROOT_FILES if p.exists()]
    if DOCS.exists():
        files.extend(sorted(DOCS.rglob("*.md")))
    return files


def front_matter(text: str) -> dict[str, str] | None:
    if not text.startswith("---\n"):
        return None
    end = text.find("\n---\n", 4)
    if end == -1:
        return None
    fields: dict[str, str] = {}
    for line in text[4:end].splitlines():
        if ":" in line:
            key, value = line.split(":", 1)
            fields[key.strip()] = value.strip()
    return fields


def markdown_target(raw: str) -> str:
    target = raw.strip()
    if target.startswith("<") and ">" in target:
        return target[1:target.index(">")]
    return target.split(None, 1)[0] if target else ""


def check_link(path: Path, raw_target: str) -> str | None:
    target = markdown_target(raw_target)
    if not target or target.startswith(("#", "http://", "https://", "mailto:", "data:", "tel:")):
        return None

    raw = target.split("#", 1)[0].split("?", 1)[0]
    if not raw or raw.startswith("{{") or any(ch in raw for ch in "` {}<>|"):
        return None

    decoded = unquote(raw)
    relative = path.parent / decoded
    root_relative = ROOT / decoded.lstrip("/")
    if relative.exists() or root_relative.exists():
        return None

    suffix = Path(raw).suffix.lower()
    if suffix in LINK_SUFFIXES:
        return f"broken link: {target}"

    # Also validate links to directories (for example [Plans](plans/)).
    if not suffix and (raw.endswith("/") or "/" in raw):
        return f"broken directory link: {target}"
    return None


def check_docs_root(errors: list[str]) -> None:
    if not DOCS.is_dir():
        errors.append("docs/: directory missing")
        return

    entries = list(DOCS.iterdir())
    root_files = [p.name for p in entries if p.is_file()]
    if root_files != ["README.md"]:
        unexpected = sorted(name for name in root_files if name != "README.md")
        if unexpected:
            errors.append(f"docs/: only README.md may remain at the root; found {', '.join(unexpected)}")
        if "README.md" not in root_files:
            errors.append("docs/: README.md navigation entry missing")

    directories = {p.name for p in entries if p.is_dir()}
    for name in sorted(directories - ALLOWED_DOC_DIRS):
        errors.append(f"docs/: unexpected top-level directory '{name}'")
    for name in sorted(REQUIRED_DOC_DIRS - directories):
        errors.append(f"docs/: required directory '{name}/' missing")


def main() -> int:
    errors: list[str] = []
    canonical: dict[str, Path] = {}
    adr_numbers: dict[str, Path] = {}

    check_docs_root(errors)

    docs_markdown = sorted(DOCS.rglob("*.md")) if DOCS.exists() else []
    for path in iter_markdown():
        content = path.read_text(encoding="utf-8")
        rel = path.relative_to(ROOT)

        if CONFLICT_RE.search(content):
            errors.append(f"{rel}: merge conflict marker")

        if path.is_relative_to(DOCS):
            fields = front_matter(content)
            if fields is None:
                errors.append(f"{rel}: missing or malformed front matter")
            else:
                missing = [key for key in REQUIRED_KEYS if key not in fields]
                if missing:
                    errors.append(f"{rel}: missing front matter keys {', '.join(missing)}")
                for key in ("title", "kind", "status", "owner", "updated", "canonical_for", "supersedes", "superseded_by"):
                    if key in fields and not fields[key]:
                        errors.append(f"{rel}: front matter '{key}' must not be empty")

                status = fields.get("status", "")
                if status and status not in ALLOWED_STATUSES:
                    errors.append(f"{rel}: unsupported status '{status}'")

                updated = fields.get("updated", "")
                if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", updated):
                    errors.append(f"{rel}: updated must use YYYY-MM-DD")
                else:
                    try:
                        date.fromisoformat(updated)
                    except ValueError:
                        errors.append(f"{rel}: invalid updated date '{updated}'")

                if status in ACTIVE_STATUSES:
                    key = fields.get("canonical_for", "").strip().strip('"').strip("'")
                    if not key or key.lower() in {"tbd", "null", "none", "~"}:
                        errors.append(f"{rel}: active/accepted file needs a concrete canonical_for")
                    elif key in canonical:
                        errors.append(f"{rel}: duplicate active canonical_for '{key}' with {canonical[key]}")
                    else:
                        canonical[key] = rel

        if path.parent == DOCS / "decisions" and path.name.startswith("ADR-"):
            match = ADR_NAME_RE.match(path.name)
            if not match:
                errors.append(f"{rel}: ADR filename must look like ADR-0001-kebab-topic.md")
            elif match.group(1) in adr_numbers:
                errors.append(f"{rel}: duplicate ADR number with {adr_numbers[match.group(1)]}")
            else:
                adr_numbers[match.group(1)] = rel

        for target in LINK_RE.findall(content):
            problem = check_link(path, target)
            if problem:
                errors.append(f"{rel}: {problem}")

    for path in sorted((DOCS / "decisions").glob("ADR-*.md")):
        content = path.read_text(encoding="utf-8")
        for ref in ADR_REF_RE.findall(content):
            if not list((DOCS / "decisions").glob(f"ADR-{ref}-*.md")):
                errors.append(f"{path.relative_to(ROOT)}: references unknown ADR-{ref}")

    if errors:
        print("Docs check failed:")
        for error in errors:
            print(f"- {error}")
        return 1

    print(
        f"Docs check passed: {len(docs_markdown)} docs Markdown files, "
        f"{len(adr_numbers)} ADR, {len(canonical)} unique active canonical entries"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
