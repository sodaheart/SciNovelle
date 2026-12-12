"""Extract candidate evidence locally. All writing is done by the model pipeline."""
import re
from difflib import SequenceMatcher
from collections import Counter

DEFAULT = dict(age="12–15 岁", education="初中", field="通识教育", tone="生动有趣", count=8)
LAYOUTS = ["cover", "story", "focus", "map"]
def bigrams(s):
    s = re.sub(r"\W", "", s.lower())
    return set(s[i:i+2] for i in range(len(s)-1))


def fragments(sources):
    chunks = []
    # Round-robin across sources prevents a long PDF from displacing other files.
    groups = []
    for i, source in enumerate(sources):
        group = []
        for j, line in enumerate(source["text"].splitlines()):
            s = re.sub(r"^[-#*>\s]+", "", line).strip()
            if len(s) < 4:
                continue
            for part in re.split(r"(?<=[。！？；])|(?<=\.)\s+", s):
                if len(part.strip()) >= 4:
                    group.append(dict(source=i, line=j+1, quote=part.strip()[:800]))
        groups.append(group)
    seen = set()
    for k in range(max(map(len, groups), default=0)):
        for group in groups:
            if k >= len(group):
                continue
            key = re.sub(r"\W", "", group[k]["quote"])
            if key and key not in seen:
                seen.add(key)
                chunks.append(group[k])
            if len(chunks) == 400:
                return chunks
    return chunks


def rank(chunks, topic, need, profile, count):
    terms = bigrams(topic + " " + need + " " + profile["field"])
    sets = [bigrams(c["quote"]) for c in chunks]
    freq = Counter(t for x in sets for t in x)
    scores = [3*len(terms & x) + sum(min(freq[t], 8) for t in x)/max(len(x), 1)
              + min(len(x), 32)/32 for x in sets]
    chosen, used = [], set()
    left = set(range(len(chunks)))
    while left and len(chosen) < count:
        def score(i):
            return (scores[i] + 2*(chunks[i]["source"] not in used)
                    - 6*len(sets[i] & covered)/max(1, len(sets[i])), -i)
        covered = set().union(*(sets[i] for i in chosen))
        i = max(left, key=score)
        left.remove(i)
        if any(SequenceMatcher(None, chunks[i]["quote"], chunks[j]["quote"]).ratio() > .91 for j in chosen):
            continue
        chosen.append(i)
        used.add(chunks[i]["source"])
    return [chunks[i] for i in sorted(chosen)]


