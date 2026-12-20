"""Check short RecapStudio AI exports against local picture and sound originals.

python tests/check_editorial_export.py --root APP_ROOT --ffmpeg PATH TIMELINE.json ...
Each argument is a saved AI timeline, or a test snapshot containing its 'tl'.
Requires numpy, Pillow and FFmpeg. Writes nothing and makes no provider requests.
"""
import argparse
from functools import lru_cache
import json
from math import floor
from pathlib import Path
import subprocess

import numpy as np
from PIL import Image, ImageOps

RATE = 16000


def round_frame(n):
    return floor(n + .5)


def decode(file, *args):
    return subprocess.check_output([cfg.ffmpeg, '-nostdin', '-v', 'error', '-threads', '2',
                                    '-protocol_whitelist', 'file', '-i', str(file),
                                    '-t', '90', *args, '-threads', '1', 'pipe:1'], timeout=90)


@lru_cache(maxsize=4)
def pictures(file, fps, width, height):
    data = decode(file, '-an', '-vf', f'fps={fps},scale={width}:{height}:flags=area',
                  '-pix_fmt', 'gray', '-f', 'rawvideo')
    return np.frombuffer(data, dtype=np.uint8).reshape(-1, height, width)


@lru_cache(maxsize=4)
def samples(file):
    data = decode(file, '-vn', '-af', 'aresample=async=1:first_pts=0',
                  '-ac','1','-ar',str(RATE),'-f','f32le')
    return np.frombuffer(data, dtype='<f4').astype(float)


def offset(movie, source, start, edit, duration):
    # Estimate delay via local normalized cross-correlation, including the actual
    # BGM and loudness processing. The first difference suppresses low music beds.
    count, pad = round_frame(duration * RATE), int(.25 * RATE)
    a, b = round_frame(start * RATE), round_frame(edit * RATE)
    x = samples(source)[a:a+count]
    y = np.pad(samples(movie),pad)[b:b+len(x)+2*pad]
    if len(x) < RATE // 10 or np.std(x) < .0001:
        return None
    best = (-1, 0)
    for ref, mix in ((x, y), (np.diff(x), np.diff(y))):
        ref = ref - ref.mean()
        n = 1 << (len(mix)+len(ref)).bit_length()
        scores = np.fft.irfft(np.fft.rfft(mix,n)*np.fft.rfft(ref[::-1],n),n)[len(ref)-1:len(mix)]
        sums = np.insert(np.cumsum(mix*mix),0,0)
        norm = np.maximum(1e-10,(sums[len(ref):]-sums[:-len(ref)])*(ref@ref))
        scores /= np.sqrt(norm)
        i = int(np.argmax(scores))
        best = max(best, (float(scores[i]), round((i-pad)*1000/RATE,2)))
    return {'correlation':round(best[0], 3), 'lagMs':best[1]}


def image_fit(image, media, progress, w, h):
    # Reconstruct the editor's geometry at this exact frame from the source.
    mode = media.get('kenBurns')
    zoom, pan = {
        'zoom-in':(1+.08*progress, 0), 'zoom-out':(1.09-.08*progress, 0),
        'pan-left':(1.08, .025-.05*progress), 'pan-right':(1.08, .05*progress-.025),
    }.get(mode,(1,0))
    size = min if media.get('fit') == 'contain' else max
    k = size(w/image.width,h/image.height)
    x = w/2 + ((w-image.width*k)*media.get('focusX',.5) + w*(pan-.5))*zoom
    y = h/2 + ((h-image.height*k)*media.get('focusY',.45) - h*.5)*zoom
    inv = 1 / (k*zoom)
    view = image.transform((w,h), Image.Transform.AFFINE,
                           (inv,0,-x*inv,0,inv,-y*inv), Image.Resampling.BILINEAR)
    yy, xx = np.ogrid[:h,:w]
    visible = (xx>x+1)&(xx<x+image.width*k*zoom-2)&(yy>y+1)&(yy<y+image.height*k*zoom-2)
    return np.asarray(view), visible


