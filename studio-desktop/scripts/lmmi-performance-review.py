"""Explicit review metadata for paired performance studies."""
import re
DELIVERIES={'neutral','warm','energetic','calm','joyful','concerned','firm'}
def validate_performance(p):
    if not isinstance(p,dict) or set(p)!={'prompt_id','delivery','reviewer','matched_recording_gain'}:
        raise ValueError('Explicit performance review required')
    if not isinstance(p['prompt_id'],str) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,80}',p['prompt_id']) or p['delivery'] not in DELIVERIES or not isinstance(p['reviewer'],str) or not p['reviewer'].strip() or p['matched_recording_gain'] is not True:
        raise ValueError('Reviewed delivery, matched prompt and recording gain required')
    return dict(p)
