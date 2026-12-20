"""Translate validated multimedia delivery fields to local encoder arguments."""
MIME={'mp4':'video/mp4','mov':'video/quicktime','webm':'video/webm','mkv':'video/x-matroska'}
CODECS={'h264':'libx264','hevc':'libx265','prores':'prores_ks','vp9':'libvpx-vp9','av1':'libaom-av1'}

def encoding(master=None, threads=2):
    master=master or {}
    container=master.get('container','mp4')
    codec=master.get('codec','h264')
    depth=master.get('bitDepth','eight')
    chroma=master.get('chroma','yuv420')
    bitrate=master.get('bitrate',12000)
    if (container not in MIME or codec not in CODECS or depth not in ('eight','ten','twelve')
        or chroma not in ('yuv420','yuv422','yuv444') or type(bitrate)!=int or not 1<=bitrate<=1000000
        or type(threads)!=int or not 1<=threads<=8):
        raise ValueError('Invalid multimedia encoding settings.')
    if (container=='webm' and codec not in ('vp9','av1') or codec=='prores' and container!='mov'
        or container=='mov' and codec not in ('h264','hevc','prores')
        or container=='mp4' and codec=='vp9'):
        raise ValueError('Choose a compatible container and encoder.')
    if codec=='prores' and (depth!='ten' or chroma=='yuv420'):
        raise ValueError('Choose ten-bit 4:2:2 or 4:4:4 for ProRes.')
    if codec=='h264' and depth=='twelve':
        raise ValueError('Choose 8 or 10 bit H.264.')
    fmt=chroma+'p'+{'eight':'','ten':'10le','twelve':'12le'}[depth]
    args=['-c:v',CODECS[codec],'-threads',str(threads),'-pix_fmt',fmt]
    if codec!='prores':args+=['-b:v',str(bitrate)+'k']
    if codec=='av1':args+=['-cpu-used','6']
    if codec=='hevc':args+=['-x265-params','pools=none:frame-threads=1']
    args+=['-c:a','libopus' if container=='webm' else 'aac','-b:a','160k']
    if container in ('mov','mp4'):args+=['-movflags','+faststart']
    return container,args