def score(x, y, visible):
    a = x[visible].astype(float)
    b = y[visible].astype(float)
    if a.size < 128:
        raise ValueError('Too little of the source is visible for an automatic check')
    a -= a.mean()
    b -= b.mean()
    return float(np.sum(a*b)/np.sqrt(max(1e-10,np.sum(a*a)*np.sum(b*b))))


def checked(parent, name):
    file = (parent/name).resolve(strict=True)
    if not file.is_relative_to(parent.resolve()) or not file.is_file():
        raise ValueError('Test file outside selected project')
    return file


def run(snapshot):
    data = json.loads(snapshot.read_text(encoding='utf-8-sig'))
    tl = data.get('tl',data)
    movie = checked(cfg.root/'out',tl['editorial']['outputName'])
    fps = tl['fps']
    w, h = 160, round_frame(160*tl['height']/tl['width'])
    total = sum(round_frame(scene['durationSec']*fps) for scene in tl['scenes'])
    if total > 90*fps:
        raise ValueError('Only for short test exports (up to 90 seconds)')
    output = pictures(movie,fps,w,h)
    if len(output) != total:
        raise ValueError(f'Expected {total} frames but decoded {len(output)}')
    start = 0
    checks = []
    for i, scene in enumerate(tl['scenes']):
        if scene['type'] != 'single':
            raise ValueError('Only the single-source AI scene contract is supported')
        media = scene['media']
        count = round_frame(scene['durationSec']*fps)
        trim = media.get('startFromSec',0)
        asset = checked(cfg.root/'video-engine/public',media['src'])
        test = {'scene':i+1,'firstFrame':start,'frames':count}
        mask = np.ones((h,w),dtype=bool)
        for overlay in scene.get('imageOverlays',[]):
            x, y = overlay['x']*w/tl['width'], overlay['y']*h/tl['height']
            right = x + overlay['width']*w/tl['width']
            bottom = y + overlay['height']*h/tl['height']
            mask[max(0,int(y)-1):int(bottom)+2,max(0,int(x)-1):int(right)+2] = False
        if 'caption' in scene:
            if scene['caption']['position'] == 'top-left':
                mask[:int(.4*h)] = False
            else:
                mask[int(.55*h):] = False
        result = []
        if media['kind'] == 'image':
            with Image.open(asset) as pic:
                image = ImageOps.exif_transpose(pic).convert('L')
            image.thumbnail((w*4,h*4))
            for j in range(count):
                view, visible = image_fit(image,media,j/count,w,h)
                result.append(score(view,output[start+j],visible & mask))
        else:
            # Motion fixtures are native 16:9 without a crop.
            if (w,h) != (160,90):
                raise ValueError('The test footage comparison assumes a 16:9 canvas')
            frames = pictures(asset,fps,w,h)
            first = round_frame(trim*fps)
            for j in range(count):
                result.append(score(frames[first+j],output[start+j],mask))
            if media.get('volume',0) > 0:
                test['sound'] = offset(movie,asset,trim,start/fps,
                                       count/fps+media.get('audioTailSec',0))
                if media.get('audioTailSec'):
                    test['tailSound'] = offset(movie,asset,trim+count/fps,
                                               (start+count)/fps,media['audioTailSec'])
        test.update(minCorrelation=round(min(result),3),
                    medianCorrelation=round(float(np.median(result)),3),
                    weakFrames=[start+j for j,v in enumerate(result) if v<.55])
        checks.append(test)
        start += count
    summary = {'case':snapshot.stem,'frames':total,'checks':checks}
    print(json.dumps(summary), flush=True)
    return all(not t['weakFrames'] and t['medianCorrelation']>=.75 and
               all(s and s['correlation']>.08 and abs(s['lagMs'])<=(1000/fps)
                   for k,s in t.items() if k in ('sound','tailSound')) for t in checks)


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--root',type=Path,required=True)
    p.add_argument('--ffmpeg',default='ffmpeg')
    p.add_argument('snapshots',nargs='+',type=Path)
    cfg = p.parse_args()
    raise SystemExit(0 if all([run(f) for f in cfg.snapshots]) else 1)
