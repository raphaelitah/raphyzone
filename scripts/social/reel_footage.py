"""Stock footage from Pexels, else Pixabay (both free API keys; both licences allow commercial use, no attribution)."""
import hashlib
import os
import re
from pathlib import Path

import requests

from reel_audio import CACHE, UA, download


_GENERIC = {"man", "woman", "person", "people", "guy", "girl", "young", "adult", "a", "the", "in", "at", "of", "on", "with", "and", "to"}


def _words(text):
    return {w for w in re.findall(r"[a-z]+", text.lower())}


def _stem(w):
    return w[:-1] if w.endswith("s") and len(w) > 3 else w


def relevance(query, text):
    """How many of the query's content words (not man/woman/the...) appear in `text` (tags / title). 0 = off topic."""
    q = {_stem(w) for w in _words(query) - _GENERIC}
    t = {_stem(w) for w in _words(text)}
    return len(q & t)


def relevant(query, text):
    """Enough of the query's content words appear: all of them for 1-2 word queries, else at least 2."""
    n = len({_stem(w) for w in _words(query) - _GENERIC})
    return n > 0 and relevance(query, text) >= min(n, 2)


def _pexels(query, min_seconds, seed, used):
    key = os.environ.get("PEXELS_API_KEY")
    if not key:
        return None
    r = requests.get(
        "https://api.pexels.com/videos/search",
        params={"query": query, "orientation": "portrait", "size": "medium", "per_page": 15},
        headers={**UA, "Authorization": key}, timeout=30,
    )
    r.raise_for_status()
    videos = [v for v in r.json().get("videos", []) if f"pexels{v['id']}" not in used and v.get("duration", 0) >= min(min_seconds, 6)]
    if not videos:
        return None
    # the clip's url slug describes it ("man-using-phone-in-gym-123/"): drop clips that share no content word with the query
    videos = [v for v in videos if relevant(query, v.get("url", "").rstrip("/").rsplit("/", 1)[-1].replace("-", " "))]
    if not videos:
        return None
    videos.sort(key=lambda v: (-relevance(query, v["url"].rstrip("/").rsplit("/", 1)[-1].replace("-", " ")), hashlib.sha1(f"{seed}{v['id']}".encode()).hexdigest()))
    v = videos[0]
    files = [f for f in v["video_files"] if f.get("file_type") == "video/mp4" and (f.get("width") or 0) >= 720 and (f.get("height") or 0) > (f.get("width") or 0)]
    if not files:
        return None
    files.sort(key=lambda f: abs((f["width"] or 0) - 1080))
    used.add(f"pexels{v['id']}")
    return download(files[0]["link"], CACHE / "footage" / f"pexels{v['id']}.mp4")


def _pixabay(query, min_seconds, seed, used):
    key = os.environ.get("PIXABAY_API_KEY")
    if not key:
        return None
    r = requests.get(
        "https://pixabay.com/api/videos/",
        params={"key": key, "q": query[:100], "video_type": "film", "safesearch": "true", "per_page": 100},
        headers=UA, timeout=30,
    )
    r.raise_for_status()

    def portrait_file(h):
        # The API has no orientation filter: keep only clips whose own file is taller than wide (9:16-ish), biggest first.
        for size in ("large", "medium", "small"):
            v = h["videos"].get(size)
            if v and v.get("url") and (v.get("width") or 0) >= 540 and (v.get("height") or 0) > (v.get("width") or 0) * 1.3:
                return v
        return None

    hits = [h for h in r.json().get("hits", []) if f"pixabay{h['id']}" not in used and h.get("duration", 0) >= min(min_seconds, 6) and portrait_file(h)
            and relevant(query, h.get("tags", ""))]  # tags must share a content word with the query
    if not hits:
        return None  # no relevant portrait clip: the next provider (Pexels portrait, then Unsplash) takes over
    hits.sort(key=lambda h: (-relevance(query, h.get("tags", "")), hashlib.sha1(f"{seed}{h['id']}".encode()).hexdigest()))
    h = hits[0]
    used.add(f"pixabay{h['id']}")
    # Downloaded and cached, never hotlinked (Pixabay API terms).
    return download(portrait_file(h)["url"], CACHE / "footage" / f"pixabay{h['id']}.mp4")


def find_clip(query, min_seconds, seed, used):
    """Return a local mp4 path for `query`, or None (no key / no result -> caller uses a brand background)."""
    for provider in (_pixabay, _pexels):
        try:
            clip = provider(query, min_seconds, seed, used)
        except requests.RequestException as err:
            print(f"  footage lookup failed ({provider.__name__[1:]}): {err}")
            continue
        if clip:
            return clip
    return None


def find_still(query, seed, used):
    """Free fallback when there is no video key: an Unsplash photo (the key the image posts already use).
    Returns (jpg_path, credit_text) or (None, None). The renderer animates it with a slow zoom."""
    import unsplash
    key = os.environ.get("UNSPLASH_ACCESS_KEY")
    if not key:
        return None, None
    try:
        photos = unsplash._search(key, query, used)
        if not photos:
            return None, None
        p = min(photos, key=lambda x: unsplash._digest(f"{seed}{x['id']}"))
        dest = CACHE / "footage" / f"unsplash{p['id']}.jpg"
        download(f"{p['urls']['raw']}&w=1400&h=2400&fit=crop&crop=entropy&fm=jpg&q=82", dest)
        unsplash.track_download({"download_location": p["links"]["download_location"]})
    except Exception as err:  # lookup, download or tracking failed: the caller falls back to a brand background
        print(f"  photo lookup failed ({query}): {err}")
        return None, None
    used.add(p["id"])
    return dest, f"Photo: {p['user']['name']} / Unsplash"
