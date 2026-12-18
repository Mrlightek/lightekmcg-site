#!/usr/bin/env python3
"""Offline checks for the quarantine-only metadata audit."""
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('pilot', Path(__file__).resolve().parents[1]/'scripts/lmmi-acquire-cmu-speaker-pilot.py')
pilot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pilot)

def fixture():
    rows = []
    for i in range(100):
        clip = f'{i//20:04d}_{i}'
        rows.append({'row_idx': i, 'row': {'audio_id': clip, 'speaker_id': clip,
                     'gender': 'Unknown', 'audio': [{'src': f'https://datasets-server.huggingface.co/cached-assets/{pilot.DATASET}/--/{pilot.REVISION}/--/{i}/audio.wav'}]}})
    return {'rows': rows}

class SpeakerAudit(unittest.TestCase):
    def test_no_inferred_identity(self):
        groups, receipt = pilot.audit(fixture())
        self.assertEqual(len(groups), 5)
        self.assertEqual(receipt['speaker_id_equals_utterance_id'], 100)
        self.assertEqual(receipt['verified_speaker_count'], 0)
        self.assertFalse(receipt['training_admitted'])

    def test_apparent_labels_do_not_authorize(self):
        m = fixture()
        for i, row in enumerate(m['rows']):
            row['row']['speaker_id'] = str(i//5)
            row['row']['gender'] = 'female'
        _, receipt = pilot.audit(m)
        self.assertEqual(receipt['verified_speaker_count'], 0)
        self.assertFalse(receipt['training_admitted'])

    def test_revision_and_row_bounds(self):
        m = fixture()
        m['rows'][0]['row']['audio'][0]['src'] = 'https://example.com/audio.wav'
        with self.assertRaises(ValueError):
            pilot.audit(m)
        m = fixture()
        m['rows'].pop()
        with self.assertRaises(ValueError):
            pilot.audit(m)

if __name__ == '__main__':
    unittest.main()
