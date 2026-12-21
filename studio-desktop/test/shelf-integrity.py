"""Validate the entire shipped shelf through the production streaming reader."""
import hashlib
from production_shelf import ROOT, catalog, original_stream, production_id

entries = catalog()
assert len(entries) >= 154
for key, entry in entries.items():
    sha = entry['sha']
    assert production_id(sha) == key
    digest = hashlib.sha256()
    with original_stream(ROOT, sha) as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    assert sha == digest.hexdigest(), entry['label']
print(len(entries), 'originals verified through the Studio reader')
