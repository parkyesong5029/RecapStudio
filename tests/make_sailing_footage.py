"""Generate three original 8-second animation rushes. No downloads or user media.

Windows: python tests/make_sailing_footage.py [--ffmpeg PATH]
Requires Pillow, NumPy, Microsoft Zira Desktop, FFmpeg with libx264 and mov_text.
"""
import argparse
from math import cos, pi, sin
from pathlib import Path
from random import Random
import subprocess
import tempfile
import wave

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
W, H, FPS, SECONDS, R = 1280, 720, 30, 8, 2
RATE = 48000
VOICE = 'When we cleared the lighthouse, the wind finally filled the sails.'
HORIZONS = (448, 390, 408)
SUNS = [(986, 172, 64), (212, 152, 94), (718, 320, 101)]
PALETTES = [
    ('#357B9A','#AED8D5','#FFE4BA','#66C6C5','#186E84','#063949'),
    ('#165C84','#61BBCE','#FBEECB','#22B8B7','#006384','#00314E'),
    ('#292450','#BC5375','#FFBE70','#ED7654','#772E51','#261D44'),
]


def rgb(color):
    return [int(color[i:i+2], 16) for i in (1, 3, 5)]


def backdrop(shot):
    h = HORIZONS[shot]
    x, y, radius = SUNS[shot]
    stops = [0, h * .54, h-1, h, h + (H-h)*.45, H]
    sky = np.array([rgb(c) for c in PALETTES[shot]])
    heights = np.arange(H*R) / R
    scan = np.stack([np.interp(heights, stops, c) for c in sky.T], axis=1)
    pixels = np.repeat(scan[:, None, :], W*R, axis=1)
    yy, xx = np.ogrid[:H*R, :W*R]
    d = np.hypot((xx/R-x)/1.2, yy/R-y)
    glow = np.exp(-d**2/(3*radius)**2) * (.39 if shot == 2 else .25)
    sun = np.array([255., 222., 154.])
    pixels += glow[:, :, None]*(sun - pixels)
    pixels += np.random.default_rng(299).normal(0, 3, pixels.shape[:2])[:, :, None]
    base = Image.fromarray(np.clip(pixels, 0, 255).astype('uint8'))
    ImageDraw.Draw(base).ellipse(((x-radius)*R, (y-radius)*R, (x+radius)*R, (y+radius)*R), '#FFF1C3')
    return base


