"""Reference rules for LII. Executable specification; no model, renderer or Studio code is run."""
import base64, hashlib, hmac, json, math, struct, zlib
from datetime import datetime

class LIIError(Exception):
    def __init__(self, code, message):
        super().__init__(code + ': ' + message); self.code = code

def need(ok, code, message):
    if not ok: raise LIIError(code, message)

def canonical(v): return json.dumps(v, sort_keys=True, separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode()
def sha(b): return hashlib.sha256(b).hexdigest()
def digest(v): return sha(canonical(v))
def commit_text(secret, tenant, text):
    """Keyed commitment: short prompts are guessable from a bare hash. The secret lives outside SQLite."""
    need(len(secret) >= 16, 'LII_INPUT', 'secret too short')
    return hmac.new(secret, (tenant + '\0' + text).encode(), hashlib.sha256).hexdigest()
def when(s): return datetime.fromisoformat(s.replace('Z', '+00:00'))

# ---- PNG, RGBA8 only (synthetic fixtures and intake checks)
def png_write(w, h, pixels):
    raw = b''.join(b'\0' + bytes(c for p in pixels[y*w:(y+1)*w] for c in p) for y in range(h))
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')

def png_header(data, max_pixels=40_000_000):
    need(data[:8] == b'\x89PNG\r\n\x1a\n' and data[12:16] == b'IHDR' and len(data) > 33, 'LII_INPUT', 'not a PNG')
    w, h, depth, color = struct.unpack('>IIBB', data[16:26])
    need(0 < w and 0 < h and w * h <= max_pixels, 'LII_RESOURCE', 'pixel count')
    return w, h, depth, color

# ---- transport POST /api/lii/generate -> durable spec. The data URL never leaves this function as text.
def map_transport(req, secret, tenant, model_set, consent=None):
    from . import schema
    e = schema.validate(req, 'lii-generation#transportRequest'); need(not e, 'LII_INPUT', '; '.join(e[:3]))
    w, h = map(int, req['size'].split('x'))
    private = {'prompt': req['prompt'].encode()}
    spec = {'kind': 'text_to_image', 'modelSet': model_set, 'promptRef': commit_text(secret, tenant, req['prompt']), 'negativePromptRef': None,
            'seed': req['seed'], 'steps': req['steps'], 'width': w, 'height': h, 'batch': 1}
    if 'reference' in req:
        need(consent, 'LII_CONSENT', 'reference needs a consent receipt')
        try: raw = base64.b64decode(req['reference'].split(',', 1)[1], validate=True)
        except ValueError: raise LIIError('LII_INPUT', 'bad base64')
        png_header(raw)
        spec['kind'] = 'image_to_image'; private['reference'] = raw
    return spec, private  # sampler, scheduler, rng, guidance and strength must come from the backend receipt or config

def complete_spec(spec, defaults):
    """Backend settings are explicit; an absent value is an error, never a silent default."""
    out = dict(spec)
    keys = ['sampler', 'scheduler', 'rng', 'guidance'] + (['strength'] if spec['kind'] != 'text_to_image' else [])
    for k in keys:
        if k not in out:
            need(k in defaults, 'LII_INPUT', 'backend must declare ' + k); out[k] = defaults[k]
    return out

def compatible(spec, model_set):
    need(spec['kind'] in model_set['capabilities'], 'LII_UNSUPPORTED', 'model set cannot do ' + spec['kind'])
    for k, lst in (('sampler', 'samplers'), ('scheduler', 'schedulers'), ('rng', 'rng')):
        need(spec[k] in model_set[lst], 'LII_UNSUPPORTED', '%s %s not in set' % (k, spec[k]))
    roles = [c['role'] for c in model_set['components']]
    need(len(roles) == len(set(roles)) and {'denoiser', 'text_encoder', 'vae', 'tokenizer'} <= set(roles), 'LII_NO_WEIGHTS', 'incomplete component set')
    if spec['kind'] == 'text_to_image': need(not ({'initImage', 'strength', 'mask'} & set(spec)), 'LII_INPUT', 'image fields on text generation')
    if spec['kind'] in ('image_to_image', 'inpaint'): need('initImage' in spec and 'strength' in spec, 'LII_INPUT', 'initImage and strength required')
    if spec['kind'] == 'inpaint': need('mask' in spec, 'LII_MASK', 'mask required')
    if spec.get('controls'): need('control' in model_set['capabilities'], 'LII_UNSUPPORTED', 'no control component')

def verify_bytes(data, artifact):
    need(len(data) == artifact['bytes'] and sha(data) == artifact['digest'], 'LII_HASH', 'model bytes do not match the manifest')

def ready(evidence, subject, machine, now):
    """machine = (system, arch, osVersion). Newest observation for this subject and machine decides."""
    rows = [e for e in evidence if e['subject'] == subject and (e['system'], e['arch'], e['osVersion']) == tuple(machine)]
    need(rows, 'LII_NO_EVIDENCE', 'no probe for this set on this machine')
    last = max(rows, key=lambda e: (when(e['observedAt']), e['outcome'] != 'pass'))  # a tie goes to the worse result
    need(last['outcome'] == 'pass', 'LII_NO_EVIDENCE', 'last probe did not pass')
    need(when(last['observedAt']) <= when(now) < when(last['expiresAt']), 'LII_STALE_EVIDENCE', 'probe expired')

def replay_class(a, b):
    if a['outputs'] == b['outputs']: return 'bitwise'
    same = a['spec'] == b['spec'] and a['platform'] == b['platform'] and a['backendVersion'] == b['backendVersion']
    return 'perceptual_review_required' if same else 'different_conditions'

RETRY = {'resource': 'retry_once_smaller_requires_consent', 'interrupted': 'retry', 'lease_lost': 'retry', 'integrity': 'quarantine', 'input': 'never', 'rights': 'never', 'unsupported': 'never', 'unknown': 'ticket'}

# ---- pixels: images are flat lists of RGBA tuples
def check_mask(mask, size):
    need(len(mask) == size[0] * size[1], 'LII_MASK', 'mask size differs from image')
    need(all(type(m) is int and 0 <= m <= 255 for m in mask), 'LII_MASK', 'mask values')
    need(any(mask), 'LII_MASK', 'empty mask')

def composite(source, generated, mask):
    """Zero-mask pixels are copied from source byte for byte."""
    need(len(source) == len(generated) == len(mask), 'LII_MASK', 'size mismatch')
    return [s if m == 0 else tuple((s[i] * (255 - m) + g[i] * m + 127) // 255 for i in range(4)) for s, g, m in zip(source, generated, mask)]

def unchanged_outside(source, result, mask): return all(s == r for s, r, m in zip(source, result, mask) if m == 0)

def tiles(plan):
    W, H = plan['output']; t, o = plan['tile'], plan['overlap']
    need(0 <= o < t // 2 + 1 and o < t, 'LII_INPUT', 'overlap too large')
    if max(W, H) > 1024: need(plan['jobClass'] == 'approved_uhd', 'LII_RESOURCE', 'owner-approved job class required')
    def axis(n):
        if n <= t: return [(0, n)]
        out, x = [], 0
        while x + t < n: out.append((x, t)); x += t - o
        out.append((n - t, t)); return out
    return [{'x': x, 'y': y, 'w': w, 'h': h} for y, h in axis(H) for x, w in axis(W)]

def blend_1d(spans, n):
    """Per-pixel normalised weights for one axis. Sum is exactly 1 at every pixel."""
    out = [[] for _ in range(n)]
    for i, (x, w) in enumerate(spans):
        for k in range(w): out[x + k].append((i, min(k + 1, w - k)))
    return [[(i, v / sum(q for _, q in col)) for i, v in col] for col in out]

def seam_score(img, w, h):
    """Mean wrap-edge step minus mean interior step, 0..255. A screening number, not visual acceptance."""
    def d(a, b): return sum(abs(img[a][i] - img[b][i]) for i in range(3)) / 3
    wrap = [d(y*w, y*w+w-1) for y in range(h)] + [d(x, (h-1)*w+x) for x in range(w)]
    inner = [d(y*w+x, y*w+x+1) for y in range(h) for x in range(w-1)] + [d(y*w+x, (y+1)*w+x) for y in range(h-1) for x in range(w)]
    return max(0.0, sum(wrap)/len(wrap) - sum(inner)/len(inner))

def check_texture_set(t):
    sizes = {tuple(m['size']) for m in t['maps']}
    need(len(sizes) == 1, 'LII_COLOR_SPACE', 'maps must share a size')
    for m in t['maps']:
        if m['role'] == 'base_color': need(m['colorSpace'] != 'raw', 'LII_COLOR_SPACE', 'colour map marked raw')
        else: need(m['colorSpace'] == 'raw', 'LII_COLOR_SPACE', m['role'] + ' must be raw')
        if m['role'] == 'normal': need('normalConvention' in m, 'LII_COLOR_SPACE', 'normal convention missing')
        if m['role'] == 'displacement': need('rangeM' in m, 'LII_INPUT', 'displacement needs metres')

def thin_film_um(nm):
    return {'thin_film_weight': 1.0 if nm > 0 else 0.0, 'thin_film_thickness': nm / 1000.0}

# ---- cameras. Pixel (i,j) has its centre at (i+.5, j+.5), origin top left, camera looks down -Z, Y up.
def project(cam, p):
    m = cam['worldToCamera']
    x, y, z = (sum(m[r*4+c] * v for c, v in enumerate(list(p) + [1])) for r in range(3))
    need(z < 0, 'LII_INPUT', 'behind camera')
    return cam['cx'] + cam['fx'] * x / -z, cam['cy'] - cam['fy'] * y / -z, -z

def unproject(cam, u, v, depth):
    """Rigid worldToCamera only (row-major, orthonormal rotation)."""
    m = cam['worldToCamera']
    c = ((u - cam['cx']) * depth / cam['fx'], -(v - cam['cy']) * depth / cam['fy'], -depth)
    d = [c[r] - m[r*4+3] for r in range(3)]
    return [sum(m[r*4+k] * d[r] for r in range(3)) for k in range(3)]

def shot_to_lom(p_mm): x, y, z = p_mm; return [x/1000, z/1000, -y/1000]  # same as lom_lpi.shot_to_lom
def lom_to_shot(p): x, y, z = p; return [x*1000, -z*1000, y*1000]

# ---- evaluation
def verdict(metric, value, confidence):
    if value is None: return 'not_run'
    if metric['calibrationSet'] is None or confidence is None or confidence < metric['minConfidence']: return 'abstain'
    ok = value >= metric['threshold'] if metric['direction'] == 'min' else value <= metric['threshold']
    return 'pass' if ok else 'fail'

def correct(candidates, budget, cost_each, min_gain=0.01, patience=2, drift_max=0.0, override=None):
    """candidates: [{'id','score'|None,'drift'}]. drift = fraction of protected pixels changed."""
    best, stale, spent, n = None, 0, 0.0, 0
    for c in candidates:
        if override == 'stop': reason = 'manual_override'; break
        if n >= budget['iterations']: reason = 'iteration_budget'; break
        if spent + cost_each > budget['cost']: reason = 'cost_budget'; break
        n += 1; spent += cost_each
        usable = c['score'] is not None and c['drift'] <= drift_max
        if usable and (best is None or c['score'] >= best['score'] + min_gain): best, stale = c, 0
        else: stale += 1
        if stale >= patience: reason = 'no_progress'; break
    else: reason = 'exhausted'
    return {'best': best and best['id'], 'iterations': n, 'spent': spent, 'reason': reason, 'approved': False}

def propagate(views, changed_identity):
    """A changed identity marks every dependent view stale; nothing is regenerated or overwritten."""
    return [dict(v, stale=True) if v['identity']['id'] == changed_identity else v for v in views]

def redact(text):
    import re
    text = re.sub(r'data:[^\s"]+', '[data]', text)
    text = re.sub(r'(/[\w.\- ]+){2,}', '[path]', text)
    text = re.sub(r'\b(sk|key|token)[-_=:][\w-]{6,}', '[secret]', text, flags=re.I)
    return text[:200]
