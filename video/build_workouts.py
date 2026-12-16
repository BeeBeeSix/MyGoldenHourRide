#!/usr/bin/env python3
"""Builds the short film about structured workouts (made for James's brother, who asked for them) as a HyperFrames project in workouts/.
The whole screen is filmed this time, because the numbers are the story: choose a workout, the trainer takes over, the legs go and it
eases off, heart rate, the results. The trailer's music, with the village arriving on the bells (25.4 s).
Record first (node record_workouts.mjs), then from video/:  python3 build_workouts.py && cd workouts && npm run check && npm run render"""
import subprocess, re
# (start in the film, clip, where in the clip to start, zoom from, zoom to, the point it zooms towards). Each shot runs until the next begins.
CUTS = [(0, 'open', 0.5, 1, 1.05, '50% 45%'), (3.9, 'pick', 0.3, 1, 1, '50% 50%'), (11.5, 'effort', 4.2, 1, 1.22, '50% 0%'), (17.2, 'ease', 6.2, 1.12, 1.3, '50% 0%'),
        (25.4, 'heart', 1.0, 1, 1.75, '0% 100%'), (28.9, 'done', 1.5, 1, 1.06, '50% 42%'), (32.4, 'end', 0.6, 1, 1.05, '50% 45%')]
END, XF = 37.0, 0.4
LATE = {'effort': 0.15}               # seconds: the sound was recorded in its own take, and this one ran a touch ahead of the picture
LIFT = {'effort': 5, 'pick': -2}      # dB: the countdown beeps should be heard
A = 'workouts/assets/'
def mean_db(src, start, dur):
    out = subprocess.run(['ffmpeg', '-hide_banner', '-ss', str(start), '-t', str(dur), '-i', src, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr
    return float(re.search(r'mean_volume: (-?[0-9.]+)', out).group(1))
ins, parts = [], []
for i, (t0, clip, m0, *_) in enumerate(CUTS):
    last = i + 1 == len(CUTS); t1 = END if last else CUTS[i + 1][0]; a, d = max(0, t0 - XF / 2), t1 - t0 + XF; ma = max(0, m0 - (t0 - a) - LATE.get(clip, 0))
    ins += ['-ss', str(ma), '-t', str(d), '-i', f'{A}{clip}.mp4']
    parts.append(f"[{i}:a]volume={-32 - mean_db(f'{A}{clip}.mp4', ma, d) + LIFT.get(clip, 0):.1f}dB,afade=t=in:d={XF if i else 0.01},afade=t=out:st={d - (1.8 if last else XF):.2f}:d={1.8 if last else XF},adelay={int(a * 1000)}:all=1[r{i}]")
subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(parts) + ';' + ''.join(f'[r{i}]' for i in range(len(CUTS))) + f'amix=inputs={len(CUTS)}:normalize=0,atrim=0:{END},alimiter=limit=0.9[out]', '-map', '[out]', '-ar', '48000', A + 'ride.wav'], check=True)

# (id, from, to, where, [lines])
WORDS = [('w1', 0.7, 3.7, 'mid', ['You asked for structured workouts.', 'So here they are.']), ('w2', 4.0, 6.5, 'mid', ['Choose one, or open your own.']), ('w3', 12.0, 15.3, 'mid', ['Three beeps, and the trainer sets the effort.']),
         ('w4', 17.7, 21.3, 'mid', ['Legs gone? It eases off.']), ('w5', 22.0, 25.2, 'mid', ['Then brings it back, gently.']), ('w6', 26.0, 28.7, 'mid', ['Heart rate, every second.']), ('w7', 29.3, 32.38, 'low', ['Then what it asked, and what you rode.']),
         ('w8', 33.0, END, 'mid', ['Now it needs a real trainer.', 'The one in this film was pretend. Yours isn’t.'])]