def draw_frame(shot, t, base):
    frame = base.copy()
    draw = ImageDraw.Draw(frame, 'RGBA')
    h = HORIZONS[shot]
    sx, sy, _ = SUNS[shot]
    rng = Random(31 + shot)

    def pts(points):
        return [(round(x*R), round(y*R)) for x,y in points]

    def poly(color, *points):
        draw.polygon(pts(points), color)

    def line(color, width, *points):
        draw.line(pts(points), color, width=max(1, round(width*R)), joint='curve')

    def dot(color, x, y, r):
        draw.ellipse(pts([(x-r,y-r),(x+r,y+r)]), color)

    # Low wind-swept clouds and three depth planes of cliffs.
    for k in range(13):
        x = rng.uniform(-120, W+120) - t * (4 + k%4)
        y = rng.uniform(52, h-70)
        l = rng.uniform(45, 240)
        alpha = (30 if shot == 2 else 70) + k*3
        poly((255,239,208,alpha), (x-l,y), (x-.56*l,y-5), (x-.32*l,y-17),
             (x-.2*l,y-18), (x-.08*l,y-8), (x+.20*l,y-10), (x+.25*l,y-6), (x+l,y))
    for layer, shade in enumerate(('#9982A5','#654069','#392546') if shot == 2
                                  else ('#8EBABC','#508D9B','#236477')):
        ridge = [(-40, h)]
        for j in range(-2, 76):
            xx = j*20 - (layer+1)*4*t
            m = (0.85 if shot == 0 else .46) * (1 - layer*.17)
            coast = max(0, abs(xx/W - .57)*3 - layer*.33)
            yy = (98+38*cos(j*.28+layer) + 21*sin(j*.16 + 5*layer) + rng.uniform(-9,9))*m
            ridge.append((xx, h-max(0,yy*coast-8)))
        poly(shade, *ridge, (W+50,h))
    if shot == 0:
        for j in range(45):
            x = j*14 - 22*t - 32
            y = 387 + 57*sin(j*.038) + rng.uniform(-19, 8)
            poly(rng.choice(('#F4CC9C','#F2E5C8','#B9DDCE')), (x-14,y),(x+18,y),(x+18,h),(x-14,h))
            poly('#C7603D',(x-18,y),(x+2,y-12),(x+22,y))
            for x0 in (x-8,x+5):
                line('#204D57',5,(x0,y+8),(x0,y+15))
        for j in range(8):
            x = 575 + j*19 - 22*t
            line('#39515D', 2, (x,h), (x,h-rng.uniform(38,84)))
            line('#FAE5BC', 8, (x-12,h-3),(x+11,h-3))

    # Light on the ocean. Keep the random seed constant so a glint drifts
    # across a swell and has a continuous brightness envelope.
    for k in range(620):
        z = rng.random()**1.65
        y = h + z*(H-h)
        light = k%3 == 0
        width = (1 + z*4)*rng.uniform(3,16)
        x = rng.gauss(sx,32+z*95) if light else rng.uniform(-40,W+40)
        x += (11+z*35)*cos(2.3*t+k) - (t-4)*z*(74 if shot == 1 else 14)
        alpha = int((.51+.49*sin(3*t+.7*k))*(180 if light else 81))
        col = (255,222,128) if shot == 2 else (250,255,235)
        if not light and k%2:
            col = (13,24,57)
        line((*col,alpha), (.6 + 2.9*z), (x-width,y), (x+width,y+sin(k+3*t)*z*4))

    # A striped lighthouse with a separate lantern room and observation rail.
    if shot != 1:
        scale = 1 if shot == 0 else .38
        lx, ly = (335-44*t,503) if shot == 0 else (1156-4*t,427)
        def beacon(c,*args):
            poly(c,*[(lx+x*scale, ly+y*scale) for x,y in args])
        dark = '#123749' if shot == 0 else '#231731'
        cream = '#FDF2D1' if shot == 0 else '#9D4D4D'
        red = '#D94632' if shot == 0 else '#522638'
        beacon(dark,(-455,0),(-456,-51),(-89,-78),(-40,-86),(18,-84),(61,-63),(83,-65),(197,0))
        beacon(cream,(-45,-71),(-25,-271),(25,-271),(45,-71))
        for y in (-140,-230):
            a = 45 + (71+y)*.1
            beacon(red,(-a,y),(-a+39*.1,y-39),(a-39*.1,y-39),(a,y))
        beacon((21,49,61,80),(-45,-71),(-25,-271),(-4,-271),(-9,-71))
        for y in (-118, -204):
            beacon(dark, (0,y),(0,y-17),(10,y-17),(10,y))
        beacon(dark,(-36,-266),(-36,-276),(-22,-276),(-22,-313),(22,-313),(22,-276),(36,-276),(36,-266))
        beacon(red,(-30,-312),(0,-339),(30,-312))
        beacon('#FFCE6B',(-17,-280),(-17,-307),(17,-307),(17,-280))
        dot('#FFF9CE',lx,ly-294*scale, (7 + sin(t*4)*3)*scale)
        line(dark,2*scale,(lx-36*scale,ly-276*scale),(lx-36*scale,ly-288*scale),
             (lx+36*scale,ly-288*scale),(lx+36*scale,ly-276*scale))

    # Gulls join the boat, alternating glides and wing strokes.
    for j in range(3 if shot != 2 else 8):
        span = 10+11*(sin(1.9*j)+1)/2
        x = [503,972,105][shot] + 48*j + t*31
        y = [152,108,250][shot] + 36*cos(j*2.3) + 19*sin(t*1.7+j)
        rise = span*(.5+.28*sin(t*6+2*j))
        line('#2D253E' if shot == 2 else '#FFFBE7', 2.7,
             (x-span,y-rise*.5),(x-span*.55,y-rise),(x,y),
             (x+span*.55,y-rise),(x+span,y-rise*.7))

    scale = [.92, 1.74, .52][shot]
    bx = [454 + 67*t, 395 + 60*t, 531 + 33*t][shot]
    by = [576, 626, 466][shot] + scale*6*sin(t*2.7)
    roll = .024*sin(2.7*t+.8) + [.006, .10, .023][shot]
    wind = (min(1, .12 + max(0,t-2.2)*.38) if shot == 0 else .89) + .055*cos(t*4)
    deep = '#271834' if shot == 2 else '#0B3042'
    sail = ['#ED5636','#FA5538','#A73542'][shot]
    linen = ['#FFF6DA','#FFF3CC','#FFC484'][shot]
    for j in range(86):
        n = j/86
        x = bx + scale * (-142 + 270*(.5+.5*sin(j*2)) + 18*sin(2.6*t+j))
        y = by + 4 + (j%13)*3 + 103*n*scale
        length = (1.2-n)*scale*25
        line((*rgb(sail if j%2 else deep),int(156*(1-n))),3*scale,(x-length,y),(x+length,y))
    for i in range(75):
        n = (t*.67 + i*.173)%1
        x = bx - (117+n*368)*scale
        y = by + sin(i*3.1)*(3+17*n) + 8*scale*n
        line((247,245,232,int(155*(1-n))),2*scale, (x-13,y),(x+11,y))

    def local(x,y):
        return (bx+scale*(x*cos(roll)-y*sin(roll)), by+scale*(x*sin(roll)+y*cos(roll)))

    def boat(c,*args):
        poly(c,*[local(x,y) for x,y in args])

    def rig(c,w,*args):
        line(c,w*scale,*[local(x,y) for x,y in args])

    rig(deep,4,(9,-326),(9,-21))
    rig(deep,1.2,(172,-36),(9,-313),(-155,-40))
    boat(sail,(8,-326),(-53,-322+sin(8*t)*4),(-39,-315),(8,-311))
    # Curved leeches bow out as the wind fills both sails.
    for a,side,top,tack,cloth in [(0,-1,-304,-59,sail),(17,1,-282,-62,linen)]:
        extent = 119+18*wind
        def edge(u):
            return (a+side*(u*extent + wind*32*sin(pi*u)), top+(tack-top)*u)
        boat(cloth,(a,top),*[edge(i/50) for i in range(51)],(a,tack+8))
        for q in (.34,.64,.84):
            xe,ye = edge(q)
            rig((92,29,42,53),1,(a,ye+5*q),(xe,ye))
        boat((255,224,178,74),(a,top),(a+side*(16+wind*8),tack+6),(a,tack+8))
    rig(deep,3,(-148,-60),(9,-51))
    boat(linen,(-91,-36),(-67,-53),(39,-53),(68,-36))
    boat(deep,(-61,-41),(-52,-50),(19,-50),(33,-41))
    boat(deep,(-155,-38),(-141,-10),(-119,0),(132,0),(180,-44),(54,-34),(-73,-34))
    rig(linen,4,(-152,-33),(-66,-29),(54,-29),(173,-38))
    for x in (55,81,107):
        dot(linen,*local(x,-19),3.7*scale)

    # Near wave crests and dock posts provide foreground parallax.
    for i in range(65):
        x = (i*136.6 - t*[43,117,14][shot])%(W+300)-130
        y = 635 + sin(i*2)*63 + 27*cos(t*2+i)
        line((13,23,56,47), 4+3*sin(i), (x-52,y),(x,y-2),(x+87,y+1))
    if shot == 0:
        for x in [230-t*143, 583-t*143, 1765-t*143]:
            poly('#082A39',(x-36,H),(x-35,591),(x-29,584),(x+35,595),(x+37,H))
            for j in range(4):
                line('#B77B4F',7,(x-37,615+j*8),(x+38,625+j*8))
    return frame.resize((W,H), Image.Resampling.BILINEAR)


