"""Render resolved utterance lanes into PCM, then derive timing metadata."""

from array import array
import math
import random
import sys
import wave

from . import utterance, voice_engine
from .voice_score import OUTPUT_RATE, eq, read_mono, tempo_filters


def syllable_peak(mark, milliseconds):
    a,b=mark.get("start",0),mark.get("end",0)
    return math.sin(math.pi*(milliseconds-a)/(b-a)) if a<milliseconds<b else 0.


def native_pace(segment):
    return max(90,min(255,round(39*sum(point[1] for point in segment.rate)/len(segment.rate))))


def timbre_samples(samples, timbre):
    bands = tuple(timbre["eq"])
    voice = timbre["phonation"]
    if voice=="modal" and not timbre.get("gain") and not any(bands):
        return samples
    rng = random.Random(560)
    processed = array("h")
    low = high = 0.
    gain = 10**(timbre.get("gain",0)/20)
    for i,x in enumerate(samples):
        y = float(x)
        if voice=="airy":
            y = .69*y + rng.uniform(-1,1)*min(260,abs(x)*.16)
        elif voice=="soft":
            y = .84*y
        elif voice=="pressed":
            y = 18700*math.tanh(y/15700)
        elif voice=="rough":
            y *= .80+.18*math.sin(i*math.tau*37/OUTPUT_RATE)
        elif voice=="vibrato":
            y *= .96+.034*math.sin(i*math.tau*5.4/OUTPUT_RATE)
        elif voice=="bandlimited":
            low += .085*(y-low)
            high += .54*((y-low)-high)
            y = high
        processed.append(round(min(32767,max(-32768,y*gain))))
    return eq(processed,bands)


def processed_audio(segment, file, ffmpeg, rubberband):
    with wave.open(str(file),"rb") as wav:
        hz = wav.getframerate()
        source_seconds = wav.getnframes()/hz
    duration = (segment.end-segment.start)/1000 if segment.timing=="fixed" else 0
    # If an operator authors syllable spans or rates on a natural event, honor
    # the exact span but let the original provider shape the phonemes.
    tempo = source_seconds/duration if duration else 1.
    if not ffmpeg and (duration or (segment.pitch_authored or any(mark.get("pitch_offset") for mark in segment.syllables))
                       or segment.timbre.get("formant")):
        raise ValueError("FFmpeg is required for fitted duration, authored pitch or formant shift.")
    if not ffmpeg:
        return read_mono(file)
    written = file.with_name(file.stem+"-performance.wav")
    marks = segment.syllables
    seconds = segment.end-segment.start
    syllable_rate = (utterance.OWNERS.index(utterance.lane_source(segment,"syllables")) >=
                     utterance.OWNERS.index(utterance.lane_source(segment,"rate")))

    def lanes(at):
        pitch = utterance.sample_curve(segment.pitch,at)
        speed = utterance.sample_curve(segment.rate,at)
        if marks:
            mark = next((m for m in marks if m.get("start",0)<=at*seconds<m.get("end",0)),None)
            if mark:
                accent=syllable_peak(mark,at*seconds)
                pitch += (mark.get("pitch_offset",0)+2.6*max(0,mark["emphasis"]-.45))*accent
                if segment.prescribed and syllable_rate:
                    speed = float(mark.get("rate",speed))
        return pitch, speed

    formant = math.pow(2,segment.timbre.get("formant",0)/12)
    filters = [f"asetrate={round(hz*formant)}",f"aresample={hz}"] if formant != 1 else []
    if rubberband:
        base = tempo/formant
        samples = [lanes(i/32) for i in range(32)]
        average = sum(rate for _,rate in samples)/len(samples)
        at0,s0 = lanes(0)
        first_speed = base*max(.68,min(1.45,s0/average))
        commands = []
        command_file = file.with_name(file.stem+"-cmd.txt")
        total = source_seconds / formant
        count = max(2,min(160,math.ceil(total/.025)))
        for i in range(1,count):
            fraction = i/count
            at,s = lanes(fraction)
            speed = base*max(.68,min(1.45,s/average))
            commands.append(f"{total*fraction:.6f} rubberband@perf pitch {2**(at/12)/formant:.8f}, "
                            f"rubberband@perf tempo {speed:.8f};")
        command_file.write_text("\n".join(commands),encoding="ascii")
        filters.extend([f"asendcmd=f={command_file.name}",
                        f"rubberband@perf=tempo={first_speed:.8f}:pitch={2**(at0/12)/formant:.8f}:formant=preserved"])
    else:
        if formant != 1:
            raise ValueError("Formant shifting requires FFmpeg with Rubber Band.")
        ratio = 2**(utterance.sample_curve(segment.pitch,.23)/12)
        if abs(ratio-1)>.001:
            filters.extend([f"asetrate={round(hz*ratio)}",f"aresample={hz}"])
        filters.extend(tempo_filters(tempo/ratio))
    if not filters:
        return read_mono(file)
    voice_engine.run([ffmpeg,"-v","error","-nostdin","-i",file,"-af",",".join(filters),"-ac",1,
                      "-ar",OUTPUT_RATE,"-c:a","pcm_s16le",written],cwd=file.parent)
    return read_mono(written)