FULL = 'position:absolute;left:0;top:0;width:1920px;height:1080px'
vids, els, tl = [], [], []
for i, (t0, clip, m0, z0, z1, at) in enumerate(CUTS):
    t1 = CUTS[i + 1][0] if i + 1 < len(CUTS) else END
    vids.append(f'      <div id="z-{clip}" class="zoom" style="transform-origin:{at}"><video id="v-{clip}" class="clip" src="assets/{clip}.mp4" muted playsinline data-start="{t0}" data-duration="{round(t1 - t0, 2)}" data-media-start="{m0}" data-track-index="0" style="{FULL};object-fit:cover"></video></div>')
    if z0 != z1: tl.append(f'tl.fromTo("#z-{clip}", {{ scale: {z0} }}, {{ scale: {z1}, duration: {round(min(t1 - t0, 2.6 if clip == "heart" else 9), 2)}, ease: "{"power2.inOut" if clip == "heart" else "sine.inOut"}" }}, {t0});')
for gid, a, b, where, lines in WORDS:
    els.append(f'      <div id="{gid}" class="clip words {where}" data-start="{a}" data-duration="{round(b - a, 2)}" data-track-index="2">' + ''.join(f'<div class="{"sub" if k else "big"}"><span id="{gid}-{k}">{t}</span></div>' for k, t in enumerate(lines)) + '</div>')
    for k in range(len(lines)):
        tl.append(f'tl.fromTo("#{gid}-{k}", {{ opacity: 0 }}, {{ opacity: 1, duration: 0.5, ease: "power1.out" }}, {round(a + k * 0.95, 2)});')
        if b < END: tl.append(f'tl.to("#{gid}-{k}", {{ opacity: 0, duration: 0.35, ease: "power1.in" }}, {round(b - 0.37, 2)});')
tl.append(f'tl.fromTo("#black-in", {{ opacity: 0 }}, {{ opacity: 1, duration: 0.9, ease: "power1.in" }}, {END - 0.95});')
NL = '\n'
open('workouts/index.html', 'w').write(f"""<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ width: 1920px; height: 1080px; overflow: hidden; background: #000; }}
      #root {{ position: relative; width: 1920px; height: 1080px; overflow: hidden; background: #000; color: #fff; font-family: Inter, sans-serif; }}
      .zoom {{ {FULL}; z-index: 1; }}
      .words {{ position: absolute; left: 0; width: 1920px; text-align: center; z-index: 3; padding: 40px 120px; text-shadow: 0 2px 22px rgba(0,0,0,.75), 0 1px 4px rgba(0,0,0,.6); }}
      .words.mid {{ top: 590px; }} .words.low {{ top: 900px; }}
      .words::before {{ content: ""; position: absolute; inset: -30px 260px; background: radial-gradient(closest-side, rgba(10,8,6,.5), rgba(10,8,6,0)); z-index: -1; }}
      #w7::before {{ inset: -10px 0 -60px; background: linear-gradient(rgba(10,8,6,0), rgba(10,8,6,.88) 45%); }}
      .words span {{ display: inline-block; }}
      .big {{ font-size: 64px; font-weight: 600; letter-spacing: -.02em; line-height: 1.15; }} .sub {{ font-size: 42px; font-weight: 400; margin-top: 14px; }}
      #black {{ {FULL}; z-index: 5; }} #black-in {{ {FULL}; background: #000; }}
    </style>
  </head>
  <body>
    <!-- The workouts film. Generated by ../build_workouts.py: edit that, not this. -->
    <div id="root" data-composition-id="main" data-start="0" data-duration="{END}" data-width="1920" data-height="1080">
{NL.join(vids)}
      <audio id="ride" class="clip" src="assets/ride.wav" data-start="0" data-duration="{END}" data-track-index="5" data-volume="2.0"></audio>
      <audio id="music" class="clip" src="assets/score.mp3" data-start="0" data-duration="36.07" data-track-index="6" data-volume="1.2"></audio>
{NL.join(els)}
      <div id="black" class="clip" data-start="{END - 1}" data-duration="1" data-track-index="4"><div id="black-in"></div></div>
    </div>
    <script>
      window.__timelines = window.__timelines || {{}};
      (() => {{
      const tl = gsap.timeline({{ paused: true }});
      {(NL + '      ').join(tl)}
      tl.to({{}}, {{ duration: 0.01 }}, {END - 0.02});
      window.__timelines["main"] = tl;
      }})();
    </script>
  </body>
</html>
""")
print('workouts film', END, 's')
