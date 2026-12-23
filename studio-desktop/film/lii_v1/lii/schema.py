"""Stdlib validator for the JSON Schema 2020-12 subset LII uses. Unknown keywords are an error, never ignored."""
import json, math, re
from pathlib import Path

DIR = Path(__file__).resolve().parent.parent / 'schemas'
DOCS = {p.name: json.loads(p.read_text(encoding='utf-8')) for p in sorted(DIR.glob('*.schema.json'))}
KNOWN = {'$ref','type','properties','required','additionalProperties','propertyNames','enum','const','pattern',
         'minLength','maxLength','minimum','maximum','minItems','maxItems','items','oneOf','anyOf','allOf','if','then'}

def resolve(ref, doc):
    name, _, pointer = ref.partition('#')
    name = name or doc
    node = DOCS[name]
    for part in pointer.strip('/').split('/'):
        node = node[part]
    return node, name

def _type(v, t):
    if t == 'object': return isinstance(v, dict)
    if t == 'array': return isinstance(v, list)
    if t == 'string': return isinstance(v, str)
    if t == 'boolean': return isinstance(v, bool)
    if t == 'null': return v is None
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v): return False
    return t == 'number' or float(v).is_integer()

def _same(a, b):
    return a == b and isinstance(a, bool) == isinstance(b, bool)

def errors(v, s, doc, at='$'):
    unknown = set(s) - KNOWN
    if unknown: raise ValueError('Unsupported schema keyword: %s' % unknown)
    out = []
    if '$ref' in s:
        node, d = resolve(s['$ref'], doc); out += errors(v, node, d, at)
    if 'type' in s and not _type(v, s['type']): return out + ['%s: expected %s' % (at, s['type'])]
    if 'const' in s and not _same(v, s['const']): out.append('%s: must equal %r' % (at, s['const']))
    if 'enum' in s and not any(_same(v, e) for e in s['enum']): out.append('%s: not in enum' % at)
    if isinstance(v, str):
        if 'pattern' in s:
            p = s['pattern'][:-1] + r'\Z' if s['pattern'].endswith('$') else s['pattern']
            if not re.search(p, v): out.append('%s: pattern' % at)
        if len(v) < s.get('minLength', 0) or len(v) > s.get('maxLength', 1 << 30): out.append('%s: length' % at)
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        if 'minimum' in s and v < s['minimum']: out.append('%s: below minimum' % at)
        if 'maximum' in s and v > s['maximum']: out.append('%s: above maximum' % at)
    if isinstance(v, list):
        if len(v) < s.get('minItems', 0) or len(v) > s.get('maxItems', 1 << 30): out.append('%s: item count' % at)
        if 'items' in s:
            for i, x in enumerate(v): out += errors(x, s['items'], doc, '%s/%d' % (at, i))
    if isinstance(v, dict):
        props = s.get('properties', {})
        out += ['%s: missing %s' % (at, k) for k in s.get('required', []) if k not in v]
        for k, x in v.items():
            if 'propertyNames' in s: out += errors(k, s['propertyNames'], doc, '%s/<key>' % at)
            if k in props: out += errors(x, props[k], doc, '%s/%s' % (at, k))
            else:
                extra = s.get('additionalProperties', True)
                if extra is False: out.append('%s: unknown property %s' % (at, k))
                elif isinstance(extra, dict): out += errors(x, extra, doc, '%s/%s' % (at, k))
    for sub in s.get('allOf', []): out += errors(v, sub, doc, at)
    for key in ('oneOf', 'anyOf'):
        if key in s:
            n = sum(not errors(v, sub, doc, at) for sub in s[key])
            if n == 0 or (key == 'oneOf' and n != 1): out.append('%s: %s matched %d' % (at, key, n))
    if 'if' in s and not errors(v, s['if'], doc, at): out += errors(v, s.get('then', {}), doc, at)
    return out

def validate(value, ref):
    """ref is 'lai-asset#revision'."""
    name, d = ref.split('#')
    file = name + ".v1.schema.json"
    return errors(value, DOCS[file]['$defs'][d], file)