def synthesize(tmp, shot):
    rng = np.random.default_rng(142 + shot)
    t = np.arange(SECONDS*RATE) / RATE
    def noise(n):
        return np.convolve(rng.normal(size=t.shape), np.ones(n)/n**.5, mode='same')
    # Broad swells and a layer of bright foam. No music baked into the shot.
    swell = np.sin(t*(1.5 if shot == 1 else 1.1)+shot)**4
    surf = (.02*noise(151) + .011*noise(15) + .0035*noise(2)) * (.31+.69*swell)
    sound = surf * [0.50, 1.6, .73][shot]
    if shot == 1:
        for start in (1.1, 1.47, 5.4):
            q = np.maximum(t-start, 0)
            sound += .072*np.sin(2*pi*795*q)*np.exp(-q*3.5)
            sound += .025*np.sin(2*pi*1713*q)*np.exp(-q*4)
    if shot == 0:
        speech = tmp / 'voice.wav'
        # A fixed local voice and script, with all file paths passed as cwd.
        ps = """
        $ErrorActionPreference='Stop'
        Add-Type -AssemblyName System.Speech
        $s=[System.Speech.Synthesis.SpeechSynthesizer]::new()
        $s.SelectVoice('Microsoft Zira Desktop')
        $s.Rate=-1
        $s.SetOutputToWaveFile([IO.Path]::Combine([Environment]::CurrentDirectory,'voice.wav'))
        $s.Speak('""" + VOICE + """')
        $s.Dispose()
        """
        subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-Command',ps],
                       cwd=tmp, creationflags=subprocess.CREATE_NO_WINDOW, check=True)
        with wave.open(str(speech)) as w:
            assert w.getnchannels() == 1 and w.getsampwidth() == 2
            voice = np.frombuffer(w.readframes(w.getnframes()),'<i2').astype(float)
            voice = np.interp(np.arange(0, len(voice), w.getframerate()/RATE), np.arange(len(voice)), voice)
        present = np.flatnonzero(abs(voice)>90)
        voice = voice[max(0,present[0]-1200):present[-1]+1200]
        start = RATE
        sound[start:start+len(voice)] += .78*voice/max(abs(voice))
        end = round(1000*(1+len(voice)/RATE))
        assert 2_000 < end < 7_900
        sub = f'1\n00:00:01,000 --> 00:00:{end//1000:02d},{end%1000:03d}\n{VOICE}\n'
        (tmp/'sync.srt').write_text(sub, encoding='utf-8')
        print(sub, flush=True)
    sound *= np.minimum(1, np.minimum(t, SECONDS-t)*16)
    with wave.open(str(tmp/'sound.wav'), 'wb') as w:
        w.setparams((1, 2, RATE, 0, 'NONE', 'NONE'))
        w.writeframes((np.clip(sound,-1,1)*32767).astype('<i2').tobytes())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--ffmpeg', default='ffmpeg')
    args = parser.parse_args()
    out = ROOT/'work/footage'
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as name:
        temp = Path(name)
        for shot in range(3):
            dest = out / f'A0{shot+1}.mp4'
            if dest.exists():
                print('Keeping',dest)
                continue
            synthesize(temp,shot)
            base = backdrop(shot)
            cmd = [args.ffmpeg,'-v','error','-nostdin','-n','-f','rawvideo','-pix_fmt','rgb24',
                   '-s',f'{W}x{H}','-r',str(FPS),'-i','pipe:0','-i',str(temp/'sound.wav')]
            if shot == 0:
                cmd += ['-i',str(temp/'sync.srt'),'-c:s','mov_text','-metadata:s:s:0','language=eng']
            staged = temp / dest.name
            cmd += ['-c:v','libx264','-pix_fmt','yuv420p','-crf','15','-preset','veryfast',
                    '-threads','3','-c:a','aac','-b:a','160k','-movflags','+faststart',str(staged)]
            with subprocess.Popen(cmd,stdin=subprocess.PIPE) as ff:
                for n in range(FPS*SECONDS):
                    ff.stdin.write(draw_frame(shot,n/FPS,base).tobytes())
                ff.stdin.close()
                if ff.wait():
                    raise RuntimeError('FFmpeg failed')
            staged.rename(dest)
            print(dest, flush=True)


if __name__ == '__main__':
    main()
