#!/usr/bin/env python3
"""Audit a pinned Haitian speech mirror; never infer speaker identity or admit training."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
from urllib.parse import urlencode, urlparse
from urllib.request import urlopen
import wave

DATASET = 'Frostie08/cmu_haitian_creole_speech'
REVISION = '8a7b0effed3fdaac874bb3e254c7cfbd4ab3d394'

def fetch(url, limit):
    with urlopen(url, timeout=15) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError('Pilot download limit exceeded')
    return data

def sha(data):
    return hashlib.sha256(data).hexdigest()

def audit(metadata):
    rows = metadata['rows']
    if len(rows) != 100 or [row['row_idx'] for row in rows] != list(range(100)):
        raise ValueError('Expected the first 100 rows')
    groups = {}
    genders = Counter()
    duplicates = 0
    for item in rows:
        row = item['row']
        source_id = row['audio_id']
        duplicates += int(row['speaker_id'] == source_id)
        genders[str(row['gender'])] += 1
        groups.setdefault(source_id.split('_', 1)[0], []).append(item)
        url = urlparse(row['audio'][0]['src'])
        if url.scheme != 'https' or url.hostname != 'datasets-server.huggingface.co' or f'/{DATASET}/--/{REVISION}/' not in url.path:
            raise ValueError('Unexpected audio source or revision')
    return groups, {'dataset': DATASET, 'revision': REVISION, 'rows_reviewed': len(rows),
        'speaker_id_equals_utterance_id': duplicates, 'gender_labels': dict(genders),
        'candidate_prefix_group_count': len(groups), 'verified_speaker_count': 0,
        'training_admitted': False, 'reason': 'No authoritative individual speaker mapping; filename prefixes are not verified identities.'}

def acquire(out, metadata_path=None, notice_path=None, metadata_only=False):
    out.mkdir(parents=True, exist_ok=False)
    notice = notice_path.read_bytes() if notice_path else fetch(f'https://huggingface.co/datasets/{DATASET}/resolve/{REVISION}/README.md', 65536)
    if b'Carnegie Mellon University' not in notice or b'provenance' not in notice:
        raise ValueError('Missing expected CMU license notice')
    (out/'cmu-notice.md').write_bytes(notice)
    url = 'https://datasets-server.huggingface.co/rows?' + urlencode({'dataset': DATASET, 'config': 'default', 'split': 'train', 'offset': 0, 'length': 100})
    metadata = json.loads(metadata_path.read_bytes() if metadata_path else fetch(url, 2_000_000))
    groups, receipt = audit(metadata)
    receipt['notice_sha256'] = sha(notice)
    clips = []
    errors = []
    if not metadata_only:
        for items in groups.values():
            item = items[0]
            row = item['row']
            path = out/f'cmu-{item["row_idx"]}.wav'
            try:
                data = fetch(row['audio'][0]['src'], 6_000_000)
                path.write_bytes(data)
                with wave.open(str(path)) as w:
                    if w.getnchannels() != 1 or w.getsampwidth() != 2 or not 0 < w.getnframes() <= w.getframerate()*60:
                        raise ValueError('Unsupported pilot WAV')
                    seconds = w.getnframes()/w.getframerate()
                clips.append({'id': path.stem, 'path': path.name, 'sha256': sha(data),
                              'language': 'ht-native', 'text': row['text'], 'duration_seconds': seconds})
            except (OSError, ValueError, wave.Error, EOFError) as e:
                path.unlink(missing_ok=True)
                errors.append({'row': item['row_idx'], 'error_type': type(e).__name__})
    receipt.update({'audio_downloaded': len(clips), 'audio_seconds': round(sum(c['duration_seconds'] for c in clips), 3),
                    'download_errors': errors, 'model_trained': False})
    (out/'audit.json').write_text(json.dumps(receipt, indent=2)+'\n')
    (out/'alignment-input.json').write_text(json.dumps({'version': 1, 'clips': clips}, ensure_ascii=False)+'\n')
    return receipt

if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('output', type=Path)
    p.add_argument('--metadata', type=Path, help='Previously retrieved first 100 rows')
    p.add_argument('--notice', type=Path, help='Previously retrieved pinned notice')
    p.add_argument('--metadata-only', action='store_true')
    a = p.parse_args()
    print(json.dumps(acquire(a.output, a.metadata, a.notice, a.metadata_only), indent=2))
