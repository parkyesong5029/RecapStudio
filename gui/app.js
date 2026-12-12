(() => {
  'use strict';

  const state = {
    selectedAgentId: 'claude',
    customAgentTemplate: '',
    agents: [],
    briefTheme: 'warm-retreat',
    timeline: null,
    outputs: [],
    activeBgm: null,
    logSeq: 0,
    isJobRunning: false,
    pollTimer: null,
    jobElapsedTimer: null,
    activeJobStartLocal: 0,
    selectedLeftTab: 'brief',
    selectedCenterTab: 'preview',
    selectedSbView: 'timeline',
    stills: [],
  };

  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatBytes(bytes) {
    if (!bytes && bytes !== 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  function formatDuration(sec) {
    if (!sec || !Number.isFinite(sec)) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function toast(msg, kind = 'ok') {
    const container = $('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3400);
  }

  async function apiJson(url, opts = {}) {
    const res = await fetch(url, opts);
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    if (!res.ok) {
      throw new Error(data.error || data.message || `HTTP ${res.status}`);
    }
    return data;
  }

  // ---------- Navigation Tabs ----------
  function initTabs() {
    document.querySelectorAll('[data-left-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.leftTab;
        state.selectedLeftTab = target;
        document.querySelectorAll('[data-left-tab]').forEach((b) => {
          b.classList.toggle('active', b === btn);
          b.setAttribute('aria-selected', String(b === btn));
        });
        document.querySelectorAll('.left-section').forEach((sec) => {
          sec.classList.toggle('active', sec.id === `leftTab-${target}`);
        });
      });
    });

    document.querySelectorAll('[data-center-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.centerTab;
        state.selectedCenterTab = target;
        document.querySelectorAll('[data-center-tab]').forEach((b) => {
          b.classList.toggle('active', b === btn);
          b.setAttribute('aria-selected', String(b === btn));
        });
        document.querySelectorAll('.center-section').forEach((sec) => {
          sec.classList.toggle('active', sec.id === `centerTab-${target}`);
        });
        if (target === 'storyboard') {
          loadTimeline();
          loadSheets();
        } else if (target === 'nanobanana') {
          loadNbGallery();
          loadSettings();
        }
      });
    });

    document.querySelectorAll('[data-sb-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const view = btn.dataset.sbView;
        state.selectedSbView = view;
        document.querySelectorAll('[data-sb-view]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        $('sbTimelineView').hidden = view !== 'timeline';
        $('sbSheetsView').hidden = view !== 'sheets';
        if (view === 'sheets') loadSheets();
      });
    });
  }

  // ---------- Status & Agents ----------
  async function loadStatus() {
    try {
      const s = await apiJson('/api/status');
      $('workspacePath').textContent = s.workspaceRoot || '';
      $('workspacePath').title = s.workspaceRoot || '';
      $('mediaCountBadge').textContent = String(s.mediaCount ?? 0);
      $('bgmCountBadge').textContent = String(s.bgmCount ?? 0);

      $('pillBrief').classList.toggle('ready', Boolean(s.hasBrief));
      $('pillMedia').classList.toggle('ready', (s.mediaCount ?? 0) > 0);
      $('pillAudio').classList.toggle('ready', Boolean(s.hasAudioMap));
      $('pillTimeline').classList.toggle('ready', Boolean(s.hasTimeline));

      const hwParts = [];
      if (s.gpuName) hwParts.push(s.gpuName);
      else hwParts.push('CPU 모드');
      if (s.hasFfmpeg) hwParts.push('FFmpeg');
      if (s.hasNode) hwParts.push('Remotion');
      $('hwBadge').textContent = hwParts.join(' · ') || '준비 완료';
    } catch (e) {
      console.error('status err', e);
    }
  }

  async function loadAgents() {
    try {
      const [agentRes, settingsRes] = await Promise.all([
        apiJson('/api/agents'),
        apiJson('/api/settings').catch(() => ({})),
      ]);
      state.agents = agentRes.agents || [];
      if (settingsRes.customAgentTemplate) {
        state.customAgentTemplate = settingsRes.customAgentTemplate;
        $('customAgentInput').value = settingsRes.customAgentTemplate;
      }
      if (settingsRes.preferredAgent) {
        state.selectedAgentId = settingsRes.preferredAgent;
      } else {
        const installed = state.agents.find((a) => a.installed && a.id !== 'custom');
        if (installed) state.selectedAgentId = installed.id;
      }
      renderAgents();
    } catch (e) {
      console.error('agents err', e);
    }
  }

  function renderAgents() {
    const host = $('agentPills');
    host.innerHTML = '';
    for (const agent of state.agents) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `agent-pill ${agent.id === state.selectedAgentId ? 'active' : ''}`;
      btn.title = agent.installed
        ? `${agent.name} 설치됨 (${agent.resolvedPath || agent.command})`
        : `${agent.name} 미설치 (PATH에서 ${agent.command} 미발견)`;

      const dotClass =
        agent.id === 'custom' ? 'custom' : agent.installed ? 'installed' : '';
      btn.innerHTML = `<span class="agent-dot ${dotClass}"></span><span>${escapeHtml(agent.name)}</span>`;

      btn.addEventListener('click', () => {
        state.selectedAgentId = agent.id;
        renderAgents();
        apiJson('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ preferredAgent: agent.id }),
        }).catch(() => {});
      });
      host.appendChild(btn);
    }

    $('customAgentWrap').hidden = state.selectedAgentId !== 'custom';
    const current = state.agents.find((a) => a.id === state.selectedAgentId);
    if (current) {
      const statusTxt =
        current.id === 'custom'
          ? '커스텀 CLI'
          : current.installed
          ? `감지됨 · ${current.command}`
          : `미설치 (${current.command})`;
      $('wbAgentSummary').textContent = `${current.name} (${statusTxt})`;
    }
  }

  // ---------- Brief Editor ----------
  async function loadBrief() {
    try {
      const b = await apiJson('/api/brief');
      $('briefTitle').value = b.title || '';
      $('briefMainTitle').value = b.mainTitle || '';
      $('briefSubTitle').value = b.subTitle || '';
      $('briefDateLocation').value = b.dateLocation || '';
      $('briefOpening').value = b.openingText || '';
      $('briefEnding').value = b.endingText || '';
      $('briefTone').value = b.tone || '';
      $('briefKeyScenes').value = b.keyScenes || '';
      $('briefAudioNote').value = b.audioNote || '';
      selectThemeCard(b.theme || 'warm-retreat');
    } catch (e) {
      console.error('loadBrief err', e);
    }
  }

  function selectThemeCard(themeId) {
    state.briefTheme = themeId || 'warm-retreat';
    document.querySelectorAll('#themePickerGrid .theme-card').forEach((card) => {
      card.classList.toggle('active', card.dataset.theme === state.briefTheme);
    });
  }

  function initBrief() {
    document.querySelectorAll('#themePickerGrid .theme-card').forEach((card) => {
      card.addEventListener('click', () => selectThemeCard(card.dataset.theme));
    });

    $('btnSaveBrief').addEventListener('click', async () => {
      try {
        await apiJson('/api/brief', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: $('briefTitle').value.trim(),
            mainTitle: $('briefMainTitle').value.trim(),
            subTitle: $('briefSubTitle').value.trim(),
            dateLocation: $('briefDateLocation').value.trim(),
            theme: state.briefTheme,
            tone: $('briefTone').value.trim(),
            openingText: $('briefOpening').value.trim(),
            endingText: $('briefEnding').value.trim(),
            keyScenes: $('briefKeyScenes').value.trim(),
            audioNote: $('briefAudioNote').value.trim(),
          }),
        });
        toast('브리프가 input/brief.md 에 저장되었습니다.');
        loadStatus();
      } catch (e) {
        toast(`브리프 저장 실패: ${e.message}`, 'err');
      }
    });
  }

  // ---------- Media & BGM Upload + Lists ----------
  async function uploadRawFile(endpoint, file) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'X-Filename': encodeURIComponent(file.name),
        'Content-Type': 'application/octet-stream',
      },
      body: file,
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(txt || `Upload HTTP ${res.status}`);
    }
    return res.json();
  }

  function wireDropzone(zoneEl, inputEl, triggerBtn, endpoint, onDone) {
    triggerBtn.addEventListener('click', () => inputEl.click());

    const handleFiles = async (fileList) => {
      const files = Array.from(fileList || []);
      if (!files.length) return;
      toast(`${files.length}개 파일 업로드 중...`);
      let okCount = 0;
      for (const f of files) {
        try {
          await uploadRawFile(endpoint, f);
          okCount++;
        } catch (e) {
          toast(`${f.name} 업로드 실패: ${e.message}`, 'err');
        }
      }
      if (okCount > 0) {
        toast(`${okCount}개 파일 업로드 완료`);
      }
      inputEl.value = '';
      await onDone();
      loadStatus();
    };

    inputEl.addEventListener('change', (e) => handleFiles(e.target.files));

    ['dragenter', 'dragover'].forEach((ev) => {
      zoneEl.addEventListener(ev, (e) => {
        e.preventDefault();
        zoneEl.classList.add('dragover');
      });
    });
    ['dragleave', 'drop'].forEach((ev) => {
      zoneEl.addEventListener(ev, (e) => {
        e.preventDefault();
        zoneEl.classList.remove('dragover');
      });
    });
    zoneEl.addEventListener('drop', (e) => handleFiles(e.dataTransfer?.files));
  }

  async function loadMedia() {
    try {
      const data = await apiJson('/api/media');
      const list = $('mediaList');
      const files = data.files || [];
      if (!files.length) {
        list.innerHTML =
          '<div class="muted-note" style="grid-column: 1 / -1; padding: 12px 4px;">아직 미디어가 없습니다. 사진·영상을 끌어다 놓거나 상단 "데모" 버튼을 눌러보세요.</div>';
        return;
      }

      list.innerHTML = files
        .map((f) => {
          const preview =
            f.kind === 'video'
              ? `<video src="${escapeHtml(f.url)}#t=0.5" muted preload="metadata"></video>`
              : `<img src="${escapeHtml(f.url)}" alt="${escapeHtml(f.name)}" loading="lazy" />`;
          const cutoutBtn =
            f.kind === 'image'
              ? `<button type="button" class="btn-cutout" data-name="${escapeHtml(f.name)}" title="RTX GPU 배경 제거 누끼">누끼</button>`
              : '';
          return `
            <div class="media-item">
              <div class="media-thumb-box">
                ${preview}
                <span class="media-kind-badge">${f.kind === 'video' ? 'VID' : 'IMG'}</span>
              </div>
              <div class="media-meta">
                <div class="media-name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</div>
                <div class="media-actions">
                  ${cutoutBtn}
                  <button type="button" class="btn-del" data-name="${escapeHtml(f.name)}">삭제</button>
                </div>
              </div>
            </div>
          `;
        })
        .join('');

      list.querySelectorAll('.btn-cutout').forEach((btn) => {
        btn.addEventListener('click', () => {
          startJob({ action: 'cutout', file: btn.dataset.name });
        });
      });

      list.querySelectorAll('.btn-del').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const name = btn.dataset.name;
          try {
            await apiJson(`/api/media/${encodeURIComponent(name)}`, { method: 'DELETE' });
            toast(`${name} 삭제됨`);
            loadMedia();
            loadStatus();
          } catch (e) {
            toast(`삭제 실패: ${e.message}`, 'err');
          }
        });
      });
    } catch (e) {
      console.error('loadMedia err', e);
    }
  }

  async function loadBgm() {
    try {
      const data = await apiJson('/api/bgm');
      const files = data.files || [];
      const host = $('bgmList');
      if (!files.length) {
        host.innerHTML =
          '<div class="muted-note">등록된 BGM이 없습니다. 오디오 파일을 올려주세요.</div>';
        $('bgmPlayerBox').hidden = true;
        return;
      }

      if (!state.activeBgm || !files.some((f) => f.name === state.activeBgm)) {
        state.activeBgm = files[0].name;
      }

      host.innerHTML = files
        .map((f) => {
          const active = f.name === state.activeBgm ? 'active' : '';
          return `
            <div class="bgm-row ${active}">
              <div class="bgm-row-info">
                <div class="bgm-row-name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</div>
                <div class="bgm-row-size">${formatBytes(f.sizeBytes)}</div>
              </div>
              <div class="bgm-row-btns">
                <button type="button" class="btn btn-ghost btn-xs btn-play-bgm" data-name="${escapeHtml(f.name)}" data-url="${escapeHtml(f.url)}">재생</button>
                <button type="button" class="btn btn-ghost btn-xs btn-del-bgm" data-name="${escapeHtml(f.name)}">삭제</button>
              </div>
            </div>
          `;
        })
        .join('');

      const activeObj = files.find((f) => f.name === state.activeBgm) || files[0];
      $('bgmPlayerBox').hidden = false;
      $('bgmNowPlaying').textContent = `선택 BGM: ${activeObj.name}`;
      if ($('bgmAudioPlayer').dataset.currentSrc !== activeObj.url) {
        $('bgmAudioPlayer').src = activeObj.url;
        $('bgmAudioPlayer').dataset.currentSrc = activeObj.url;
      }

      host.querySelectorAll('.btn-play-bgm').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.activeBgm = btn.dataset.name;
          $('bgmAudioPlayer').src = btn.dataset.url;
          $('bgmAudioPlayer').dataset.currentSrc = btn.dataset.url;
          $('bgmAudioPlayer').play().catch(() => {});
          loadBgm();
        });
      });

      host.querySelectorAll('.btn-del-bgm').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const name = btn.dataset.name;
          try {
            await apiJson(`/api/bgm/${encodeURIComponent(name)}`, { method: 'DELETE' });
            toast(`${name} 삭제됨`);
            loadBgm();
            loadStatus();
          } catch (e) {
            toast(`삭제 실패: ${e.message}`, 'err');
          }
        });
      });
    } catch (e) {
      console.error('loadBgm err', e);
    }
  }

  async function loadAudioMap() {
    try {
      const res = await apiJson('/api/audio-map');
      const box = $('audioMapBody');
      if (!res.exists || !res.data) {
        box.textContent = "아직 분석되지 않았습니다. 'Rust 비트 분석'을 눌러주세요.";
        return;
      }
      const d = res.data;
      const sections = Array.isArray(d.sections) ? d.sections : [];
      const total = d.durationSec || d.duration_sec || 1;
      const colors = ['#35588a', '#4c8bf5', '#d08b36', '#e59a3c', '#3d8f6b', '#52657a'];

      const secHtml = sections.length
        ? `<div class="section-bar">${sections
            .map((sec, idx) => {
              const sStart = sec.startSec ?? sec.start_sec ?? 0;
              const sEnd = sec.endSec ?? sec.end_sec ?? total;
              const pct = Math.max(6, ((sEnd - sStart) / total) * 100);
              const bg = colors[idx % colors.length];
              return `<div class="section-seg" style="width:${pct.toFixed(1)}%;background:${bg}" title="${escapeHtml(sec.label || '')} (${sStart.toFixed(1)}s~${sEnd.toFixed(1)}s)">${escapeHtml(sec.label || '')}</div>`;
            })
            .join('')}</div>`
        : '';

      box.innerHTML = `
        <div class="bpm-stats">
          <div class="bpm-stat">BPM ${Math.round(d.bpm || 0)}</div>
          <div class="bpm-stat">${formatDuration(total)}</div>
          <div class="bpm-stat">비트 ${(d.beatsSec || d.beats_sec || []).length}개</div>
        </div>
        ${secHtml}
      `;
    } catch (e) {
      console.error('audioMap err', e);
    }
  }

  // ---------- Preview Stage ----------
  async function loadOutputs() {
    try {
      const res = await apiJson('/api/outputs');
      state.outputs = res.files || [];
      const videos = state.outputs.filter((f) => f.kind === 'video');
      const images = state.outputs.filter((f) => f.kind === 'image');

      if (!state.outputs.length) {
        $('previewToolbar').hidden = true;
        $('videoPlayerWrap').hidden = true;
        $('previewEmptyState').hidden = false;
        return;
      }

      $('previewToolbar').hidden = false;
      $('previewEmptyState').hidden = true;
      $('videoPlayerWrap').hidden = false;

      const sel = $('outputSelect');
      const prevVal = sel.value;
      sel.innerHTML = state.outputs
        .map(
          (f) =>
            `<option value="${escapeHtml(f.name)}">${f.kind === 'video' ? '🎬' : '🖼'} ${escapeHtml(f.name)} (${formatBytes(f.sizeBytes)})</option>`
        )
        .join('');

      const target =
        state.outputs.find((f) => f.name === prevVal) || videos[0] || images[0] || state.outputs[0];
      sel.value = target.name;
      displayOutput(target);
    } catch (e) {
      console.error('outputs err', e);
    }
  }

  function displayOutput(fileObj) {
    if (!fileObj) return;
    $('outputInfo').textContent = `${formatBytes(fileObj.sizeBytes)}`;
    const videoEl = $('mainVideoPlayer');
    const imgEl = $('mainStillViewer');
    if (fileObj.kind === 'video') {
      imgEl.hidden = true;
      videoEl.hidden = false;
      if (videoEl.dataset.src !== fileObj.url) {
        videoEl.src = fileObj.url;
        videoEl.dataset.src = fileObj.url;
      }
    } else {
      videoEl.pause();
      videoEl.hidden = true;
      imgEl.hidden = false;
      imgEl.src = `${fileObj.url}?t=${Date.now()}`;
    }
  }

  // ---------- Storyboard & Contact Sheets ----------
  async function loadTimeline() {
    try {
      const res = await apiJson('/api/timeline');
      const banner = $('validationBanner');
      if (!res.exists || !res.timeline) {
        state.timeline = null;
        $('sceneList').innerHTML =
          '<div class="muted-note">아직 video-engine/src/data/timeline.json 이 없습니다. 데모 생성 또는 에이전트 연출을 먼저 실행하세요.</div>';
        $('sbStatsText').textContent = '씬 0개 · 0.0초';
        banner.hidden = true;
        return;
      }

      state.timeline = res.timeline;
      renderStoryboard();
      if (res.validationOutput) {
        banner.hidden = false;
        banner.className = `validation-banner ${res.valid ? 'ok' : 'err'}`;
        banner.textContent = res.validationOutput.trim();
      }
    } catch (e) {
      console.error('loadTimeline err', e);
    }
  }

  function renderStoryboard() {
    const tl = state.timeline;
    if (!tl || !Array.isArray(tl.scenes)) return;
    const totalSec = tl.scenes.reduce((acc, s) => acc + (Number(s.durationSec) || 0), 0);
    $('sbStatsText').textContent = `씬 ${tl.scenes.length}개 · ${totalSec.toFixed(1)}초 · ${tl.theme || 'blue-letter'}`;

    const sceneTypes = ['single', 'split', 'postcard', 'polaroid-stack', 'cutout-hero', 'notebook-outro'];
    const transitions = ['none', 'fade', 'wave', 'diagonal', 'color-bars', 'light-leak'];
    const frames = ['none', 'cream', 'navy', 'tilted-cream'];

    const host = $('sceneList');
    host.innerHTML = '';

    tl.scenes.forEach((scene, idx) => {
      const card = document.createElement('div');
      card.className = 'scene-card';

      const mediaRefs = [];
      if (scene.media?.src) mediaRefs.push(scene.media.src);
      if (scene.leftMedia?.src) mediaRefs.push(scene.leftMedia.src);
      if (scene.rightMedia?.src) mediaRefs.push(scene.rightMedia.src);
      if (Array.isArray(scene.photos)) scene.photos.forEach((p) => p?.src && mediaRefs.push(p.src));
      if (Array.isArray(scene.outroPhotos)) scene.outroPhotos.forEach((p) => p?.src && mediaRefs.push(p.src));
      if (scene.cutoutSrc) mediaRefs.push(`cutout:${scene.cutoutSrc}`);
      if (scene.bgMedia?.src) mediaRefs.push(`bg:${scene.bgMedia.src}`);

      card.innerHTML = `
        <div class="scene-card-head">
          <span class="scene-idx">#${idx + 1} · ${escapeHtml(scene.id || `scene_${idx + 1}`)}</span>
          <div style="display:flex;gap:4px;">
            <button type="button" class="btn btn-ghost btn-xs sb-up" ${idx === 0 ? 'disabled' : ''}>▲</button>
            <button type="button" class="btn btn-ghost btn-xs sb-down" ${idx === tl.scenes.length - 1 ? 'disabled' : ''}>▼</button>
          </div>
        </div>
        <div class="scene-grid">
          <div class="form-group">
            <label>씬 타입</label>
            <select class="sb-type">
              ${sceneTypes.map((t) => `<option value="${t}" ${scene.type === t ? 'selected' : ''}>${t}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>길이 (초)</label>
            <input type="number" step="0.1" min="0.5" max="60" class="sb-dur" value="${Number(scene.durationSec || 3).toFixed(1)}" />
          </div>
          <div class="form-group">
            <label>전환 효과</label>
            <select class="sb-trans">
              ${transitions.map((t) => `<option value="${t}" ${(scene.transitionIn || 'fade') === t ? 'selected' : ''}>${t}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>외곽 프레임</label>
            <select class="sb-frame">
              ${frames.map((f) => `<option value="${f}" ${(scene.outerFrame || 'none') === f ? 'selected' : ''}>${f}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="scene-caption-row">
          <div class="form-group">
            <label>자막 (caption.text)</label>
            <input type="text" class="sb-caption" value="${escapeHtml(scene.caption?.text || '')}" placeholder="자막 없음" />
          </div>
          <div class="form-group">
            <label>타이틀 오버레이 (titleOverlay.title)</label>
            <input type="text" class="sb-title" value="${escapeHtml(scene.titleOverlay?.title || '')}" placeholder="타이틀 없음" />
          </div>
        </div>
        <div class="scene-media-tags">
          ${mediaRefs.map((m) => `<span class="scene-media-tag">${escapeHtml(m)}</span>`).join('')}
        </div>
      `;

      card.querySelector('.sb-type').addEventListener('change', (e) => {
        scene.type = e.target.value;
      });
      card.querySelector('.sb-dur').addEventListener('change', (e) => {
        const val = parseFloat(e.target.value);
        if (val > 0.2) scene.durationSec = val;
        renderStoryboard();
      });
      card.querySelector('.sb-trans').addEventListener('change', (e) => {
        scene.transitionIn = e.target.value;
      });
      card.querySelector('.sb-frame').addEventListener('change', (e) => {
        scene.outerFrame = e.target.value;
      });
      card.querySelector('.sb-caption').addEventListener('input', (e) => {
        const v = e.target.value.trim();
        if (!v) {
          delete scene.caption;
        } else {
          scene.caption = scene.caption || { text: v, position: 'bottom-center', style: 'handwritten' };
          scene.caption.text = v;
        }
      });
      card.querySelector('.sb-title').addEventListener('input', (e) => {
        const v = e.target.value.trim();
        if (!v) {
          delete scene.titleOverlay;
        } else {
          scene.titleOverlay = scene.titleOverlay || {
            title: v,
            style: 'italic-serif',
            position: 'center',
          };
          scene.titleOverlay.title = v;
        }
      });
      card.querySelector('.sb-up').addEventListener('click', () => {
        if (idx > 0) {
          [tl.scenes[idx - 1], tl.scenes[idx]] = [tl.scenes[idx], tl.scenes[idx - 1]];
          renderStoryboard();
        }
      });
      card.querySelector('.sb-down').addEventListener('click', () => {
        if (idx < tl.scenes.length - 1) {
          [tl.scenes[idx], tl.scenes[idx + 1]] = [tl.scenes[idx + 1], tl.scenes[idx]];
          renderStoryboard();
        }
      });

      host.appendChild(card);
    });
  }

  async function saveAndValidateTimeline() {
    if (!state.timeline) {
      toast('저장할 타임라인이 없습니다.', 'err');
      return;
    }
    try {
      const res = await apiJson('/api/timeline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state.timeline),
      });
      const banner = $('validationBanner');
      banner.hidden = false;
      banner.className = `validation-banner ${res.valid ? 'ok' : 'err'}`;
      banner.textContent = res.validationOutput || (res.valid ? '검증 통과' : '검증 오류');
      toast(res.valid ? '타임라인 저장 & Rust 검증 통과!' : '타임라인 검증 오류가 있습니다.', res.valid ? 'ok' : 'err');
      loadStatus();
    } catch (e) {
      toast(`타임라인 저장 실패: ${e.message}`, 'err');
    }
  }

  async function loadSheets() {
    try {
      const res = await apiJson('/api/sheets');
      const grid = $('sheetsGrid');
      const sheets = res.sheets || [];
      if (!sheets.length) {
        grid.innerHTML =
          '<div class="muted-note">생성된 컨택트 시트가 없습니다. 좌측 미디어 탭에서 "Rust 인덱싱 + 시트"를 실행하세요.</div>';
        return;
      }
      grid.innerHTML = sheets
        .map(
          (s) => `
          <div class="sheet-card" data-url="${escapeHtml(s.url)}" data-name="${escapeHtml(s.name)}">
            <img src="${escapeHtml(s.url)}?t=${Date.now()}" alt="${escapeHtml(s.name)}" loading="lazy" />
            <div class="sheet-card-name">${escapeHtml(s.name)}</div>
          </div>
        `
        )
        .join('');
      grid.querySelectorAll('.sheet-card').forEach((card) => {
        card.addEventListener('click', () => openLightbox(card.dataset.name, card.dataset.url));
      });
    } catch (e) {
      console.error('sheets err', e);
    }
  }

  // ---------- Nano Banana 3 Studio ----------
  async function loadSettings() {
    try {
      const s = await apiJson('/api/settings');
      if (s.defaultModel) $('nbModel').value = s.defaultModel;
      $('apiKeyStatusText').textContent = s.hasApiKey
        ? `저장된 API 키: ${s.apiKeyMasked}`
        : '저장된 키 없음 (환경변수 GEMINI_API_KEY 또는 여기에 입력)';
    } catch (e) {
      console.error('settings err', e);
    }
  }

  async function loadNbGallery() {
    try {
      const [mediaRes, cutoutRes] = await Promise.all([
        apiJson('/api/media'),
        apiJson('/api/cutouts'),
      ]);
      const items = [
        ...(cutoutRes.files || []).map((f) => ({ ...f, badge: 'CUTOUT', isCutout: true })),
        ...(mediaRes.files || [])
          .filter((f) => f.name.startsWith('nb_') && f.kind === 'image')
          .map((f) => ({ ...f, badge: 'NB3', isCutout: false })),
      ];
      const host = $('nbGallery');
      if (!items.length) {
        host.innerHTML =
          '<div class="muted-note">아직 생성된 나노 바나나 이미지나 누끼 에셋이 없습니다.</div>';
        return;
      }
      host.innerHTML = items
        .map(
          (item) => `
          <div class="media-item">
            <div class="media-thumb-box" style="cursor:pointer;" onclick="">
              <img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.name)}" loading="lazy" />
              <span class="media-kind-badge">${item.badge}</span>
            </div>
            <div class="media-meta">
              <div class="media-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</div>
              <div class="media-actions">
                <button type="button" class="nb-view-btn" data-name="${escapeHtml(item.name)}" data-url="${escapeHtml(item.url)}">확대</button>
                ${
                  !item.isCutout
                    ? `<button type="button" class="nb-cutout-btn" data-name="${escapeHtml(item.name)}">누끼</button>`
                    : ''
                }
              </div>
            </div>
          </div>
        `
        )
        .join('');

      host.querySelectorAll('.nb-view-btn').forEach((b) => {
        b.addEventListener('click', () => openLightbox(b.dataset.name, b.dataset.url));
      });
      host.querySelectorAll('.nb-cutout-btn').forEach((b) => {
        b.addEventListener('click', () => startJob({ action: 'cutout', file: b.dataset.name }));
      });
    } catch (e) {
      console.error('nbGallery err', e);
    }
  }

  function initNanoBanana() {
    $('btnToggleNbSettings').addEventListener('click', () => {
      $('nbSettingsDrawer').hidden = !$('nbSettingsDrawer').hidden;
    });

    document.querySelectorAll('.nb-preset').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('nbPrompt').value = btn.dataset.prompt;
      });
    });

    $('btnSaveApiKey').addEventListener('click', async () => {
      const key = $('geminiApiKeyInput').value.trim();
      if (!key) {
        toast('API 키를 입력하세요.', 'err');
        return;
      }
      try {
        await apiJson('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            geminiApiKey: key,
            defaultModel: $('nbModel').value,
          }),
        });
        $('geminiApiKeyInput').value = '';
        toast('Gemini API 키가 로컬에 저장되었습니다.');
        loadSettings();
      } catch (e) {
        toast(`저장 실패: ${e.message}`, 'err');
      }
    });

    $('btnClearApiKey').addEventListener('click', async () => {
      try {
        await apiJson('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clearApiKey: true }),
        });
        toast('API 키가 삭제되었습니다.');
        loadSettings();
      } catch (e) {
        toast(`삭제 실패: ${e.message}`, 'err');
      }
    });

    $('btnNbGenerate').addEventListener('click', async () => {
      const prompt = $('nbPrompt').value.trim();
      if (!prompt) {
        toast('생성할 이미지 프롬프트를 입력하세요.', 'err');
        return;
      }
      const btn = $('btnNbGenerate');
      btn.disabled = true;
      btn.textContent = '생성 중...';
      try {
        const res = await apiJson('/api/nanobanana/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt,
            model: $('nbModel').value,
            aspectRatio: $('nbAspect').value,
            target: $('nbTarget').value,
          }),
        });
        toast(`나노 바나나 이미지 저장됨: ${res.filename}`);
        await Promise.all([loadNbGallery(), loadMedia(), loadStatus()]);
      } catch (e) {
        toast(`이미지 생성 실패: ${e.message}`, 'err');
      } finally {
        btn.disabled = false;
        btn.textContent = '이미지 생성';
      }
    });
  }

  // ---------- Jobs & Live Logs ----------
  function appendLogLine(lineObj) {
    const logEl = $('consoleLog');
    const nearBottom =
      logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 60;
    const div = document.createElement('div');
    div.className = `log-line ${lineObj.level || ''}`;
    div.textContent = lineObj.text;
    logEl.appendChild(div);
    while (logEl.children.length > 600) {
      logEl.removeChild(logEl.firstChild);
    }
    if (nearBottom) {
      logEl.scrollTop = logEl.scrollHeight;
    }
  }

  async function pollLogs() {
    try {
      const res = await apiJson(`/api/logs?since=${state.logSeq}`);
      if (Array.isArray(res.lines) && res.lines.length) {
        res.lines.forEach(appendLogLine);
      }
      if (typeof res.nextSeq === 'number') {
        state.logSeq = res.nextSeq;
      }

      const wasRunning = state.isJobRunning;
      const job = res.job;
      if (job) {
        state.isJobRunning = job.status === 'running';
        $('jobLabel').textContent = job.label || job.status;
        $('jobDot').className = `job-dot ${job.status || 'idle'}`;
        $('btnStopJob').disabled = !state.isJobRunning;
        $('btnRunAgent').disabled = state.isJobRunning;
        if (job.elapsedMs != null) {
          $('jobElapsed').textContent = `${(job.elapsedMs / 1000).toFixed(1)}s`;
        }
      } else {
        state.isJobRunning = false;
        $('jobDot').className = 'job-dot idle';
        $('jobLabel').textContent = '대기 중';
        $('jobElapsed').textContent = '';
        $('btnStopJob').disabled = true;
        $('btnRunAgent').disabled = false;
      }

      if (wasRunning && !state.isJobRunning) {
        await refreshWorkspace();
        if (job?.status === 'succeeded') {
          toast(`작업 완료: ${job.label}`);
        } else if (job?.status === 'failed') {
          toast(`작업 종료 (코드 ${job.exitCode ?? '?'})`, 'err');
        }
      }
    } catch {
      // Ignore transient poll glitches during shutdown
    } finally {
      scheduleNextPoll();
    }
  }

  function scheduleNextPoll() {
    clearTimeout(state.pollTimer);
    state.pollTimer = setTimeout(pollLogs, state.isJobRunning ? 400 : 1800);
  }

  async function startJob(payload) {
    try {
      const fullPayload = {
        agentId: state.selectedAgentId,
        customTemplate: $('customAgentInput').value.trim(),
        autoApprove: $('chkAutoApprove').checked,
        ...payload,
      };
      const res = await apiJson('/api/jobs/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fullPayload),
      });
      state.isJobRunning = true;
      $('btnStopJob').disabled = false;
      $('btnRunAgent').disabled = true;
      $('jobDot').className = 'job-dot running';
      $('jobLabel').textContent = res.label || '실행 중';
      toast(`작업 시작: ${res.label}`);
      clearTimeout(state.pollTimer);
      pollLogs();
    } catch (e) {
      toast(`실행 불가: ${e.message}`, 'err');
    }
  }

  async function stopJob() {
    try {
      await apiJson('/api/jobs/stop', { method: 'POST' });
      toast('작업 중지 요청을 보냈습니다.');
    } catch (e) {
      toast(`중지 실패: ${e.message}`, 'err');
    }
  }

  // ---------- Workbench Controls & Wiring ----------
  function initControls() {
    $('btnLoadDemo').addEventListener('click', () => startJob({ action: 'demo' }));
    $('btnHeroDemo').addEventListener('click', () => startJob({ action: 'demo' }));
    $('btnHeroFullAuto').addEventListener('click', () =>
      startJob({
        action: 'full-pipeline',
        prompt:
          'input/brief.md 와 work/media_manifest.json, work/audio_map.json, work/sheets/ 를 확인해서 감성적인 timeline.json 을 작성하고 검증까지 완료해줘.',
      })
    );

    $('btnAnalyzeAll').addEventListener('click', () => startJob({ action: 'analyze' }));
    $('btnIndexMedia').addEventListener('click', () => startJob({ action: 'index' }));
    $('btnAnalyzeAudio').addEventListener('click', () => startJob({ action: 'audio' }));
    $('btnRenderDraft').addEventListener('click', () => startJob({ action: 'render-draft' }));
    $('btnRenderFinal').addEventListener('click', () =>
      startJob({ action: 'render-final', nvenc: true })
    );
    $('btnOpenStudio').addEventListener('click', () => startJob({ action: 'studio' }));
    $('btnSaveTimeline').addEventListener('click', saveAndValidateTimeline);

    $('btnCaptureStill').addEventListener('click', () => {
      const video = $('mainVideoPlayer');
      const sec = Number.isFinite(video.currentTime) ? video.currentTime : 2.5;
      startJob({ action: 'render-still', sec: Number(sec.toFixed(2)) });
    });

    $('outputSelect').addEventListener('change', (e) => {
      const found = state.outputs.find((f) => f.name === e.target.value);
      displayOutput(found);
    });

    const openTarget = (target) =>
      apiJson('/api/open-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target }),
      }).catch((e) => toast(`열기 실패: ${e.message}`, 'err'));

    $('btnOpenMediaFolder').addEventListener('click', () => openTarget('media'));
    $('btnOpenBgmFolder').addEventListener('click', () => openTarget('bgm'));
    $('btnOpenOutFolder').addEventListener('click', () => openTarget('out'));
    $('btnOpenTerminal').addEventListener('click', () => openTarget('terminal'));

    $('btnClearLogs').addEventListener('click', () => {
      $('consoleLog').innerHTML = '';
    });

    const quickPrompts = {
      full: null,
      direct:
        'input/brief.md 와 work/media_manifest.json, work/audio_map.json, work/sheets/ 이미지를 살펴보고, 레퍼런스 스타일(종이비행기, 엽서, 폴라로이드, 손글씨 자막, 비트 전환)로 video-engine/src/data/timeline.json 을 완성한 뒤 recap-core validate 를 통과시켜줘.',
      captions:
        '현재 video-engine/src/data/timeline.json 의 자막(caption.text)과 오프닝/엔딩 문구를 input/brief.md 분위기에 맞춰 더 서정적이고 여운이 남는 한국어 문구로 다듬고 검증해줘.',
      tempo:
        'work/audio_map.json 의 BPM과 비트 타임스탬프를 참고해서 video-engine/src/data/timeline.json 씬 길이를 비트에 맞게 리듬감 있게 재조정하고 검증해줘.',
    };

    document.querySelectorAll('[data-quick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.quick;
        if (key === 'full') {
          startJob({
            action: 'full-pipeline',
            prompt: quickPrompts.direct,
          });
        } else {
          $('agentPromptInput').value = quickPrompts[key] || '';
          $('agentPromptInput').focus();
        }
      });
    });

    $('btnRunAgent').addEventListener('click', () => {
      const prompt = $('agentPromptInput').value.trim();
      if (!prompt) {
        toast('에이전트에게 보낼 지시사항을 입력하세요.', 'err');
        return;
      }
      startJob({ action: 'agent', prompt });
    });

    $('agentPromptInput').addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        $('btnRunAgent').click();
      }
    });

    $('btnStopJob').addEventListener('click', stopJob);

    $('customAgentInput').addEventListener('change', () => {
      apiJson('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customAgentTemplate: $('customAgentInput').value.trim() }),
      }).catch(() => {});
    });

    $('btnShutdownApp').addEventListener('click', async () => {
      try {
        await apiJson('/api/shutdown', { method: 'POST' });
        toast('Recap Studio 서버가 종료됩니다. 창을 닫으셔도 됩니다.');
      } catch {
        toast('서버가 이미 종료되었습니다.');
      }
    });
  }

  function openLightbox(title, url) {
    $('lightboxTitle').textContent = title || '이미지 보기';
    $('lightboxImg').src = url;
    $('lightboxModal').hidden = false;
  }

  function initLightbox() {
    $('btnCloseLightbox').addEventListener('click', () => {
      $('lightboxModal').hidden = true;
    });
    $('lightboxModal').addEventListener('click', (e) => {
      if (e.target === $('lightboxModal')) {
        $('lightboxModal').hidden = true;
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('lightboxModal').hidden) {
        $('lightboxModal').hidden = true;
      }
    });
  }

  async function refreshWorkspace() {
    await Promise.all([
      loadStatus(),
      loadMedia(),
      loadBgm(),
      loadAudioMap(),
      loadOutputs(),
      loadTimeline(),
      loadSheets(),
    ]);
  }

  async function bootstrap() {
    initTabs();
    initBrief();
    initNanoBanana();
    initControls();
    initLightbox();

    wireDropzone(
      $('mediaDropzone'),
      $('mediaFileInput'),
      $('btnPickMedia'),
      '/api/upload/media',
      loadMedia
    );
    wireDropzone(
      $('bgmDropzone'),
      $('bgmFileInput'),
      $('btnPickBgm'),
      '/api/upload/bgm',
      loadBgm
    );

    await loadAgents();
    await loadBrief();
    await refreshWorkspace();
    pollLogs();
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})();
