#!/usr/bin/env python3
"""Resolve and download a public WeTransfer link using its public download API."""
import argparse
import re
import sys
import time
from urllib.parse import urlparse

import requests


USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


def download_transfer(url: str, output: str) -> None:
    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT})

    redirect = session.head(url, allow_redirects=True, timeout=60)
    if redirect.status_code >= 400:
        redirect.close()
        redirect = session.get(url, allow_redirects=True, stream=True, timeout=60)
    redirect.raise_for_status()
    final_url = redirect.url
    redirect.close()
    parts = urlparse(final_url).path.strip("/").split("/")
    if parts and parts[0] == "downloads":
        parts = parts[1:]
    if len(parts) == 2:
        transfer_id, security_hash = parts
        recipient_id = None
    elif len(parts) == 3:
        transfer_id, recipient_id, security_hash = parts
    else:
        raise RuntimeError(
            "WeTransfer short link did not resolve to a recognised download URL."
        )

    transfer_page = session.get(final_url, timeout=60)
    transfer_page.raise_for_status()
    home = session.get("https://wetransfer.com/", timeout=60)
    home.raise_for_status()
    token_match = (
        re.search(r'name="csrf-token"\\s+content="([^"]+)"', home.text)
        or re.search(r'content="([^"]+)"\\s+name="csrf-token"', home.text)
        or re.search(r'"csrfToken"\\s*:\\s*"([^"]+)"', home.text)
    )
    session.headers.update({
        "x-requested-with": "XMLHttpRequest",
        "Origin": "https://wetransfer.com",
        "Referer": final_url,
    })
    if token_match:
        session.headers["x-csrf-token"] = token_match.group(1)
    else:
        print(
            "No CSRF meta token found; attempting the public download API without it. "
            f"Homepage status={home.status_code}, content-type={home.headers.get('content-type')}, "
            f"length={len(home.text)}",
            flush=True,
        )

    payload = {
        "intent": "entire_transfer",
        "security_hash": security_hash,
    }
    if recipient_id:
        payload["recipient_id"] = recipient_id

    response = session.post(
        f"https://wetransfer.com/api/v4/transfers/{transfer_id}/download",
        json=payload,
        timeout=60,
    )
    if response.status_code >= 400:
        raise RuntimeError(
            f"WeTransfer download API returned HTTP {response.status_code}: "
            f"{response.text[:500]}"
        )
    direct_link = response.json().get("direct_link")
    if not direct_link:
        raise RuntimeError("WeTransfer did not return a download link.")

    with session.get(direct_link, stream=True, timeout=(60, 300)) as download:
        download.raise_for_status()
        total = int(download.headers.get("content-length", "0"))
        received = 0
        last_report = time.time()
        with open(output, "wb") as target:
            for chunk in download.iter_content(chunk_size=4 * 1024 * 1024):
                if not chunk:
                    continue
                target.write(chunk)
                received += len(chunk)
                if time.time() - last_report >= 10:
                    print(
                        f"Downloaded {received:,} bytes"
                        + (f" of {total:,}" if total else ""),
                        flush=True,
                    )
                    last_report = time.time()

    if received == 0:
        raise RuntimeError("WeTransfer returned an empty download.")
    print(f"Transfer downloaded: {received:,} bytes", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("url")
    parser.add_argument("output")
    args = parser.parse_args()
    try:
        download_transfer(args.url, args.output)
    except Exception as error:
        print(f"WeTransfer download failed: {error}", file=sys.stderr, flush=True)
        raise SystemExit(1)


if __name__ == "__main__":
    main()
