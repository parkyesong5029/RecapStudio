"""Windows UI smoke test for a separate installed Recap Studio build.

Requires Python Playwright, Edge and a connected Codex CLI. Generate A01.mp4,
A02.mp4, A03.mp4 with make_sailing_footage.py, and supply a synthetic score.wav.
The default stops at the consent dialog. --send-test-data-to-codex explicitly
authorizes the actual provider request for those fixtures. Use a new --results
directory for each run. The directory retains the projects, exports and screens.
"""
import argparse
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import time
import urllib.request

from playwright.sync_api import expect, sync_playwright


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


@contextmanager
def studio(browser, app, results):
    log = results / 'launcher.log'
    url = None
    with log.open('wb') as stream:
        process = subprocess.Popen(
            [app/'bin/recap-studio.exe', '--no-open'], cwd=app,
            env=dict(os.environ, LOCALAPPDATA=str(results/'local')),
            stdout=stream, stderr=subprocess.STDOUT, creationflags=subprocess.CREATE_NO_WINDOW)
    page = browser.new_page(viewport={'width': 1440, 'height': 900}, locale='ko-KR')
    try:
        for _ in range(400):
            raw = log.read_text(encoding='utf-8', errors='replace').strip()
            if process.poll() is not None:
                raise RuntimeError(raw)
            if re.fullmatch(r'http://127\.0\.0\.1:34(?:5[6-9]|6\d|7[0-5])', raw):
                url = raw
                break
            time.sleep(.25)
        if not url:
            raise TimeoutError(log)
        page.goto(url)
        page.locator('.agent-pill').first.wait_for(state='attached')
        yield page
    except Exception:
        page.screenshot(path=results/'failure.png')
        raise
    finally:
        page.close()
        if url and process.poll() is None:
            with urllib.request.urlopen(url+'/api/shutdown', data=b'', timeout=5):
                pass
        process.wait(timeout=15)


def play(page, timeline, results, label):
    page.locator('[data-center-tab=preview]').click()
    name = timeline['editorial']['outputName']
    expect(page.locator('#outputSelect')).to_have_value(name, timeout=25000)
    expect(page.locator('#outputInfo')).to_contain_text('현재 편집본')
    expect(page.locator('#vStale')).to_be_hidden()
    player = page.locator('#mainVideoPlayer')
    expect(player).to_be_visible()
    page.wait_for_function("document.querySelector('#mainVideoPlayer').readyState>0")
    assert name in player.evaluate('v => v.currentSrc')
    assert player.evaluate('v => v.videoHeight === 1080 && !v.muted && v.volume > 0')
    player.click()
    page.mouse.move(80, 60)
    start = 0
    for i, scene in enumerate(timeline['scenes']):
        page.wait_for_function("t => document.querySelector('#mainVideoPlayer').currentTime >= t",
                               arg=start + scene['durationSec']*.54)
        page.screenshot(path=results/f'{label}-{i}.png')
        start += scene['durationSec']
    page.wait_for_function("document.querySelector('#mainVideoPlayer').ended")
    assert player.evaluate('v => !v.error && v.webkitAudioDecodedByteCount > 0')
    assert abs(player.evaluate('v => v.duration') - start) < .1


def run(browser, args):
    results = args.results.resolve()
    app = args.app.resolve()
    if not (app/'installed-v3').is_file():
        raise ValueError('An isolated, installed build is required')
    results.mkdir(parents=True, exist_ok=False)
    (results/'local').mkdir()
    root = results/'local/RecapStudioData/Studio'
    active = root/'video-engine/src/data/timeline.json'
    clips = [args.footage/f'A0{i}.mp4' for i in range(1, 4)]
    inputs = clips + [args.score]
    if args.score.name != 'score.wav' or not all(f.is_file() for f in inputs):
        raise ValueError('Use the synthetic sailing fixtures and score.wav')
    prompt = '등대와 돛, 노을까지 세 장면으로 11초 안팎으로 편집해 주세요. 원본 대사와 내장 자막을 살리고 한글 SVG 제목을 마지막에 넣어 주세요.'
    with studio(browser, app, results) as page:
        page.locator('#vDefaultcodex').click()
        expect(page.locator('#studioDialog')).to_be_hidden()
        expect(page.locator('#btnAgentMenuToggle')).to_contain_text('Codex')
        if page.locator('#btnOnboardingDismiss').is_visible():
            page.locator('#btnOnboardingDismiss').click()
        for elem, files in [('media', clips), ('bgm', [args.score])]:
            control = page.locator(f'#{elem}FileInput')
            control.set_input_files(files)
            expect(control).to_have_value('', timeout=30000)
        page.locator('#modeEditorial').click()
        page.locator('#editorialReference').select_option('diary-scrapbook')
        page.locator('#agentPromptInput').fill(prompt)
        page.locator('#btnEditorialAuto').click()
        expect(page.locator('#editorialConsent')).to_be_visible()
        page.screenshot(path=results/'consent.png')
        names = sorted(page.locator('#consentFiles').text_content().splitlines())
        if names != sorted(f.name for f in inputs) or active.exists():
            raise ValueError('Unexpected input or existing project')
        if page.locator('#consentText').text_content() != '편집 요청 — ' + prompt:
            raise ValueError('Unexpected brief')
        for f in inputs:
            folder = 'input/bgm' if f == args.score else 'input/media'
            if digest(f) != digest(root/folder/f.name):
                raise ValueError('Input changed')
        if not args.send_test_data_to_codex:
            page.locator('#editorialConsent [value=cancel]').click()
            return
        page.locator('#editorialConsent [value=agree]').click()
        expect(page.locator('#outputSelect')).to_have_value(re.compile(r'^AI-Recap-\d+.*\.mp4$'), timeout=480000)
        first = read(active)
        assert first['editorial']['agentId'] == 'codex'
        assert first['editorial']['referenceStatus'] == 'available'
        (results/'first.json').write_bytes(active.read_bytes())
        play(page, first, results, 'first')
        original = root/'out'/first['editorial']['outputName']
        checksum = digest(original)
    with studio(browser, app, results) as page:
        expect(page.locator('#outputSelect')).to_have_value(original.name, timeout=30000)
        assert read(active) == first
        page.locator('[data-center-tab=storyboard]').click()
        page.locator('#btnNextScene').click()
        expect(page.locator('#sceneJumpInput')).to_have_value('2')
        caption = '바람을 받은 돛'
        page.locator('#editCaption').fill(caption)
        page.locator('#btnSaveTimeline').click()
        page.locator('[data-center-tab=preview]').click()
        expect(page.locator('#vStale')).to_be_visible()
        assert read(active)['scenes'][1]['caption']['text'] == caption
        page.locator('#btnRenderFinal').click()
        expect(page.locator('#outputSelect')).to_have_value(re.compile(r'^AI-Recap-edit-\d+\.mp4$'), timeout=360000)
        edited = read(active)
        assert edited['scenes'][1]['caption']['text'] == caption
        (results/'edited.json').write_bytes(active.read_bytes())
        play(page, edited, results, 'edited')
        assert digest(original) == checksum


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for option in ['app', 'results', 'footage', 'score']:
        parser.add_argument('--'+option, type=Path, required=True)
    parser.add_argument('--send-test-data-to-codex', action='store_true')
    with sync_playwright() as pw:
        edge = pw.chromium.launch(channel='msedge', headless=True)
        try:
            run(edge, parser.parse_args())
        finally:
            edge.close()
