"""Pinned HTTPS transport to the existing authenticated Lightek brain endpoint."""
import http.client
import json
import os
import re
import ssl
import stat
from urllib.parse import urlsplit

# No capability name, host or authorization header comes from a project.
CALLS = {
    'lsi.optics': ('nevaeh.brain.lsi.optics','Calculate lens focus limits in metres.',
                   dict(focal_length_mm=50,aperture_f_num=2.8,subject_distance_m=3)),
    'lsi.acoustics': ('nevaeh.brain.lsi.acoustics','Estimate room reverberation.',
                      dict(length_m=6,width_m=4,height_m=3,avg_absorption_coeff=0.4)),
    'lsi.kinematics': ('nevaeh.brain.lsi.kinematics','Predict the wrist position for a two-segment arm.',
                       dict(upper_arm_m=0.3,forearm_m=0.25,shoulder_deg=0,elbow_deg=90)),
    'lsi.lighting': ('nevaeh.brain.lsi.lighting','Estimate illumination from fixture output.',
                     dict(room_area_m2=30,luminaire_lumens=2000,luminaire_count=6)),
    'lti.languages': ('nevaeh.brain.lti.languages','Discover language support from the LTI engine.',{}),
    'lmi.channels': ('nevaeh.brain.lmi.channels','Discover marketing channels from LMI.',{}),
    'lmi.experiment': ('nevaeh.brain.lmi.experiment','Compare aggregate rates without inferring causation.',
                       dict(projected=0.15,observed=0.16,control=0.10)),
    'lmi.brief': ('nevaeh.brain.lmi.brief','Prepare a draft announcement from supplied facts for review.',
                  dict(organization='Lightek',facts=['Granny is an original Studio character.'])),
    'lfi.reserves': ('money.brain.lfi.reserves','Estimate reserve gaps with money permission.',
                     dict(cash_balance='500',monthly_income='1000',monthly_essential_expenses='250')),
    'discovery.decompose': ('nevaeh.brain.discovery.decompose','Break a production question into subproblems.',
                            dict(problem='Review Granny on the veranda',concepts=['voice','lighting','acting'])),
    'discovery.compare': ('nevaeh.brain.discovery.compare','Test a hypothesis without promoting the result.',
                          dict(observed=0.8,baseline=0.7,samples=20)),
    'nerdGang.coverage': ('nevaeh.brain.nerd_gang.coverage','Estimate gaps from anonymous skill levels 0–5. No dispatch.',
                          dict(skills=['animation','voice'],roster=[dict(animation=4,voice=3),dict(animation=3)])),
    'brain.profile': ('nevaeh.brain.profile', 'Read the Nevaeh identity profile.', {}),
    'brain.catalog': ('nevaeh.brain.catalog', 'Discover site engine and authorization contracts.', {}),
    'brain.experience': ('nevaeh.brain.experience', 'Recall authorized experience receipts.', {}),
    'lti.optimizeGcd': ('nevaeh.brain.lti.gcd', 'Run the native LTI Euclidean engine.', dict(a=48,b=18)),
    'lsi.power': ('nevaeh.brain.lsi.power', 'Model power and battery use.',
                  dict(voltage_v=12,current_a=5,active_hours_per_day=10,battery_wh=1000)),
    'lmi.adEconomics': ('money.brain.lmi.ad_economics', 'Compute ad economics with money permission.',
                        dict(spend_usd='100',gross_revenue_usd='400',gross_margin_rate='0.5')),
    'lfi.forecast': ('money.brain.lfi.cashflow', 'Forecast cash flow with money permission.',
                     dict(monthly_income='500',monthly_expenses='100',starting_cash='1000',months=3)),
    'lfi.participation': ('money.participation.goal', 'Project participation without funding rewards.',
                          dict(current_progress='10',target_objective='100',avg_reward_per_unit='5',
                               max_units_per_period=10,periods_remaining=3,opt_out_categories=[])),
    'lrsi.evaluateGcd': ('nevaeh.brain.lrsi.evaluate_gcd', 'Measure LTI against held-out inputs without promotion.',
                         dict(a=48,b=18)),
    'li.solve': ('nevaeh.brain.li.solve', 'Solve a typed problem in your own private LI client.',
                 dict(client_key='YOUR_CLIENT_UUID',problem=dict(goal=dict(concept='area'),
                      givens=[dict(concept='width',value='2'),dict(concept='length',value='3')]))),
    'nerdGang.inventory': ('nevaeh.brain.nerd_gang.status', 'Inventory authorized installations and clients.', {}),
    'brain.operatingPlan': ('money.brain.operating_plan', 'Compose LTI, LSI, LMI and LFI under money policy.',
        dict(starting_cash='1000',other_monthly_income='500',other_monthly_expenses='100',
             monthly_ad_spend='100',monthly_ad_revenue='400',monthly_cloud_cost='50',
             cpu_utilization='0.5',memory_utilization='0.6',growth_factor='1.5',
             optimization_headroom_pct='20',voltage_v='12',current_a='5',active_hours_per_day='10',
             battery_wh='1000',electricity_usd_kwh='0.20',gross_margin_rate='0.5',months=3))
}


def session():
    path = os.environ.get('LIGHTEK_STUDIO_SITE_SESSION')
    if not path:
        raise ValueError('No site session configured. Connect an authorized Lightek site session.')
    try:
        with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as stream:
            info = os.fstat(stream.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077 or info.st_size > 16384:
                raise ValueError
            data = json.loads(stream.read(16385))
        url = urlsplit(data['origin'])
        if (url.scheme!='https' or not url.hostname or url.username is not None or url.path or
                url.query or url.fragment or data['origin']!='https://'+url.netloc):
            raise ValueError
        for field in ('cookie','csrf'):
            if not re.fullmatch(r'[ -~]{1,8192}',data[field]):
                raise ValueError
        return url.hostname, url.port or 443, data
    except (AttributeError, KeyError, OSError, TypeError, ValueError):
        raise ValueError('Expected a private owner-only Lightek HTTPS session file.') from None


def invoke(selector, payload):
    capability, _, example = CALLS[selector]
    if payload.keys()!=example.keys():
        raise ValueError('Unexpected site capability arguments.')
    if selector=='li.solve' and payload['client_key']==example['client_key']:
        raise ValueError('Choose an owned LI client.')
    body = json.dumps(dict(capability=capability,payload=payload),allow_nan=False).encode()
    if len(body)>16384:
        raise ValueError('Site inputs too large.')
    host, port, auth = session()
    conn = http.client.HTTPSConnection(host,port,context=ssl.create_default_context(),timeout=30)
    try:
        conn.request('POST','/api/nevaeh/execute',body,{'Content-Type':'application/json',
            'Accept':'application/json','Origin':auth['origin'],'Cookie':auth['cookie'],'X-CSRF-Token':auth['csrf']})
        response = conn.getresponse()
        if response.status!=200:
            raise ValueError('Site refused the request (HTTP %d). Check session, permissions and inputs.' % response.status)
        raw = response.read(2_000_001)
        if len(raw)>2_000_000:
            raise ValueError('Site result too large.')
        data = json.loads(raw)
        if (not isinstance(data,dict) or data.get('capability')!=capability or
                data.get('status')!='completed' or not isinstance(data.get('result'),(dict,list))):
            raise ValueError('Unverified site response.')
        return data['result']
    except (OSError, http.client.HTTPException, UnicodeError, json.JSONDecodeError, RecursionError):
        raise ValueError('Could not verify the site connection or response.') from None
    finally:
        conn.close()
