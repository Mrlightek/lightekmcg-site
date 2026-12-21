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