def envelope(segment, samples):
    length=max(1,len(samples)-1)
    weight = segment.end-segment.start
    marks = iter(segment.syllables)
    mark = next(marks,None)
    output=array("h")
    previous=low=0.
    rng=random.Random(591)
    breathiness=segment.expression.get("breathiness",0)
    tension=segment.expression.get("tension",0)
    for i,sample in enumerate(samples):
        fraction=i/length
        position=fraction*weight
        while mark and position>=mark.get("end",weight):
            mark=next(marks,None)
        db=utterance.sample_curve(segment.loudness,fraction)
        articulation=segment.articulation
        if mark and position>=mark.get("start",0):
            db += (mark["emphasis"]-.45)*4*syllable_peak(mark,position) + mark.get("gain_db",0)
            articulation = mark.get("articulation",articulation)
        gain=10**(db/20)
        y=sample+(sample-previous)*(.52*(articulation-.50)+.12*tension)
        # Level-responsive tilt pivots around roughly 1 kHz.
        low += .24*(y-low)
        tilt = max(-.35,min(.45,db*.042))
        y = low*(1-tilt*.52)+(y-low)*(1+tilt)
        if breathiness:
            y += rng.uniform(-1,1)*breathiness*min(900,abs(y)*.17)
        previous=sample
        output.append(round(min(32767,max(-32768,y*gain))))
    return output


def pause_samples(milliseconds, category):
    count = round(OUTPUT_RATE*milliseconds/1000)
    if category!="breath":
        return array("h",[0])*count
    rng=random.Random(184)
    noise=0.
    data=array("h")
    for i in range(count):
        noise=.74*noise+.26*rng.uniform(-1,1)
        fade=math.sin(math.pi*i/max(1,count-1))**1.6
        data.append(round(470*noise*fade))
    return data


def compile_wave(graph,wavs,destination,ffmpeg,rubberband):
    data=array("h")
    audio=iter(wavs)
    applied=[]
    last=0.
    for event in graph.segments:
        if event.start>last:
            data.extend(pause_samples(event.start-last,"rest"))
        lo=len(data)*1000/OUTPUT_RATE
        if event.kind=="pause":
            data.extend(pause_samples(event.end-event.start,"breath" if event.fill=="breath-noise" else "rest"))
            hi=len(data)*1000/OUTPUT_RATE
            applied.append({"kind":"pause","pause":event.pause,"fill":event.fill,"start":lo,"end":hi,
                            "text":"","start_seconds":lo/1000,"end_seconds":hi/1000})
        else:
            data.extend(pause_samples(event.breath.get("before",0),"breath"))
            lo=len(data)*1000/OUTPUT_RATE
            spoken=processed_audio(event,next(audio),ffmpeg,rubberband)
            if event.timing=="fixed":
                count=round((event.end-event.start)*OUTPUT_RATE/1000)
                spoken=spoken[:count]
                spoken.extend(pause_samples(max(0,count-len(spoken))*1000/OUTPUT_RATE,"rest"))
            spoken=timbre_samples(envelope(event,spoken),event.timbre)
            data.extend(spoken)
            hi=len(data)*1000/OUTPUT_RATE
            applied.append({"kind":"speech","text":event.text,"start":lo,"end":hi,
                            "start_seconds":lo/1000,"end_seconds":hi/1000,
                            "pitch_semitones":event.pitch[0][1]})
            data.extend(pause_samples(event.breath.get("after",0),"breath"))
        last=event.end
    if sys.byteorder=="big":
        data.byteswap()
    with wave.open(str(destination),"wb") as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(OUTPUT_RATE)
        output.writeframes(data.tobytes())
    return applied


def loudness_report(ffmpeg, path, filter_spec):
    import json
    import re
    import subprocess

    try:
        result = subprocess.run([ffmpeg,"-hide_banner","-nostdin","-v","info","-i",str(path),
                                 "-af",filter_spec+":print_format=json","-f","null","-"],
                                capture_output=True,text=True,timeout=120,check=False)
    except subprocess.TimeoutExpired as error:
        raise ValueError("Loudness analysis timed out.") from error
    blocks = re.findall(r'\{[^{}]*"input_i"[^{}]*\}',result.stderr,re.S)
    if result.returncode or not blocks:
        raise ValueError("FFmpeg loudnorm could not analyze the take.")
    return json.loads(blocks[-1])


