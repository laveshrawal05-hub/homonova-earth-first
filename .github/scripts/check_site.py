#!/usr/bin/env python3
"""Check local href/src targets in the static HomoNova site."""

from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
import sys

ROOT = Path(__file__).resolve().parents[2]
SKIP_DIRS = {".git", ".github", "_site", "_archive", "vendor", "node_modules"}
URL_ATTRIBUTES = {"href", "src"}


class References(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.references = []

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key in URL_ATTRIBUTES and value:
                self.references.append((tag, key, value.strip()))

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)


def html_files():
    for path in ROOT.rglob("*.html"):
        relative = path.relative_to(ROOT)
        if not any(part in SKIP_DIRS for part in relative.parts):
            yield path


def local_target(page, raw_url):
    parsed = urlsplit(raw_url)
    if parsed.scheme or parsed.netloc or not parsed.path:
        return None

    raw_path = unquote(parsed.path)
    if raw_path.startswith("/"):
        # Support project-site paths as well as repository-relative root paths.
        prefix = "/homonova-earth-first/"
        raw_path = raw_path[len(prefix):] if raw_path.startswith(prefix) else raw_path.lstrip("/")
        target = ROOT / raw_path
    else:
        target = page.parent / raw_path

    try:
        target = target.resolve()
        target.relative_to(ROOT.resolve())
    except ValueError:
        return "outside repository"

    if target.is_dir():
        target = target / "index.html"
    elif not target.exists() and not target.suffix:
        html_candidate = target.with_suffix(".html")
        if html_candidate.exists():
            target = html_candidate
    return target


def main():
    errors = []
    pages = list(html_files())
    if not pages:
        print("No HTML files found.")
        return 1

    for page in pages:
        parser = References()
        try:
            parser.feed(page.read_text(encoding="utf-8"))
        except (OSError, UnicodeError) as exc:
            errors.append(f"{page.relative_to(ROOT)}: could not read HTML: {exc}")
            continue

        for tag, attribute, value in parser.references:
            target = local_target(page, value)
            if target is None:
                continue
            if target == "outside repository" or not target.exists():
                errors.append(
                    f"{page.relative_to(ROOT)}: {tag}[{attribute}] points to missing local target {value!r}"
                )

    if errors:
        print("Local site-link checks failed:")
        for error in errors:
            print(f" - {error}")
        return 1

    print(f"Checked local href/src targets in {len(pages)} HTML pages: OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
