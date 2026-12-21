"""Inspect the decoded delivery. Keep technical evidence separate from art approval."""
import json
import math
import subprocess


def review(master, doc, settings, metrics, executable='ffmpeg'):
    policy = next((r['values'] for r in reversed(doc.get('lmmi',{}).get('specifications',[]))
                   if r['kind']=='LMMI.ProductionIntelligence'), None)
    if not policy:
        return None
    report = {'status':'unverified','issues':[]}
    issues = report['issues']
    if metrics:report['performance']=performance_review(doc,metrics)
    try:
        args = [executable,'-nostdin','-hide_banner','-nostats','-xerror','-i',str(master),
                '-map','0:v:0','-map','0:a:0','-af','loudnorm=print_format=json',
                '-vf','blackdetect=d=0.3:pix_th=0.03:pic_th=0.99','-progress','pipe:1','-f','null','-']
        result = subprocess.run(args,capture_output=True,text=True,timeout=180,check=True)
        frames = [int(row[6:]) for row in result.stdout.splitlines() if row.startswith('frame=')][-1]
        data = json.loads(result.stderr[result.stderr.rindex('{'):].split('}',1)[0]+'}')
        lufs,peak = float(data['input_i']),float(data['input_tp'])
        report.update(frames=frames,lufs=lufs if math.isfinite(lufs) else None,
                      peakDbtp=peak if math.isfinite(peak) else None)
        if frames!=settings['count'] or len(metrics)!=frames:
            issues.append('Frame count mismatch. Check the sequence frame rate and edit range.')
        if 'black_start:' in result.stderr:
            issues.append('Black interval of at least 300 ms. Check intentional fades and missing shots.')
        if not math.isfinite(lufs) or not math.isfinite(peak):
            issues.append('Audio below the measurement gate. Check muted sources.')
        else:
            if policy['levelMode']=='loudness' and abs(lufs-policy['targetLufs'])>1:
                issues.append('Loudness outside tolerance. Check mix headroom and the loudness target.')
            if peak>policy['ceiling']+.1:
                issues.append('Encoded peak above ceiling. Reduce the mastering ceiling and render again.')
        flagged=[i for i,m in enumerate(metrics) if m.get('review')=='checkExposure']
        report['exposureFrames']=flagged
        if flagged:
            issues.append('Review exposure starting at frame '+str(flagged[0])+'.')
        report['status']='review' if issues else 'technicalPass'
    except (OSError,subprocess.SubprocessError,ValueError,KeyError,IndexError):
        issues.append('Master verification unavailable. Confirm FFmpeg has loudnorm and blackdetect.')
    return report


def performance_review(doc, metrics):
    frames=[m['acting'] for m in metrics if isinstance(m.get('acting'),dict)]
    if not frames:
        return {}
    result={}
    audit=metrics[0].get('audition') or {}
    for k in ('sungPitch','voiceBedBalance','leadDb','tones'):
        if k in audit:result[k]=audit[k]
    if len(frames)<2 or not all(isinstance(f.get(k),(float,int)) for f in frames
                               for k in ('time','gaze','yaw','jaw','seal','smile')):
        return result
    first=frames[0]
    eyes=next((f['time'] for f in frames if f['gaze']<first['gaze']*.5),None)
    head=next((f['time'] for f in frames if abs(f['yaw']-first['yaw'])>4),None)
    if eyes is not None and head is not None:
        result['gazeLeadMs']=round((head-eyes)*1000)
        result['gazeLead']='pass' if 80<=result['gazeLeadMs']<=150 else 'review'
    result['smileChange']='pass' if max(f['smile'] for f in frames)-first['smile']>.2 else 'review'
    contacts=[]
    for row in doc['lmmi']['specifications']:
        if row['kind']!='LMMI.GlottalPhonationModel':continue
        take=doc.get('lmmiTakes',{}).get(row['id'])
        if not take or not take.get('phones'):continue
        start=0
        for phone,stop in take['phones']:
            if phone in ('m','b','p'):
                center=row['values']['start']+(start+stop)/2/take['rate']
                contacts.append(any(abs(f['time']-center)<=1.01*doc['duration']/len(metrics)
                                    and f['seal']>=.95 and f['jaw']<=.05 for f in frames))
            start=stop
    if contacts:
        result['mouthClosure']='pass' if all(contacts) else 'review'
        result['sealedPhones']=sum(contacts)
        result['expectedContacts']=len(contacts)
    return result