def normalize_take(ffmpeg, path, settings):
    if not settings:
        return {}
    if not ffmpeg:
        raise ValueError("FFmpeg is required for take loudness normalization.")
    target, peak = settings["lufs"], settings["true_peak"]
    options = f"loudnorm=I={target}:TP={max(-9,peak-.25)}:LRA=11"
    measured = loudness_report(ffmpeg,path,options)
    if not math.isfinite(float(measured["input_i"])):
        return {"target_lufs":target,"target_dbtp":peak,"warning":"Take too short or quiet for gated LUFS measurement."}
    measured_options = ":".join(f"{key}={measured[source]}" for key,source in (
        ("measured_I","input_i"),("measured_TP","input_tp"),("measured_LRA","input_lra"),
        ("measured_thresh","input_thresh"),("offset","target_offset")))
    finished = path.with_name(path.stem+"-normalized.wav")
    details = voice_engine.audio_details(path)
    count = round(details["duration_seconds"]*OUTPUT_RATE)
    voice_engine.run([ffmpeg,"-v","error","-nostdin","-y","-i",path,"-af",
                      f"{options}:{measured_options}:linear=true,aresample={OUTPUT_RATE},"
                      f"apad=whole_len={count},atrim=end_sample={count}",
                      "-c:a","pcm_s16le",finished])
    final = loudness_report(ffmpeg,finished,options)
    for _ in range(2):
        difference=target-float(final["input_i"])
        if not math.isfinite(difference) or abs(difference)<=.8 or abs(difference)>12:
            break
        # The R128 gain can miss a target on short, peaky dialogue. Use a
        # bounded gain correction and an oversampled limiter, then remeasure.
        limited=finished.with_name(path.stem+"-limited.wav")
        limit=10**((peak-.25)/20)
        chain=(f"volume={difference:.3f}dB,aresample=192000,"
               f"alimiter=limit={limit:.7f}:attack=5:release=50:level=0:latency=1,"
               f"aresample={OUTPUT_RATE},apad=whole_len={count},atrim=end_sample={count}")
        voice_engine.run([ffmpeg,"-v","error","-nostdin","-y","-i",finished,"-af",chain,
                          "-c:a","pcm_s16le",limited])
        limited.replace(finished)
        final=loudness_report(ffmpeg,finished,options)
    true_peak = float(final["input_tp"])
    if true_peak>peak:
        correction = peak-true_peak-.10
        voice_engine.run([ffmpeg,"-v","error","-nostdin","-y","-i",finished,"-af",
                          f"volume={correction}dB","-c:a","pcm_s16le",path])
        final = loudness_report(ffmpeg,path,options)
    else:
        finished.replace(path)
    actual, true_peak = float(final["input_i"]),float(final["input_tp"])
    if true_peak>peak:
        raise ValueError("Measured true peak exceeds the requested ceiling.")
    warning = "" if abs(actual-target)<=1 else "Take missed the LUFS target by more than 1 LU."
    return {"target_lufs":target,"target_dbtp":peak,
            "integrated_lufs":actual if math.isfinite(actual) else None,
            "true_peak_dbtp":true_peak if math.isfinite(true_peak) else None,"warning":warning}


def duration_ratio(segment, path):
    if segment.timing != "fixed":
        return 1.
    duration = voice_engine.audio_details(path)["duration_seconds"]
    return duration*1000/(segment.end-segment.start)


def render_flags(segment, path):
    pitch=max(abs(value) for _,value in segment.pitch)
    pitch += max((abs(mark.get("pitch_offset",0))+2.6*max(0,mark["emphasis"]-.45)
                  for mark in segment.syllables),default=0.)
    rate=duration_ratio(segment,path)
    formant=abs(segment.timbre.get("formant",0))
    rates=[value for _,value in segment.rate]
    mean=sum(rates)/len(rates)
    low=rate*max(.68,min(rates)/mean)
    high=rate*min(1.45,max(rates)/mean)
    flags=[]
    for kind,value,limit,flagged in (
        ("pitch",round(pitch,3),3,pitch>3),
        ("formant",round(formant,3),2,formant>2),
        ("tempo",[round(low,3),round(high,3)],[.8,1.25],low<.8 or high>1.25),
    ):
        if flagged:
            flags.append({"segment_id":segment.id,"kind":kind,"value":value,"review_limit":limit})
    return flags
