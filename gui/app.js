(() => {
  'use strict';

  const THEME_PALETTES = {
    'blue-letter': {
      primary: '#1B49C8',
      secondary: '#7CC8F8',
      accent: '#FF7A5C',
      cream: '#FAF7F0',
      navy: '#162C5B',
      textDark: '#1E2A4A',
      warmGlow: '#FFD993',
      airmailColors: ['#E0635A', '#3B6FD8'],
    },
    'warm-retreat': {
      primary: '#D9822B',
      secondary: '#EFC98E',
      accent: '#5C8D76',
      cream: '#FBF6EE',
      navy: '#2B3548',
      textDark: '#2E2A24',
      warmGlow: '#FFE1A8',
      airmailColors: ['#D9822B', '#5C8D76'],
    },
    'sunny-travel': {
      primary: '#1C7ED6',
      secondary: '#4ECDC4',
      accent: '#FF8E72',
      cream: '#FAF9F5',
      navy: '#153250',
      textDark: '#17304A',
      warmGlow: '#FFE29A',
      airmailColors: ['#FF8E72', '#1C7ED6'],
    },
    'autumn-memory': {
      primary: '#C65D3B',
      secondary: '#E2A84B',
      accent: '#63785B',
      cream: '#F7F1E5',
      navy: '#2E3830',
      textDark: '#332820',
      warmGlow: '#F5C478',
      airmailColors: ['#C65D3B', '#63785B'],
    },
  };

  const state = {
    selectedAgentId: 'claude',
    agents: [],
    briefTheme: 'warm-retreat',
    timeline: null,
    selectedSceneIdx: 0,
    selectedPhotoIdx: 0,
    inlineEditField: null,
    publicMedia: [],
    mediaFiles: [],
    selectedMediaNames: new Set(),
    bgmFiles: [],
    bgmPlaylist: [],
    activeBgm: null,
    ytdlpInstalled: false,
    outputs: [],
    nbAuthMode: 'antigravity',
    agyLoggedIn: false,
    agyInstalled: false,
    logSeq: 0,
    isJobRunning: false,
    pollTimer: null,
    targetDurationSec: null,
    activeProjectId: 'default',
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
    setTimeout(() => el.remove(), 3500);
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

  function mediaSrcToPreviewUrl(relSrc) {
    if (!relSrc) return '';
    const clean = String(relSrc).replace(/^\/+/, '');
    if (clean.startsWith('media/')) {
      return `/api/file/public-media/${encodeURIComponent(clean.slice('media/'.length))}`;
    }
    if (clean.startsWith('cutouts/')) {
      return `/api/file/cutouts/${encodeURIComponent(clean.slice('cutouts/'.length))}`;
    }
    return `/api/file/public-media/${encodeURIComponent(clean)}`;
  }

  // ---------- Canvas Scale Observer ----------
  function updateCanvasScale() {
    const vp = $('sceneCanvasViewport');
    const stage = $('sceneStage1080');
    if (!vp || !stage) return;
    const w = vp.clientWidth;
    if (w > 20) {
      stage.style.setProperty('--canvas-scale', String(w / 1920));
    }
  }

  function initCanvasResizeObserver() {
    const vp = $('sceneCanvasViewport');
    if (!vp || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => updateCanvasScale());
    ro.observe(vp);
  }

  // ---------- Navigation Tabs ----------
  function initTabs() {
    document.querySelectorAll('[data-left-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.leftTab;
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
        document.querySelectorAll('[data-center-tab]').forEach((b) => {
          b.classList.toggle('active', b === btn);
          b.setAttribute('aria-selected', String(b === btn));
        });
        document.querySelectorAll('.center-section').forEach((sec) => {
          sec.classList.toggle('active', sec.id === `centerTab-${target}`);
        });
        if (target === 'storyboard') {
          loadPublicMedia().then(() => {
            loadTimeline();
            loadSheets();
            requestAnimationFrame(updateCanvasScale);
          });
        } else if (target === 'nanobanana') {
          loadNbGallery();
          loadSettings();
          refreshAntigravityAuth();
        }
      });
    });

    document.querySelectorAll('[data-sb-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const view = btn.dataset.sbView;
        document.querySelectorAll('[data-sb-view]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        $('sbTimelineView').hidden = view !== 'timeline';
        $('sbSheetsView').hidden = view !== 'sheets';
        $('sceneNavControls').hidden = view !== 'timeline';
        $('scenePillsStrip').hidden = view !== 'timeline';
        if (view === 'sheets') loadSheets();
        else requestAnimationFrame(updateCanvasScale);
      });
    });
  }

  // ---------- Status, Settings & Projects ----------
  async function loadStatus() {
    try {
      const s = await apiJson('/api/status');
      $('workspacePath').textContent = s.workspaceRoot || '';
      $('workspacePath').title = s.workspaceRoot || '';
      $('activeProjectName').textContent = s.activeProjectName || '기본 회고 프로젝트';
      state.activeProjectId = s.activeProjectId || 'default';
      $('mediaCountBadge').textContent = String(s.mediaCount ?? 0);
      $('bgmCountBadge').textContent = String(s.bgmCount ?? 0);

      $('pillBrief').classList.toggle('ready', Boolean(s.hasBrief));
      $('pillMedia').classList.toggle('ready', (s.mediaCount ?? 0) > 0);
      $('pillAudio').classList.toggle('ready', Boolean(s.hasAudioMap));
      $('pillTimeline').classList.toggle('ready', Boolean(s.hasTimeline));

      if ($('outputDirInput') && document.activeElement !== $('outputDirInput')) {
        $('outputDirInput').value = s.outputDir || '';
      }
      if ($('outputNameInput') && document.activeElement !== $('outputNameInput')) {
        $('outputNameInput').value = s.outputName || '';
      }

      const hwParts = [];
      hwParts.push(s.gpuName || 'CPU 모드');
      if (s.hasFfmpeg) hwParts.push('FFmpeg');
      if (s.hasYtdlp) hwParts.push('yt-dlp');
      if (s.hasNode) hwParts.push('Remotion');
      $('hwBadge').textContent = hwParts.join(' · ');
    } catch (e) {
      console.error('status err', e);
    }
  }

  async function loadProjectsModal() {
    try {
      const res = await apiJson('/api/projects');
      const projects = res.projects || [];
      const host = $('projectList');
      if (!projects.length) {
        host.innerHTML = '<div class="muted-note">저장된 프로젝트가 없습니다.</div>';
        return;
      }
      host.innerHTML = projects
        .map((p) => {
          const active = p.id === res.activeId;
          const durText = p.targetDurationSec ? `${Math.round(p.targetDurationSec)}초` : 'BGM 맞춤';
          return `
            <div class="project-row ${active ? 'active' : ''}">
              <div>
                <div style="font-weight:700;font-size:13px;">${escapeHtml(p.name)}</div>
                <div class="project-row-meta">테마: ${escapeHtml(p.theme || 'warm-retreat')} · 사진/영상 ${p.mediaCount}개 · 음악 ${p.bgmCount}곡 · 목표길이: ${durText}</div>
              </div>
              <div class="project-row-actions">
                ${
                  active
                    ? '<span class="btn btn-xs" style="background:rgba(56,178,122,0.2);color:#7ee0ad;cursor:default;">현재 열림</span>'
                    : `<button type="button" class="btn btn-primary btn-xs proj-switch" data-id="${escapeHtml(p.id)}">열기</button>`
                }
                <button type="button" class="btn btn-ghost btn-xs proj-rename" data-id="${escapeHtml(p.id)}" data-name="${escapeHtml(p.name)}">이름</button>
                <button type="button" class="btn btn-ghost btn-xs btn-danger-subtle proj-del" data-id="${escapeHtml(p.id)}" data-name="${escapeHtml(p.name)}">삭제</button>
              </div>
            </div>
          `;
        })
        .join('');

      host.querySelectorAll('.proj-switch').forEach((b) => {
        b.addEventListener('click', async () => {
          try {
            await apiJson('/api/projects/switch', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: b.dataset.id }),
            });
            $('projectModal').hidden = true;
            toast('프로젝트를 전환했습니다.');
            await refreshWorkspace();
            await loadBrief();
          } catch (e) {
            toast(`전환 실패: ${e.message}`, 'err');
          }
        });
      });

      host.querySelectorAll('.proj-rename').forEach((b) => {
        b.addEventListener('click', async () => {
          const nextName = window.prompt('새 프로젝트 이름을 입력하세요:', b.dataset.name || '');
          if (!nextName || !nextName.trim()) return;
          try {
            await apiJson('/api/projects/rename', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: b.dataset.id, name: nextName.trim() }),
            });
            loadProjectsModal();
            loadStatus();
          } catch (e) {
            toast(`이름 변경 실패: ${e.message}`, 'err');
          }
        });
      });

      host.querySelectorAll('.proj-del').forEach((b) => {
        b.addEventListener('click', async () => {
          if (!window.confirm(`"${b.dataset.name}" 프로젝트와 포함된 미디어를 모두 삭제할까요?`)) return;
          try {
            await apiJson(`/api/projects/${encodeURIComponent(b.dataset.id)}`, { method: 'DELETE' });
            toast('프로젝트를 삭제했습니다.');
            await loadProjectsModal();
            await refreshWorkspace();
            await loadBrief();
          } catch (e) {
            toast(`삭제 실패: ${e.message}`, 'err');
          }
        });
      });
    } catch (e) {
      toast(`프로젝트 목록 조회 실패: ${e.message}`, 'err');
    }
  }

  function initProjects() {
    $('btnOpenProjectModal').addEventListener('click', () => {
      $('projectModal').hidden = false;
      loadProjectsModal();
    });
    $('btnCloseProjectModal').addEventListener('click', () => {
      $('projectModal').hidden = true;
    });
    $('projectModal').addEventListener('click', (e) => {
      if (e.target === $('projectModal')) $('projectModal').hidden = true;
    });

    $('btnCreateProject').addEventListener('click', async () => {
      const name = $('newProjName').value.trim();
      if (!name) {
        toast('새 프로젝트 이름을 입력하세요.', 'err');
        return;
      }
      const durVal = $('newProjDur').value;
      const targetDurationSec = durVal ? Number(durVal) : null;
      try {
        await apiJson('/api/projects/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name,
            theme: $('newProjTheme').value,
            targetDurationSec,
          }),
        });
        $('newProjName').value = '';
        $('projectModal').hidden = true;
        toast(`새 프로젝트 "${name}" 가 생성되었습니다.`);
        await refreshWorkspace();
        await loadBrief();
      } catch (e) {
        toast(`생성 실패: ${e.message}`, 'err');
      }
    });
  }

  // ---------- Agents ----------
  async function loadAgents() {
    try {
      const [agentRes, settingsRes] = await Promise.all([
        apiJson('/api/agents'),
        apiJson('/api/settings').catch(() => ({})),
      ]);
      state.agents = agentRes.agents || [];
      if (settingsRes.customAgentTemplate) {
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
      const dotClass = agent.id === 'custom' ? 'custom' : agent.installed ? 'installed' : '';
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
    const cur = state.agents.find((a) => a.id === state.selectedAgentId);
    if (cur) {
      const stTxt = cur.id === 'custom' ? '커스텀 CLI' : cur.installed ? `연결 가능 · ${cur.command}` : `미설치 (${cur.command})`;
      $('wbAgentSummary').textContent = `${cur.name} (${stTxt})`;
    }
  }

  // ---------- Brief Editor (with Target Duration & Plain-Korean Audio Mode) ----------
  function syncDurationInputs(sec) {
    if (sec && sec >= 5) {
      state.targetDurationSec = sec;
      $('briefDurationMode').value = 'custom';
      $('briefDurationCustomBox').hidden = false;
      $('briefTargetMin').value = String(Math.floor(sec / 60));
      $('briefTargetSec').value = String(Math.round(sec % 60));
    } else {
      state.targetDurationSec = null;
      $('briefDurationMode').value = 'auto';
      $('briefDurationCustomBox').hidden = true;
    }
  }

  function getConfiguredDurationSec() {
    if ($('briefDurationMode').value !== 'custom') return null;
    const m = Math.max(0, Number($('briefTargetMin').value) || 0);
    const s = Math.max(0, Math.min(59, Number($('briefTargetSec').value) || 0));
    const total = m * 60 + s;
    return total >= 5 ? total : 30;
  }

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
      $('briefAudioMode').value = b.audioMode || 'duck';
      selectThemeCard(b.theme || 'warm-retreat');
      syncDurationInputs(b.targetDurationSec || null);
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

    $('briefDurationMode').addEventListener('change', () => {
      const isCustom = $('briefDurationMode').value === 'custom';
      $('briefDurationCustomBox').hidden = !isCustom;
    });

    document.querySelectorAll('.dur-preset').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDurationInputs(Number(btn.dataset.sec));
      });
    });

    $('btnSaveBrief').addEventListener('click', async () => {
      const td = getConfiguredDurationSec();
      state.targetDurationSec = td;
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
            audioMode: $('briefAudioMode').value,
            targetDurationSec: td,
          }),
        });
        toast('기본 정보가 저장되었습니다.');
        loadStatus();
      } catch (e) {
        toast(`저장 실패: ${e.message}`, 'err');
      }
    });
  }

  // ---------- Media & Bulk Delete ----------
  async function uploadRawFile(endpoint, file) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'X-Filename': encodeURIComponent(file.name),
        'Content-Type': 'application/octet-stream',
      },
      body: file,
    });
    if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
    return res.json();
  }

  function wireDropzone(zoneEl, inputEl, triggerBtn, endpoint, onDone) {
    triggerBtn.addEventListener('click', () => inputEl.click());
    const handleFiles = async (fileList) => {
      const files = Array.from(fileList || []);
      if (!files.length) return;
      toast(`${files.length}개 파일 올리는 중...`);
      let okCount = 0;
      for (const f of files) {
        try {
          await uploadRawFile(endpoint, f);
          okCount++;
        } catch (e) {
          toast(`${f.name} 업로드 실패: ${e.message}`, 'err');
        }
      }
      if (okCount > 0) toast(`${okCount}개 파일 업로드 완료`);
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

  function updateMediaBulkBarUI() {
    const n = state.selectedMediaNames.size;
    $('btnMediaDeleteSelected').disabled = n === 0;
    $('btnMediaDeleteSelected').textContent = n > 0 ? `선택 삭제 (${n})` : '선택 삭제';
    $('chkMediaSelectAll').checked = state.mediaFiles.length > 0 && n === state.mediaFiles.length;
  }

  async function loadPublicMedia() {
    try {
      const res = await apiJson('/api/public-media');
      state.publicMedia = res.files || [];
    } catch {
      state.publicMedia = [];
    }
    if (state.timeline) renderSceneInspector();
  }

  async function loadMedia() {
    try {
      const data = await apiJson('/api/media');
      state.mediaFiles = data.files || [];
      const validNames = new Set(state.mediaFiles.map((f) => f.name));
      state.selectedMediaNames.forEach((n) => {
        if (!validNames.has(n)) state.selectedMediaNames.delete(n);
      });

      const list = $('mediaList');
      if (!state.mediaFiles.length) {
        list.innerHTML =
          '<div class="muted-note" style="grid-column: 1 / -1; padding: 12px 4px;">올려진 사진·영상이 없습니다. 파일을 끌어다 놓거나 상단 "데모 체험"을 눌러보세요.</div>';
        updateMediaBulkBarUI();
        return;
      }

      list.innerHTML = state.mediaFiles
        .map((f) => {
          const checked = state.selectedMediaNames.has(f.name) ? 'checked' : '';
          const preview =
            f.kind === 'video'
              ? `<video src="${escapeHtml(f.url)}#t=0.5" muted preload="metadata"></video>`
              : `<img src="${escapeHtml(f.url)}" alt="${escapeHtml(f.name)}" loading="lazy" />`;
          const cutoutBtn =
            f.kind === 'image'
              ? `<button type="button" class="btn-cutout" data-name="${escapeHtml(f.name)}">배경 제거</button>`
              : '';
          return `
            <div class="media-item">
              <div class="media-thumb-box">
                ${preview}
                <span class="media-kind-badge">${f.kind === 'video' ? '영상' : '사진'}</span>
                <input type="checkbox" class="media-select-chk" data-name="${escapeHtml(f.name)}" ${checked} />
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

      list.querySelectorAll('.media-select-chk').forEach((chk) => {
        chk.addEventListener('change', () => {
          if (chk.checked) state.selectedMediaNames.add(chk.dataset.name);
          else state.selectedMediaNames.delete(chk.dataset.name);
          updateMediaBulkBarUI();
        });
      });

      list.querySelectorAll('.btn-cutout').forEach((btn) => {
        btn.addEventListener('click', () => startJob({ action: 'cutout', file: btn.dataset.name }));
      });

      list.querySelectorAll('.btn-del').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await apiJson(`/api/media/${encodeURIComponent(btn.dataset.name)}`, { method: 'DELETE' });
          toast('파일을 삭제했습니다.');
          await loadMedia();
          loadStatus();
        });
      });

      updateMediaBulkBarUI();
    } catch (e) {
      console.error('loadMedia err', e);
    }
  }

  function initMediaBulkActions() {
    $('chkMediaSelectAll').addEventListener('change', () => {
      if ($('chkMediaSelectAll').checked) {
        state.mediaFiles.forEach((f) => state.selectedMediaNames.add(f.name));
      } else {
        state.selectedMediaNames.clear();
      }
      loadMedia();
    });

    $('btnMediaDeleteSelected').addEventListener('click', async () => {
      const names = Array.from(state.selectedMediaNames);
      if (!names.length) return;
      if (!window.confirm(`선택한 사진·영상 ${names.length}개를 삭제할까요?`)) return;
      try {
        await apiJson('/api/media/bulk-delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ names, deleteAll: false }),
        });
        state.selectedMediaNames.clear();
        toast(`${names.length}개 파일 삭제 완료`);
        await loadMedia();
        await loadPublicMedia();
        loadStatus();
      } catch (e) {
        toast(`삭제 실패: ${e.message}`, 'err');
      }
    });

    $('btnMediaClearAll').addEventListener('click', async () => {
      if (!state.mediaFiles.length) return;
      if (!window.confirm('현재 프로젝트의 모든 사진·영상을 한 번에 비울까요?')) return;
      try {
        await apiJson('/api/media/bulk-delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deleteAll: true }),
        });
        state.selectedMediaNames.clear();
        toast('사진·영상 목록을 모두 비웠습니다.');
        await loadMedia();
        await loadPublicMedia();
        loadStatus();
      } catch (e) {
        toast(`일괄 삭제 실패: ${e.message}`, 'err');
      }
    });
  }

  // ---------- Multi-BGM Playlist & YouTube (yt-dlp) ----------
  async function loadBgm() {
    try {
      const data = await apiJson('/api/bgm');
      state.bgmFiles = data.files || [];
      state.bgmPlaylist = data.playlist || [];
      state.ytdlpInstalled = Boolean(data.ytdlpInstalled);
      $('ytdlpInstallBanner').hidden = state.ytdlpInstalled;

      renderBgmList();
    } catch (e) {
      console.error('loadBgm err', e);
    }
  }

  function renderBgmList() {
    const host = $('bgmList');
    if (!state.bgmFiles.length) {
      host.innerHTML = '<div class="muted-note">등록된 음악이 없습니다. 파일을 올리거나 유튜브에서 가져오세요.</div>';
      $('bgmPlayerBox').hidden = true;
      return;
    }

    // Order selected playlist items first (in playlist order), then unchecked files
    const fileMap = new Map(state.bgmFiles.map((f) => [f.name, f]));
    const ordered = [];
    for (const name of state.bgmPlaylist) {
      if (fileMap.has(name)) ordered.push(fileMap.get(name));
    }
    for (const f of state.bgmFiles) {
      if (!state.bgmPlaylist.includes(f.name)) ordered.push(f);
    }

    if (!state.activeBgm || !fileMap.has(state.activeBgm)) {
      state.activeBgm = ordered[0].name;
    }

    host.innerHTML = ordered
      .map((f) => {
        const idx = state.bgmPlaylist.indexOf(f.name);
        const selected = idx >= 0;
        const playing = f.name === state.activeBgm;
        return `
          <div class="bgm-row ${selected ? 'selected' : ''} ${playing ? 'playing' : ''}">
            <input type="checkbox" class="bgm-chk" data-name="${escapeHtml(f.name)}" ${selected ? 'checked' : ''} title="이 음악을 영상 배경음악에 포함" />
            <span class="bgm-order-badge ${selected ? '' : 'off'}">${selected ? `${idx + 1}번` : '-'}</span>
            <div class="bgm-row-info">
              <div class="bgm-row-name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</div>
              <div class="bgm-row-size">${formatBytes(f.sizeBytes)}</div>
            </div>
            <div class="bgm-row-btns">
              <button type="button" class="bgm-mini-btn bgm-up" data-name="${escapeHtml(f.name)}" ${!selected || idx === 0 ? 'disabled' : ''}>▲</button>
              <button type="button" class="bgm-mini-btn bgm-down" data-name="${escapeHtml(f.name)}" ${!selected || idx === state.bgmPlaylist.length - 1 ? 'disabled' : ''}>▼</button>
              <button type="button" class="bgm-mini-btn bgm-play" data-name="${escapeHtml(f.name)}" data-url="${escapeHtml(f.url)}">▶</button>
              <button type="button" class="bgm-mini-btn bgm-del" data-name="${escapeHtml(f.name)}">×</button>
            </div>
          </div>
        `;
      })
      .join('');

    const activeObj = fileMap.get(state.activeBgm) || ordered[0];
    $('bgmPlayerBox').hidden = false;
    $('bgmNowPlaying').textContent = `미리듣기: ${activeObj.name}`;
    if ($('bgmAudioPlayer').dataset.currentSrc !== activeObj.url) {
      $('bgmAudioPlayer').src = activeObj.url;
      $('bgmAudioPlayer').dataset.currentSrc = activeObj.url;
    }

    host.querySelectorAll('.bgm-chk').forEach((chk) => {
      chk.addEventListener('change', () => {
        const name = chk.dataset.name;
        if (chk.checked) {
          if (!state.bgmPlaylist.includes(name)) state.bgmPlaylist.push(name);
        } else {
          state.bgmPlaylist = state.bgmPlaylist.filter((x) => x !== name);
        }
        renderBgmList();
      });
    });

    host.querySelectorAll('.bgm-up').forEach((b) => {
      b.addEventListener('click', () => {
        const i = state.bgmPlaylist.indexOf(b.dataset.name);
        if (i > 0) {
          [state.bgmPlaylist[i - 1], state.bgmPlaylist[i]] = [state.bgmPlaylist[i], state.bgmPlaylist[i - 1]];
          renderBgmList();
        }
      });
    });

    host.querySelectorAll('.bgm-down').forEach((b) => {
      b.addEventListener('click', () => {
        const i = state.bgmPlaylist.indexOf(b.dataset.name);
        if (i >= 0 && i < state.bgmPlaylist.length - 1) {
          [state.bgmPlaylist[i], state.bgmPlaylist[i + 1]] = [state.bgmPlaylist[i + 1], state.bgmPlaylist[i]];
          renderBgmList();
        }
      });
    });

    host.querySelectorAll('.bgm-play').forEach((b) => {
      b.addEventListener('click', () => {
        state.activeBgm = b.dataset.name;
        $('bgmAudioPlayer').src = b.dataset.url;
        $('bgmAudioPlayer').dataset.currentSrc = b.dataset.url;
        $('bgmAudioPlayer').play().catch(() => {});
        renderBgmList();
      });
    });

    host.querySelectorAll('.bgm-del').forEach((b) => {
      b.addEventListener('click', async () => {
        await apiJson(`/api/bgm/${encodeURIComponent(b.dataset.name)}`, { method: 'DELETE' });
        toast('배경음악을 삭제했습니다.');
        await loadBgm();
        loadStatus();
      });
    });
  }

  function initYouTubeAndBgm() {
    $('btnApplyBgmPlaylist').addEventListener('click', async () => {
      if (!state.bgmPlaylist.length) {
        toast('사용할 음악을 1곡 이상 체크해주세요.', 'err');
        return;
      }
      const btn = $('btnApplyBgmPlaylist');
      btn.disabled = true;
      btn.textContent = '적용 및 분석 중...';
      try {
        await apiJson('/api/bgm/playlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ playlist: state.bgmPlaylist }),
        });
        toast(`배경음악 ${state.bgmPlaylist.length}곡 순서 적용 & 박자 분석 완료!`);
        await Promise.all([loadAudioMap(), loadTimeline(), loadStatus()]);
      } catch (e) {
        toast(`음악 적용 실패: ${e.message}`, 'err');
      } finally {
        btn.disabled = false;
        btn.textContent = '선택 음악 순서 적용 & 박자 분석';
      }
    });

    $('btnBgmClearAll').addEventListener('click', async () => {
      if (!state.bgmFiles.length) return;
      if (!window.confirm('등록된 배경음악을 모두 비울까요?')) return;
      await apiJson('/api/bgm/bulk-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deleteAll: true }),
      });
      toast('배경음악 목록을 비웠습니다.');
      await loadBgm();
      await loadAudioMap();
      loadStatus();
    });

    $('btnInstallYtdlp').addEventListener('click', async () => {
      const btn = $('btnInstallYtdlp');
      btn.disabled = true;
      btn.textContent = '설치 중...';
      try {
        await apiJson('/api/tools/install-ytdlp', { method: 'POST' });
        toast('yt-dlp 설치 완료! 이제 유튜브 링크/검색을 사용할 수 있습니다.');
        await loadBgm();
        loadStatus();
      } catch (e) {
        toast(`yt-dlp 설치 실패: ${e.message}`, 'err');
      } finally {
        btn.disabled = false;
        btn.textContent = '1초 자동 설치';
      }
    });

    const downloadYtUrl = async (url) => {
      toast('유튜브에서 오디오를 추출하는 중...');
      const res = await apiJson('/api/bgm/youtube-download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      toast(`유튜브 음악 추가됨: ${res.filename}`);
      await Promise.all([loadBgm(), loadAudioMap(), loadTimeline(), loadStatus()]);
    };

    $('btnYtDownloadUrl').addEventListener('click', async () => {
      const url = $('ytUrlInput').value.trim();
      if (!url) {
        toast('유튜브 링크를 붙여넣으세요.', 'err');
        return;
      }
      const btn = $('btnYtDownloadUrl');
      btn.disabled = true;
      btn.textContent = '추출 중...';
      try {
        await downloadYtUrl(url);
        $('ytUrlInput').value = '';
      } catch (e) {
        toast(`유튜브 가져오기 실패: ${e.message}`, 'err');
      } finally {
        btn.disabled = false;
        btn.textContent = '가져오기';
      }
    });

    // YouTube Search & Click Modal
    $('btnOpenYtModal').addEventListener('click', () => {
      $('ytModal').hidden = false;
      $('ytSearchInput').focus();
    });
    $('btnCloseYtModal').addEventListener('click', () => {
      $('ytModal').hidden = true;
    });
    $('ytModal').addEventListener('click', (e) => {
      if (e.target === $('ytModal')) $('ytModal').hidden = true;
    });

    const runYtSearch = async () => {
      const q = $('ytSearchInput').value.trim();
      if (!q) return;
      $('ytResultsStatus').textContent = '유튜브에서 검색 중입니다...';
      $('ytResultsGrid').innerHTML = '';
      try {
        const res = await apiJson('/api/bgm/youtube-search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: q }),
        });
        const items = res.results || [];
        if (!items.length) {
          $('ytResultsStatus').textContent = '검색 결과가 없습니다.';
          return;
        }
        $('ytResultsStatus').textContent = '원하는 영상을 클릭하면 오디오만 자동으로 내려받아 배경음악에 추가합니다.';
        $('ytResultsGrid').innerHTML = items
          .map(
            (v) => `
            <div class="yt-card" data-url="${escapeHtml(v.url)}">
              <div class="yt-thumb-wrap">
                <img src="${escapeHtml(v.thumbnail)}" alt="${escapeHtml(v.title)}" loading="lazy" />
                ${v.durationSec ? `<span class="yt-dur-badge">${formatDuration(v.durationSec)}</span>` : ''}
              </div>
              <div class="yt-card-body">
                <div class="yt-card-title">${escapeHtml(v.title)}</div>
                <div class="yt-card-chan">${escapeHtml(v.channel)}</div>
                <button type="button" class="btn btn-primary btn-xs" style="margin-top:auto;">이 음악 선택</button>
              </div>
            </div>
          `
          )
          .join('');

        $('ytResultsGrid').querySelectorAll('.yt-card').forEach((card) => {
          card.addEventListener('click', async () => {
            const url = card.dataset.url;
            $('ytResultsStatus').textContent = '선택한 영상에서 음악을 추출하는 중입니다... 잠시만 기다려주세요.';
            try {
              await downloadYtUrl(url);
              $('ytModal').hidden = true;
            } catch (e) {
              $('ytResultsStatus').textContent = `추출 실패: ${e.message}`;
              toast(`유튜브 음악 추출 실패: ${e.message}`, 'err');
            }
          });
        });
      } catch (e) {
        $('ytResultsStatus').textContent = `검색 오류: ${e.message}`;
        toast(`유튜브 검색 실패: ${e.message}`, 'err');
      }
    };

    $('btnRunYtSearch').addEventListener('click', runYtSearch);
    $('ytSearchInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runYtSearch();
      }
    });
  }

  async function loadAudioMap() {
    try {
      const res = await apiJson('/api/audio-map');
      const box = $('audioMapBody');
      if (!res.exists || !res.data) {
        box.textContent = "음악을 선택하고 '적용 & 박자 분석'을 눌러주세요.";
        return;
      }
      const d = res.data;
      const sections = Array.isArray(d.sections) ? d.sections : [];
      const tracks = Array.isArray(d.tracks) ? d.tracks : [];
      const total = d.durationSec || 1;
      const colors = ['#35588a', '#4c8bf5', '#d08b36', '#e59a3c', '#3d8f6b', '#52657a'];

      const secHtml = sections.length
        ? `<div class="section-bar">${sections
            .map((sec, idx) => {
              const sStart = sec.startSec ?? 0;
              const sEnd = sec.endSec ?? total;
              const pct = Math.max(6, ((sEnd - sStart) / total) * 100);
              return `<div class="section-seg" style="width:${pct.toFixed(1)}%;background:${colors[idx % colors.length]}" title="${escapeHtml(sec.label || '')}">${escapeHtml(sec.label || '')}</div>`;
            })
            .join('')}</div>`
        : '';

      box.innerHTML = `
        <div class="bpm-stats">
          <div class="bpm-stat">속도 ${Math.round(d.bpm || 0)} BPM</div>
          <div class="bpm-stat">전체 ${formatDuration(total)}</div>
          ${tracks.length > 1 ? `<div class="bpm-stat">${tracks.length}곡 연속</div>` : ''}
        </div>
        ${secHtml}
      `;
    } catch (e) {
      console.error('audioMap err', e);
    }
  }

  // ---------- Preview & Output Storage Picker ----------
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

  function initOutputStorageBar() {
    $('btnPickOutputFolder').addEventListener('click', async () => {
      try {
        const res = await apiJson('/api/pick-folder', { method: 'POST' });
        if (res.ok && res.path) {
          $('outputDirInput').value = res.path;
          await saveOutputSettings();
        } else if (res.unsupported) {
          toast('저장 위치 입력칸에 원하시는 폴더 경로를 직접 적고 "저장"을 눌러주세요.');
          $('outputDirInput').focus();
        }
      } catch (e) {
        toast(`폴더 선택 실패: ${e.message}`, 'err');
      }
    });

    const saveOutputSettings = async () => {
      try {
        const res = await apiJson('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            outputDir: $('outputDirInput').value.trim(),
            outputName: $('outputNameInput').value.trim(),
          }),
        });
        $('outputDirInput').value = res.effectiveOutputDir || $('outputDirInput').value;
        toast('저장 위치와 파일 이름 설정이 저장되었습니다.');
        await loadOutputs();
        loadStatus();
      } catch (e) {
        toast(`설정 저장 실패: ${e.message}`, 'err');
      }
    };

    $('btnSaveOutputSettings').addEventListener('click', saveOutputSettings);
  }

  // ---------- Visual Single-Scene WYSIWYG Storyboard ----------
  function getScenePhotosArray(scene) {
    if (scene.type === 'notebook-outro') {
      if (!Array.isArray(scene.outroPhotos)) scene.outroPhotos = [];
      return scene.outroPhotos;
    }
    if (scene.type === 'postcard' || scene.type === 'polaroid-stack') {
      if (!Array.isArray(scene.photos)) scene.photos = [];
      return scene.photos;
    }
    return null;
  }

  function getActiveMediaItem(scene, idx) {
    if (scene.type === 'single') return scene.media || null;
    if (scene.type === 'split') return idx === 1 ? scene.rightMedia || null : scene.leftMedia || null;
    if (scene.type === 'cutout-hero') return scene.bgMedia || null;
    const arr = getScenePhotosArray(scene);
    return arr && arr[idx] ? arr[idx] : arr && arr[0] ? arr[0] : null;
  }

  function renderMediaImgOrVidHtml(item, extraStyle = '') {
    if (!item || !item.src) {
      return '<div style="width:100%;height:100%;background:#2a2d35;display:flex;align-items:center;justify-content:center;color:#999;font-size:28px;">사진 없음</div>';
    }
    const url = mediaSrcToPreviewUrl(item.src);
    const fx = Math.round((item.focusX ?? 0.5) * 100);
    const fy = Math.round((item.focusY ?? 0.5) * 100);
    const posStyle = `width:100%;height:100%;object-fit:cover;object-position:${fx}% ${fy}%;display:block;${extraStyle}`;
    if (item.kind === 'video') {
      return `<video src="${escapeHtml(url)}#t=0.5" muted playsinline preload="metadata" style="${posStyle}"></video>`;
    }
    return `<img src="${escapeHtml(url)}" alt="" style="${posStyle}" />`;
  }

  function renderSceneCanvas() {
    const stage = $('sceneStage1080');
    const tl = state.timeline;
    if (!tl || !Array.isArray(tl.scenes) || !tl.scenes.length) {
      stage.innerHTML =
        '<div style="width:1920px;height:1080px;display:flex;align-items:center;justify-content:center;color:#9a968e;font-size:38px;">아직 장면 구성이 없습니다.</div>';
      return;
    }

    if (state.selectedSceneIdx >= tl.scenes.length) state.selectedSceneIdx = tl.scenes.length - 1;
    if (state.selectedSceneIdx < 0) state.selectedSceneIdx = 0;

    const scene = tl.scenes[state.selectedSceneIdx];
    const palette = THEME_PALETTES[tl.theme] || THEME_PALETTES['warm-retreat'];
    const isSpread = (scene.photoLayout ?? 'spread') !== 'overlap';
    let bodyHtml = '';

    if (scene.type === 'single') {
      bodyHtml = `
        <div class="canvas-photo-slot ${state.selectedPhotoIdx === 0 ? 'active-photo' : ''}" data-photo-idx="0" style="position:absolute;inset:0;">
          ${renderMediaImgOrVidHtml(scene.media)}
        </div>
      `;
    } else if (scene.type === 'split') {
      const isDiag = (scene.splitDirection ?? 'diagonal') !== 'vertical';
      const paneW = isDiag ? '54.5%' : '50%';
      const lClip = isDiag ? 'clip-path:polygon(0 0,100% 0,83.5% 100%,0 100%);' : '';
      const rClip = isDiag ? 'clip-path:polygon(16.5% 0,100% 0,100% 100%,0 100%);' : '';
      bodyHtml = `
        <div style="position:relative;width:100%;height:100%;background:${palette.cream};overflow:hidden;">
          <div class="canvas-photo-slot ${state.selectedPhotoIdx === 0 ? 'active-photo' : ''}" data-photo-idx="0" style="position:absolute;left:0;top:0;bottom:0;width:${paneW};${lClip}">
            ${renderMediaImgOrVidHtml(scene.leftMedia)}
          </div>
          <div class="canvas-photo-slot ${state.selectedPhotoIdx === 1 ? 'active-photo' : ''}" data-photo-idx="1" style="position:absolute;right:0;top:0;bottom:0;width:${paneW};${rClip}">
            ${renderMediaImgOrVidHtml(scene.rightMedia)}
          </div>
          <svg viewBox="0 0 1920 1080" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:20;">
            <line x1="${isDiag ? 1046 : 960}" y1="0" x2="${isDiag ? 874 : 960}" y2="1080" stroke="#FFFFFF" stroke-width="10"/>
          </svg>
          <div class="canvas-clickable-text" data-edit-field="splitLabels" style="position:absolute;left:21%;bottom:22%;transform:translateX(-50%) rotate(-2deg);background:${palette.cream};color:${palette.textDark};font-size:40px;padding:10px 30px;box-shadow:0 8px 24px rgba(15,24,48,0.22);border-radius:3px;z-index:30;">
            ${escapeHtml(scene.leftLabel || '왼쪽 문구 (클릭 수정)')}
          </div>
          <div class="canvas-clickable-text" data-edit-field="splitLabels" style="position:absolute;left:77%;bottom:22%;transform:translateX(-50%) rotate(1.8deg);background:${palette.cream};color:${palette.textDark};font-size:40px;padding:10px 30px;box-shadow:0 8px 24px rgba(15,24,48,0.22);border-radius:3px;z-index:30;">
            ${escapeHtml(scene.rightLabel || '오른쪽 문구 (클릭 수정)')}
          </div>
        </div>
      `;
    } else if (scene.type === 'postcard') {
      const photos = (scene.photos || []).slice(0, 3);
      const layouts = isSpread
        ? photos.length === 1
          ? [{ top: 140, left: 780, width: 920, height: 660, rot: -1.2 }]
          : photos.length === 2
            ? [
                { top: 48, left: 780, width: 910, height: 450, rot: -1.4 },
                { top: 530, left: 820, width: 910, height: 450, rot: 1.4 },
              ]
            : [
                { top: 48, left: 720, width: 530, height: 445, rot: -1.8 },
                { top: 48, left: 1290, width: 530, height: 445, rot: 1.8 },
                { top: 525, left: 930, width: 650, height: 450, rot: -0.8 },
              ]
        : [
            { top: 105, left: 820, width: 840, height: 500, rot: -2.2 },
            { top: 430, left: 950, width: 790, height: 470, rot: 2.6 },
            { top: 220, left: 720, width: 620, height: 400, rot: -4.5 },
          ];

      const [sa, sb] = palette.airmailColors;
      const cardsHtml = photos
        .map((p, idx) => {
          const l = layouts[idx] || layouts[0];
          const lp = l.left + (p.offsetX ?? 0);
          const tp = l.top + (p.offsetY ?? 0);
          const rot = p.rotationDeg ?? l.rot;
          const sc = p.cardScale ?? 1;
          return `
            <div class="canvas-photo-slot ${state.selectedPhotoIdx === idx ? 'active-photo' : ''}" data-photo-idx="${idx}"
                 style="position:absolute;left:${lp}px;top:${tp}px;width:${l.width}px;height:${l.height}px;background:#fff;padding:16px 16px 52px 16px;border-radius:3px;box-shadow:0 16px 40px rgba(18,28,52,0.24);transform:rotate(${rot}deg) scale(${sc});z-index:${10 + idx};display:flex;flex-direction:column;">
              <div style="width:100%;flex:1;overflow:hidden;background:#eae6dc;">${renderMediaImgOrVidHtml(p)}</div>
              ${p.label ? `<div style="height:36px;display:flex;align-items:center;justify-content:center;font-size:28px;color:${palette.textDark};margin-top:8px;">${escapeHtml(p.label)}</div>` : ''}
            </div>
          `;
        })
        .join('');

      bodyHtml = `
        <div style="position:relative;width:100%;height:100%;padding:28px;background:repeating-linear-gradient(-45deg,${sa} 0 24px,${palette.cream} 24px 44px,${sb} 44px 68px,${palette.cream} 68px 88px);">
          <div style="position:relative;width:100%;height:100%;background:${palette.cream};border-radius:4px;overflow:hidden;">
            <div class="canvas-clickable-text" data-edit-field="location" style="position:absolute;left:110px;top:220px;width:580px;z-index:20;">
              <div style="font-style:italic;font-weight:700;font-size:120px;line-height:1.02;color:${palette.primary};transform:rotate(-6deg);transform-origin:left center;">
                ${escapeHtml(scene.locationTitle || 'Memories')}
              </div>
              <div style="margin-top:42px;margin-left:18px;font-size:28px;font-weight:600;letter-spacing:4px;color:${palette.textDark};opacity:0.78;">
                ${escapeHtml(scene.locationSubtitle || '부제 클릭하여 수정')}
              </div>
            </div>
            ${cardsHtml}
          </div>
        </div>
      `;
    } else if (scene.type === 'polaroid-stack') {
      const photos = (scene.photos || []).slice(0, 3);
      const cards = isSpread
        ? photos.length === 1
          ? [{ left: 510, top: 135, w: 900, h: 740, rot: -0.8, z: 20 }]
          : photos.length === 2
            ? [
                { left: 145, top: 175, w: 740, h: 680, rot: -2.0, z: 14 },
                { left: 1035, top: 175, w: 740, h: 680, rot: 2.0, z: 16 },
              ]
            : [
                { left: 65, top: 210, w: 560, h: 620, rot: -2.2, z: 14 },
                { left: 680, top: 155, w: 560, h: 680, rot: 0.0, z: 20 },
                { left: 1295, top: 210, w: 560, h: 620, rot: 2.2, z: 14 },
              ]
        : [
            { left: 100, top: 230, w: 620, h: 480, rot: -6.5, z: 12 },
            { left: 530, top: 155, w: 860, h: 660, rot: -0.6, z: 20 },
            { left: 1190, top: 235, w: 620, h: 480, rot: 6.0, z: 13 },
          ];
      const heroIdx = photos.length >= 3 ? 1 : 0;

      bodyHtml = `
        <div style="position:relative;width:100%;height:100%;background:${palette.navy};overflow:hidden;">
          ${photos
            .map((p, idx) => {
              const s = cards[idx] || cards[0];
              const isHero = idx === heroIdx;
              const lp = s.left + (p.offsetX ?? 0);
              const tp = s.top + (p.offsetY ?? 0);
              const rot = p.rotationDeg ?? s.rot;
              const sc = p.cardScale ?? 1;
              const lbl = isHero ? scene.stackCaption || p.label : p.label;
              return `
                <div class="canvas-photo-slot ${state.selectedPhotoIdx === idx ? 'active-photo' : ''}" data-photo-idx="${idx}"
                     style="position:absolute;left:${lp}px;top:${tp}px;width:${s.w}px;height:${s.h}px;background:#fff;padding:${isHero ? '22px 22px 76px 22px' : '16px 16px 56px 16px'};border-radius:4px;box-shadow:0 24px 60px rgba(5,10,26,0.5);transform:rotate(${rot}deg) scale(${sc});z-index:${s.z};display:flex;flex-direction:column;">
                  <div style="width:100%;flex:1;overflow:hidden;background:#e5e1d8;">${renderMediaImgOrVidHtml(p)}</div>
                  <div ${isHero ? 'class="canvas-clickable-text" data-edit-field="stackCaption"' : ''} style="position:absolute;left:20px;right:20px;bottom:14px;text-align:center;font-size:${isHero ? 38 : 26}px;color:${palette.textDark};">
                    ${escapeHtml(lbl || (isHero ? '문구 클릭 수정' : ''))}
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    } else if (scene.type === 'cutout-hero') {
      const cutUrl = scene.cutoutSrc ? mediaSrcToPreviewUrl(scene.cutoutSrc) : '';
      bodyHtml = `
        <div style="position:relative;width:100%;height:100%;background:${scene.bgColor || palette.cream};overflow:hidden;">
          ${scene.bgMedia ? `<div style="position:absolute;inset:0;opacity:0.45;filter:blur(8px);">${renderMediaImgOrVidHtml(scene.bgMedia)}</div>` : ''}
          <div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:680px;height:680px;border-radius:50%;background:${palette.secondary};opacity:0.45;"></div>
          ${cutUrl ? `<img src="${escapeHtml(cutUrl)}" style="position:relative;z-index:10;height:86%;margin:7% auto 0;display:block;object-fit:contain;filter:drop-shadow(0 0 14px #fff);" />` : ''}
          <div class="canvas-clickable-text" data-edit-field="heroWord" style="position:absolute;right:130px;top:38%;z-index:20;font-size:100px;font-weight:700;color:${palette.navy};">
            ${escapeHtml(scene.heroWord || 'Moments')}
          </div>
        </div>
      `;
    } else if (scene.type === 'notebook-outro') {
      const photos = (scene.outroPhotos || scene.photos || []).slice(0, 3);
      const slots = isSpread
        ? photos.length === 1
          ? [{ left: 155, top: 220, w: 690, h: 520, rot: -1.5, z: 15 }]
          : photos.length === 2
            ? [
                { left: 140, top: 90, w: 670, h: 420, rot: -1.6, z: 12 },
                { left: 195, top: 545, w: 670, h: 420, rot: 1.5, z: 15 },
              ]
            : [
                { left: 95, top: 85, w: 405, h: 385, rot: -2.0, z: 12 },
                { left: 525, top: 105, w: 405, h: 385, rot: 1.8, z: 13 },
                { left: 265, top: 505, w: 495, h: 435, rot: -0.9, z: 16 },
              ]
        : [
            { left: 120, top: 150, w: 620, h: 420, rot: -4.5, z: 10 },
            { left: 165, top: 260, w: 635, h: 430, rot: 2.8, z: 12 },
            { left: 135, top: 345, w: 650, h: 455, rot: -1.4, z: 15 },
          ];
      const closing = (scene.closingLines || ['내년에도,', '같은 마음으로 함께 걷자.']).map((l) => `<div>${escapeHtml(l)}</div>`).join('');

      bodyHtml = `
        <div style="position:relative;width:100%;height:100%;background-color:${palette.cream};background-image:repeating-linear-gradient(to bottom,transparent 0 47px,rgba(110,134,178,0.22) 47px 49px);overflow:hidden;">
          <div style="position:absolute;left:84px;top:0;bottom:0;width:2px;background:rgba(220,110,110,0.22);"></div>
          ${photos
            .map((p, idx) => {
              const s = slots[idx] || slots[0];
              const lp = s.left + (p.offsetX ?? 0);
              const tp = s.top + (p.offsetY ?? 0);
              const rot = p.rotationDeg ?? s.rot;
              const sc = p.cardScale ?? 1;
              return `
                <div class="canvas-photo-slot ${state.selectedPhotoIdx === idx ? 'active-photo' : ''}" data-photo-idx="${idx}"
                     style="position:absolute;left:${lp}px;top:${tp}px;width:${s.w}px;height:${s.h}px;background:#fff;padding:16px 16px 52px 16px;border-radius:4px;box-shadow:0 18px 42px rgba(20,32,60,0.22);transform:rotate(${rot}deg) scale(${sc});z-index:${s.z};display:flex;flex-direction:column;">
                  <div style="width:100%;flex:1;overflow:hidden;background:#eae6dc;">${renderMediaImgOrVidHtml(p)}</div>
                  ${p.label ? `<div style="position:absolute;left:16px;right:16px;bottom:10px;text-align:center;font-size:28px;color:${palette.textDark};">${escapeHtml(p.label)}</div>` : ''}
                </div>
              `;
            })
            .join('')}
          <div class="canvas-clickable-text" data-edit-field="closing" style="position:absolute;left:980px;top:310px;width:780px;z-index:25;">
            <div style="font-size:56px;line-height:1.45;color:${palette.textDark};">${closing}</div>
            <div style="width:550px;height:3px;background:${palette.primary};margin-top:20px;"></div>
            <div style="margin-top:22px;margin-left:240px;font-size:52px;font-style:italic;color:${palette.primary};">${escapeHtml(scene.signature || '서명 클릭 수정')}</div>
          </div>
        </div>
      `;
    }

    // Outer frame wrapping
    const frameStyle = scene.outerFrame || 'none';
    let outerPad = '';
    if (frameStyle === 'cream') outerPad = `padding:34px;background:${palette.cream};`;
    else if (frameStyle === 'navy') outerPad = `padding:34px;background:${palette.navy};`;
    else if (frameStyle === 'tilted-cream') outerPad = `padding:38px;background:${palette.cream};`;

    // Title Overlay
    const titleHtml = scene.titleOverlay
      ? `
        <div class="canvas-clickable-text" data-edit-field="title" style="position:absolute;left:50%;top:${scene.titleOverlay.position === 'top-right' ? '14%' : '50%'};transform:translate(-50%,-50%);text-align:center;z-index:35;text-shadow:0 6px 26px rgba(10,16,32,0.55);padding:12px 28px;border-radius:12px;background:rgba(16,22,38,0.22);">
          <div style="font-size:112px;font-weight:700;font-style:italic;color:#FFFFFF;line-height:1.05;">${escapeHtml(scene.titleOverlay.title || '')}</div>
          ${scene.titleOverlay.subtitle ? `<div style="font-size:38px;color:#F8F5EF;margin-top:14px;">${escapeHtml(scene.titleOverlay.subtitle)}</div>` : ''}
        </div>
      `
      : '';

    // Caption Overlay
    let capPosStyle = 'left:50%;bottom:70px;transform:translateX(-50%);text-align:center;';
    const pos = scene.caption?.position || 'bottom-center';
    if (pos === 'top-left') capPosStyle = 'left:76px;top:64px;';
    else if (pos === 'center') capPosStyle = 'left:50%;top:50%;transform:translate(-50%,-50%);text-align:center;';
    else if (pos === 'lower-third') capPosStyle = 'left:86px;bottom:92px;';
    else if (pos === 'mid-left') capPosStyle = 'left:86px;top:44%;';

    const capStyle = scene.caption?.style || 'handwritten';
    const capBg =
      capStyle === 'note-tag'
        ? `background:${palette.cream};color:${palette.textDark};padding:14px 32px;border-radius:6px;box-shadow:0 8px 26px rgba(15,24,48,0.3);`
        : 'background:rgba(16,20,30,0.48);color:#FFFFFF;padding:12px 28px;border-radius:10px;text-shadow:0 4px 14px rgba(0,0,0,0.65);';

    const captionHtml = scene.caption?.text
      ? `<div class="canvas-clickable-text" data-edit-field="caption" style="position:absolute;${capPosStyle}font-size:44px;font-weight:600;z-index:38;max-width:1400px;${capBg}">${escapeHtml(scene.caption.text)}</div>`
      : '';

    stage.innerHTML = `
      <div style="position:relative;width:1920px;height:1080px;${outerPad}">
        <div style="position:relative;width:100%;height:100%;overflow:hidden;border-radius:${frameStyle === 'none' ? '0' : '8px'};box-shadow:${frameStyle === 'none' ? 'none' : '0 14px 36px rgba(0,0,0,0.35)'};transform:${frameStyle === 'tilted-cream' ? 'rotate(-1.2deg)' : 'none'};">
          ${bodyHtml}
          ${titleHtml}
          ${captionHtml}
        </div>
      </div>
    `;

    // Wire clickable text and photo slots inside 1920x1080 stage
    stage.querySelectorAll('.canvas-clickable-text').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        openInlineEdit(el.dataset.editField);
      });
    });

    stage.querySelectorAll('.canvas-photo-slot').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        state.selectedPhotoIdx = Number(el.dataset.photoIdx) || 0;
        renderSceneCanvas();
        renderSceneInspector();
      });
    });

    updateCanvasScale();
  }

  function openInlineEdit(field) {
    const tl = state.timeline;
    if (!tl || !tl.scenes?.length) return;
    const scene = tl.scenes[state.selectedSceneIdx];
    state.inlineEditField = field;

    const pop = $('inlineEditPopover');
    const lbl = $('inlineEditLabel');
    const inp = $('inlineEditInput');
    const subWrap = $('inlineEditSubWrap');
    const subInp = $('inlineEditSubInput');

    subWrap.hidden = true;

    if (field === 'caption') {
      lbl.textContent = '화면 자막 바로 수정';
      inp.value = scene.caption?.text || '';
    } else if (field === 'title') {
      lbl.textContent = '메인 제목 & 부제목 수정';
      inp.value = scene.titleOverlay?.title || '';
      subWrap.hidden = false;
      subInp.value = scene.titleOverlay?.subtitle || '';
      subInp.placeholder = '부제목 입력 (없으면 비워두기)';
    } else if (field === 'location') {
      lbl.textContent = '엽서 제목 & 부제 수정';
      inp.value = scene.locationTitle || '';
      subWrap.hidden = false;
      subInp.value = scene.locationSubtitle || '';
      subInp.placeholder = '부제 (예: 2026 SUMMER)';
    } else if (field === 'closing') {
      lbl.textContent = '엔딩 편지 문구 (줄바꿈으로 2줄) & 서명';
      inp.value = (scene.closingLines || []).join('\n');
      subWrap.hidden = false;
      subInp.value = scene.signature || '';
      subInp.placeholder = '서명 (예: Summer 2026)';
    } else if (field === 'stackCaption') {
      lbl.textContent = '폴라로이드 메인 문구';
      inp.value = scene.stackCaption || '';
    } else if (field === 'splitLabels') {
      lbl.textContent = '분할 화면 왼쪽 문구 & 오른쪽 문구';
      inp.value = scene.leftLabel || '';
      subWrap.hidden = false;
      subInp.value = scene.rightLabel || '';
      subInp.placeholder = '오른쪽 사진 라벨';
    } else if (field === 'heroWord') {
      lbl.textContent = '누끼 강조 문구';
      inp.value = scene.heroWord || '';
    }

    pop.hidden = false;
    inp.focus();
  }

  function applyInlineEditValues() {
    const tl = state.timeline;
    const field = state.inlineEditField;
    if (!tl || !field) return;
    const scene = tl.scenes[state.selectedSceneIdx];
    const mainVal = $('inlineEditInput').value;
    const subVal = $('inlineEditSubInput').value;

    if (field === 'caption') {
      if (!mainVal.trim()) {
        delete scene.caption;
      } else {
        scene.caption = scene.caption || { text: '', position: 'bottom-center', style: 'handwritten' };
        scene.caption.text = mainVal.trim();
      }
    } else if (field === 'title') {
      if (!mainVal.trim() && !subVal.trim()) {
        delete scene.titleOverlay;
      } else {
        scene.titleOverlay = scene.titleOverlay || { title: '', style: 'italic-serif', position: 'center' };
        scene.titleOverlay.title = mainVal.trim();
        if (subVal.trim()) scene.titleOverlay.subtitle = subVal.trim();
        else delete scene.titleOverlay.subtitle;
      }
    } else if (field === 'location') {
      scene.locationTitle = mainVal.trim();
      if (subVal.trim()) scene.locationSubtitle = subVal.trim();
      else delete scene.locationSubtitle;
    } else if (field === 'closing') {
      scene.closingLines = mainVal.split('\n').map((l) => l.trim()).filter(Boolean);
      if (subVal.trim()) scene.signature = subVal.trim();
      else delete scene.signature;
    } else if (field === 'stackCaption') {
      scene.stackCaption = mainVal.trim();
    } else if (field === 'splitLabels') {
      if (mainVal.trim()) scene.leftLabel = mainVal.trim();
      else delete scene.leftLabel;
      if (subVal.trim()) scene.rightLabel = subVal.trim();
      else delete scene.rightLabel;
    } else if (field === 'heroWord') {
      scene.heroWord = mainVal.trim();
    }

    renderSceneCanvas();
  }

  function renderSceneNavigator() {
    const tl = state.timeline;
    const strip = $('scenePillsStrip');
    if (!tl || !Array.isArray(tl.scenes) || !tl.scenes.length) {
      $('sceneTotalSpan').textContent = '/ 0';
      $('sceneJumpInput').value = '0';
      $('sbStatsText').textContent = '0.0초';
      strip.innerHTML = '';
      return;
    }
    const total = tl.scenes.length;
    const totalSec = tl.scenes.reduce((a, s) => a + (Number(s.durationSec) || 0), 0);
    $('sceneTotalSpan').textContent = `/ ${total}`;
    $('sceneJumpInput').value = String(state.selectedSceneIdx + 1);
    $('sceneJumpInput').max = String(total);
    $('sbStatsText').textContent = `전체 ${totalSec.toFixed(1)}초`;
    $('btnPrevScene').disabled = state.selectedSceneIdx <= 0;
    $('btnNextScene').disabled = state.selectedSceneIdx >= total - 1;

    strip.innerHTML = tl.scenes
      .map((s, i) => {
        const typeNames = {
          single: '단독',
          split: '분할',
          postcard: '엽서',
          'polaroid-stack': '폴라로이드',
          'cutout-hero': '누끼',
          'notebook-outro': '엔딩편지',
        };
        return `<button type="button" class="scene-num-pill ${i === state.selectedSceneIdx ? 'active' : ''}" data-idx="${i}">${i + 1}. ${typeNames[s.type] || s.type}</button>`;
      })
      .join('');

    strip.querySelectorAll('.scene-num-pill').forEach((b) => {
      b.addEventListener('click', () => {
        goToScene(Number(b.dataset.idx));
      });
    });
  }

  function renderSceneInspector() {
    const insp = $('sceneInspector');
    const tl = state.timeline;
    if (!tl || !tl.scenes?.length) {
      insp.innerHTML = '<div class="muted-note">편집할 장면이 없습니다.</div>';
      return;
    }

    const scene = tl.scenes[state.selectedSceneIdx];
    const multiPhotos = getScenePhotosArray(scene);
    const activeItem = getActiveMediaItem(scene, state.selectedPhotoIdx);
    const slotLabels =
      scene.type === 'split'
        ? ['왼쪽 사진', '오른쪽 사진']
        : multiPhotos
          ? multiPhotos.map((_, i) => `사진 ${i + 1}`)
          : scene.type === 'cutout-hero'
            ? ['배경 사진']
            : ['메인 사진'];

    const maxSlots = slotLabels.length;
    if (state.selectedPhotoIdx >= maxSlots) state.selectedPhotoIdx = 0;

    const overlays = Array.isArray(scene.overlays) ? scene.overlays : [];
    const hasOverlay = (t) => overlays.some((o) => o && o.type === t);

    const mediaOptions = state.publicMedia
      .map((m) => `<option value="${escapeHtml(m.src)}" data-kind="${m.kind}" ${activeItem?.src === m.src ? 'selected' : ''}>${escapeHtml(m.name)} (${m.kind === 'video' ? '영상' : '사진'})</option>`)
      .join('');

    insp.innerHTML = `
      <div class="insp-section">
        <div class="insp-title">
          <span>장면 #${state.selectedSceneIdx + 1} 구성</span>
          <span style="font-size:10px;color:var(--text-muted);">${Number(scene.durationSec || 3).toFixed(1)}초</span>
        </div>
        <div class="form-group">
          <label for="inspType">화면 레이아웃</label>
          <select id="inspType">
            <option value="single" ${scene.type === 'single' ? 'selected' : ''}>단독 풀화면 (사진·영상 1장)</option>
            <option value="split" ${scene.type === 'split' ? 'selected' : ''}>좌우 2분할 비교 화면</option>
            <option value="postcard" ${scene.type === 'postcard' ? 'selected' : ''}>감성 항공 엽서 (1~3장)</option>
            <option value="polaroid-stack" ${scene.type === 'polaroid-stack' ? 'selected' : ''}>폴라로이드 앨범 (1~3장)</option>
            <option value="cutout-hero" ${scene.type === 'cutout-hero' ? 'selected' : ''}>인물 누끼 주인공 강조</option>
            <option value="notebook-outro" ${scene.type === 'notebook-outro' ? 'selected' : ''}>엔딩 노트북 편지</option>
          </select>
        </div>

        <div class="insp-slider-row">
          <div class="insp-slider-head"><span>장면 길이</span><span class="insp-slider-val" id="inspDurVal">${Number(scene.durationSec || 3).toFixed(1)}초</span></div>
          <input type="range" id="inspDurRange" min="0.8" max="12" step="0.1" value="${Number(scene.durationSec || 3)}" />
        </div>

        <div class="form-row-2">
          <div class="form-group">
            <label for="inspTrans">전환 효과</label>
            <select id="inspTrans">
              <option value="none" ${(scene.transitionIn || 'fade') === 'none' ? 'selected' : ''}>없음</option>
              <option value="fade" ${(scene.transitionIn || 'fade') === 'fade' ? 'selected' : ''}>부드럽게 페이드</option>
              <option value="wave" ${scene.transitionIn === 'wave' ? 'selected' : ''}>물결 넘김</option>
              <option value="diagonal" ${scene.transitionIn === 'diagonal' ? 'selected' : ''}>대각선 넘김</option>
              <option value="color-bars" ${scene.transitionIn === 'color-bars' ? 'selected' : ''}>컬러 바</option>
              <option value="light-leak" ${scene.transitionIn === 'light-leak' ? 'selected' : ''}>빛 번짐</option>
            </select>
          </div>
          <div class="form-group">
            <label for="inspFrame">테두리 액자</label>
            <select id="inspFrame">
              <option value="none" ${(scene.outerFrame || 'none') === 'none' ? 'selected' : ''}>꽉 찬 화면</option>
              <option value="cream" ${scene.outerFrame === 'cream' ? 'selected' : ''}>크림 액자</option>
              <option value="navy" ${scene.outerFrame === 'navy' ? 'selected' : ''}>네이비 액자</option>
              <option value="tilted-cream" ${scene.outerFrame === 'tilted-cream' ? 'selected' : ''}>기울어진 크림</option>
            </select>
          </div>
        </div>
      </div>

      <div class="insp-section">
        <div class="insp-title">
          <span>사진 배치 · 겹침 조절</span>
          ${multiPhotos ? `<button type="button" class="btn btn-ghost btn-xs" id="btnResetPhotoOffsets">초기화</button>` : ''}
        </div>

        ${
          multiPhotos
            ? `
          <div class="form-group">
            <label for="inspPhotoLayout">여러 장 배치 방식</label>
            <select id="inspPhotoLayout">
              <option value="spread" ${(scene.photoLayout ?? 'spread') === 'spread' ? 'selected' : ''}>겹치지 않게 펼치기 (추천)</option>
              <option value="overlap" ${scene.photoLayout === 'overlap' ? 'selected' : ''}>감성적으로 겹쳐놓기</option>
            </select>
          </div>
        `
            : ''
        }

        <div class="photo-slot-tabs">
          ${slotLabels.map((lbl, idx) => `<button type="button" class="photo-slot-btn ${idx === state.selectedPhotoIdx ? 'active' : ''}" data-slot="${idx}">${lbl}</button>`).join('')}
        </div>

        <div class="form-group">
          <label for="inspMediaSelect">사진/영상 바꾸기</label>
          <select id="inspMediaSelect">
            ${mediaOptions || '<option value="">(먼저 사진·영상 정리를 실행하세요)</option>'}
          </select>
        </div>

        ${
          multiPhotos
            ? `
          <div class="toolbar-row">
            <button type="button" class="btn btn-ghost btn-xs flex-1" id="btnAddSlotPhoto" ${multiPhotos.length >= 3 ? 'disabled' : ''}>+ 사진 추가</button>
            <button type="button" class="btn btn-ghost btn-xs flex-1" id="btnRemSlotPhoto" ${multiPhotos.length <= 1 ? 'disabled' : ''}>- 현재 사진 빼기</button>
          </div>
        `
            : ''
        }

        ${
          activeItem
            ? `
          <div class="insp-slider-row">
            <div class="insp-slider-head"><span>안쪽 초점 (좌우)</span><span class="insp-slider-val">${Math.round((activeItem.focusX ?? 0.5) * 100)}%</span></div>
            <input type="range" id="inspFocusX" min="0" max="1" step="0.02" value="${activeItem.focusX ?? 0.5}" />
          </div>
          <div class="insp-slider-row">
            <div class="insp-slider-head"><span>안쪽 초점 (상하)</span><span class="insp-slider-val">${Math.round((activeItem.focusY ?? 0.5) * 100)}%</span></div>
            <input type="range" id="inspFocusY" min="0" max="1" step="0.02" value="${activeItem.focusY ?? 0.5}" />
          </div>
          ${
            multiPhotos
              ? `
            <div class="insp-slider-row">
              <div class="insp-slider-head"><span>카드 가로 위치</span><span class="insp-slider-val">${Math.round(activeItem.offsetX ?? 0)}px</span></div>
              <input type="range" id="inspOffsetX" min="-450" max="450" step="10" value="${activeItem.offsetX ?? 0}" />
            </div>
            <div class="insp-slider-row">
              <div class="insp-slider-head"><span>카드 세로 위치</span><span class="insp-slider-val">${Math.round(activeItem.offsetY ?? 0)}px</span></div>
              <input type="range" id="inspOffsetY" min="-320" max="320" step="10" value="${activeItem.offsetY ?? 0}" />
            </div>
            <div class="insp-slider-row">
              <div class="insp-slider-head"><span>카드 크기</span><span class="insp-slider-val">${Math.round((activeItem.cardScale ?? 1) * 100)}%</span></div>
              <input type="range" id="inspCardScale" min="0.5" max="1.4" step="0.05" value="${activeItem.cardScale ?? 1}" />
            </div>
            <div class="insp-slider-row">
              <div class="insp-slider-head"><span>기울기</span><span class="insp-slider-val">${Math.round(activeItem.rotationDeg ?? 0)}°</span></div>
              <input type="range" id="inspRotDeg" min="-20" max="20" step="0.5" value="${activeItem.rotationDeg ?? 0}" />
            </div>
          `
              : ''
          }
          ${
            activeItem.kind === 'video'
              ? `
            <label class="toggle-inline">
              <input type="checkbox" id="inspDuckBgm" ${activeItem.duckBgm ? 'checked' : ''} />
              <span>이 클립 현장음 살리고 배경음악 줄이기</span>
            </label>
          `
              : ''
          }
        `
            : ''
        }
      </div>

      <div class="insp-section">
        <div class="insp-title">
          <span>자막 스타일 & 위치</span>
          ${scene.caption?.text ? '<button type="button" class="btn btn-ghost btn-xs" id="btnRemoveCap">자막 제거</button>' : ''}
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label for="inspCapPos">위치</label>
            <select id="inspCapPos">
              <option value="bottom-center" ${(scene.caption?.position || 'bottom-center') === 'bottom-center' ? 'selected' : ''}>하단 가운데</option>
              <option value="top-left" ${scene.caption?.position === 'top-left' ? 'selected' : ''}>왼쪽 위</option>
              <option value="center" ${scene.caption?.position === 'center' ? 'selected' : ''}>정중앙</option>
              <option value="lower-third" ${scene.caption?.position === 'lower-third' ? 'selected' : ''}>왼쪽 아래</option>
              <option value="mid-left" ${scene.caption?.position === 'mid-left' ? 'selected' : ''}>왼쪽 중간</option>
            </select>
          </div>
          <div class="form-group">
            <label for="inspCapStyle">글씨 분위기</label>
            <select id="inspCapStyle">
              <option value="handwritten" ${(scene.caption?.style || 'handwritten') === 'handwritten' ? 'selected' : ''}>손글씨</option>
              <option value="note-tag" ${scene.caption?.style === 'note-tag' ? 'selected' : ''}>메모지 라벨</option>
              <option value="clean" ${scene.caption?.style === 'clean' ? 'selected' : ''}>깔끔한 고딕</option>
            </select>
          </div>
        </div>
      </div>

      <div class="insp-section">
        <div class="insp-title"><span>꾸미기 효과</span></div>
        <div class="insp-check-grid">
          <label class="toggle-inline"><input type="checkbox" class="insp-ov" data-ov="paper-airplane" ${hasOverlay('paper-airplane') ? 'checked' : ''} /><span>종이비행기</span></label>
          <label class="toggle-inline"><input type="checkbox" class="insp-ov" data-ov="sparkles" ${hasOverlay('sparkles') ? 'checked' : ''} /><span>반짝이 별빛</span></label>
          <label class="toggle-inline"><input type="checkbox" class="insp-ov" data-ov="burst-lines" ${hasOverlay('burst-lines') ? 'checked' : ''} /><span>박자 집중선</span></label>
          <label class="toggle-inline"><input type="checkbox" class="insp-ov" data-ov="floating-particles" ${hasOverlay('floating-particles') ? 'checked' : ''} /><span>빛망울·꽃잎</span></label>
          <label class="toggle-inline"><input type="checkbox" class="insp-ov" data-ov="constellation" ${hasOverlay('constellation') ? 'checked' : ''} /><span>별자리 선</span></label>
          <label class="toggle-inline"><input type="checkbox" class="insp-ov" data-ov="melody-waves" ${hasOverlay('melody-waves') ? 'checked' : ''} /><span>음표 물결</span></label>
        </div>
      </div>

      <div class="insp-section">
        <div class="insp-scene-actions">
          <button type="button" class="btn btn-ghost btn-xs" id="btnSceneMoveLeft" ${state.selectedSceneIdx === 0 ? 'disabled' : ''}>◀ 앞으로</button>
          <button type="button" class="btn btn-ghost btn-xs" id="btnSceneMoveRight" ${state.selectedSceneIdx >= tl.scenes.length - 1 ? 'disabled' : ''}>뒤로 ▶</button>
          <button type="button" class="btn btn-ghost btn-xs" id="btnSceneDup">+ 복제</button>
          <button type="button" class="btn btn-ghost btn-xs btn-danger-subtle" id="btnSceneDel" ${tl.scenes.length <= 1 ? 'disabled' : ''}>삭제</button>
        </div>
      </div>
    `;

    // Wire Inspector Events
    $('inspType').addEventListener('change', (e) => {
      const nextType = e.target.value;
      const fallbackMedia = activeItem || (state.publicMedia[0] ? { src: state.publicMedia[0].src, kind: state.publicMedia[0].kind, focusX: 0.5, focusY: 0.5, kenBurns: 'zoom-in' } : { src: 'media/P01.jpg', kind: 'image' });
      scene.type = nextType;
      if (nextType === 'single' && !scene.media) scene.media = { ...fallbackMedia };
      if (nextType === 'split') {
        if (!scene.leftMedia) scene.leftMedia = { ...fallbackMedia };
        if (!scene.rightMedia) scene.rightMedia = state.publicMedia[1] ? { src: state.publicMedia[1].src, kind: state.publicMedia[1].kind } : { ...fallbackMedia };
      }
      if ((nextType === 'postcard' || nextType === 'polaroid-stack') && (!scene.photos || !scene.photos.length)) {
        scene.photos = [{ ...fallbackMedia }];
      }
      if (nextType === 'notebook-outro' && (!scene.outroPhotos || !scene.outroPhotos.length)) {
        scene.outroPhotos = [{ ...fallbackMedia }];
      }
      state.selectedPhotoIdx = 0;
      renderSceneNavigator();
      renderSceneCanvas();
      renderSceneInspector();
    });

    $('inspDurRange').addEventListener('input', (e) => {
      scene.durationSec = Number(e.target.value);
      $('inspDurVal').textContent = `${scene.durationSec.toFixed(1)}초`;
      renderSceneNavigator();
    });
    $('inspTrans').addEventListener('change', (e) => {
      scene.transitionIn = e.target.value;
    });
    $('inspFrame').addEventListener('change', (e) => {
      scene.outerFrame = e.target.value;
      renderSceneCanvas();
    });

    if ($('inspPhotoLayout')) {
      $('inspPhotoLayout').addEventListener('change', (e) => {
        scene.photoLayout = e.target.value;
        renderSceneCanvas();
      });
    }

    if ($('btnResetPhotoOffsets')) {
      $('btnResetPhotoOffsets').addEventListener('click', () => {
        scene.photoLayout = 'spread';
        if (multiPhotos) {
          multiPhotos.forEach((p) => {
            delete p.offsetX;
            delete p.offsetY;
            delete p.cardScale;
            delete p.rotationDeg;
          });
        }
        renderSceneCanvas();
        renderSceneInspector();
      });
    }

    insp.querySelectorAll('.photo-slot-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.selectedPhotoIdx = Number(b.dataset.slot) || 0;
        renderSceneCanvas();
        renderSceneInspector();
      });
    });

    if ($('inspMediaSelect')) {
      $('inspMediaSelect').addEventListener('change', (e) => {
        const opt = e.target.selectedOptions[0];
        const newSrc = e.target.value;
        const newKind = opt?.dataset.kind || 'image';
        if (!newSrc) return;
        const item = getActiveMediaItem(scene, state.selectedPhotoIdx);
        if (item) {
          item.src = newSrc;
          item.kind = newKind;
        }
        renderSceneCanvas();
      });
    }

    if ($('btnAddSlotPhoto')) {
      $('btnAddSlotPhoto').addEventListener('click', () => {
        if (!multiPhotos || multiPhotos.length >= 3) return;
        const cand = state.publicMedia[multiPhotos.length] || state.publicMedia[0];
        if (!cand) {
          toast('먼저 좌측에서 사진·영상 정리를 실행하세요.', 'err');
          return;
        }
        multiPhotos.push({ src: cand.src, kind: cand.kind, focusX: 0.5, focusY: 0.5, kenBurns: 'none' });
        scene.photoLayout = 'spread';
        state.selectedPhotoIdx = multiPhotos.length - 1;
        renderSceneCanvas();
        renderSceneInspector();
      });
    }

    if ($('btnRemSlotPhoto')) {
      $('btnRemSlotPhoto').addEventListener('click', () => {
        if (!multiPhotos || multiPhotos.length <= 1) return;
        multiPhotos.splice(state.selectedPhotoIdx, 1);
        state.selectedPhotoIdx = Math.max(0, state.selectedPhotoIdx - 1);
        renderSceneCanvas();
        renderSceneInspector();
      });
    }

    const bindSlider = (id, cb) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => {
        const item = getActiveMediaItem(scene, state.selectedPhotoIdx);
        if (!item) return;
        cb(item, Number(el.value));
        const valSpan = el.parentElement?.querySelector('.insp-slider-val');
        if (valSpan) {
          if (id === 'inspFocusX' || id === 'inspFocusY' || id === 'inspCardScale') {
            valSpan.textContent = `${Math.round(Number(el.value) * 100)}%`;
          } else if (id === 'inspRotDeg') {
            valSpan.textContent = `${el.value}°`;
          } else {
            valSpan.textContent = `${el.value}px`;
          }
        }
        renderSceneCanvas();
      });
    };

    bindSlider('inspFocusX', (item, v) => { item.focusX = v; });
    bindSlider('inspFocusY', (item, v) => { item.focusY = v; });
    bindSlider('inspOffsetX', (item, v) => { item.offsetX = v; });
    bindSlider('inspOffsetY', (item, v) => { item.offsetY = v; });
    bindSlider('inspCardScale', (item, v) => { item.cardScale = v; });
    bindSlider('inspRotDeg', (item, v) => { item.rotationDeg = v; });

    if ($('inspDuckBgm')) {
      $('inspDuckBgm').addEventListener('change', (e) => {
        const item = getActiveMediaItem(scene, state.selectedPhotoIdx);
        if (item) {
          item.duckBgm = e.target.checked;
          if (e.target.checked && item.volume == null) item.volume = 0.75;
        }
      });
    }

    $('inspCapPos').addEventListener('change', (e) => {
      scene.caption = scene.caption || { text: '자막을 입력하세요', position: e.target.value, style: 'handwritten' };
      scene.caption.position = e.target.value;
      renderSceneCanvas();
    });
    $('inspCapStyle').addEventListener('change', (e) => {
      scene.caption = scene.caption || { text: '자막을 입력하세요', position: 'bottom-center', style: e.target.value };
      scene.caption.style = e.target.value;
      renderSceneCanvas();
    });
    if ($('btnRemoveCap')) {
      $('btnRemoveCap').addEventListener('click', () => {
        delete scene.caption;
        renderSceneCanvas();
        renderSceneInspector();
      });
    }

    insp.querySelectorAll('.insp-ov').forEach((chk) => {
      chk.addEventListener('change', () => {
        const ovType = chk.dataset.ov;
        scene.overlays = (scene.overlays || []).filter((o) => o && o.type !== ovType);
        if (chk.checked) {
          if (ovType === 'paper-airplane') scene.overlays.push({ type: 'paper-airplane', preset: 'arc-up' });
          else if (ovType === 'sparkles') scene.overlays.push({ type: 'sparkles', count: 8 });
          else if (ovType === 'burst-lines') scene.overlays.push({ type: 'burst-lines', mode: 'perimeter', triggerOnBeats: true });
          else if (ovType === 'floating-particles') scene.overlays.push({ type: 'floating-particles', variant: 'bokeh', count: 14 });
          else scene.overlays.push({ type: ovType });
        }
      });
    });

    $('btnSceneMoveLeft').addEventListener('click', () => {
      if (state.selectedSceneIdx > 0) {
        [tl.scenes[state.selectedSceneIdx - 1], tl.scenes[state.selectedSceneIdx]] = [tl.scenes[state.selectedSceneIdx], tl.scenes[state.selectedSceneIdx - 1]];
        goToScene(state.selectedSceneIdx - 1);
      }
    });
    $('btnSceneMoveRight').addEventListener('click', () => {
      if (state.selectedSceneIdx < tl.scenes.length - 1) {
        [tl.scenes[state.selectedSceneIdx], tl.scenes[state.selectedSceneIdx + 1]] = [tl.scenes[state.selectedSceneIdx + 1], tl.scenes[state.selectedSceneIdx]];
        goToScene(state.selectedSceneIdx + 1);
      }
    });
    $('btnSceneDup').addEventListener('click', () => {
      const clone = JSON.parse(JSON.stringify(scene));
      clone.id = `${scene.id}_copy_${Date.now() % 10000}`;
      tl.scenes.splice(state.selectedSceneIdx + 1, 0, clone);
      goToScene(state.selectedSceneIdx + 1);
    });
    $('btnSceneDel').addEventListener('click', () => {
      if (tl.scenes.length <= 1) return;
      tl.scenes.splice(state.selectedSceneIdx, 1);
      goToScene(Math.min(state.selectedSceneIdx, tl.scenes.length - 1));
    });
  }

  function goToScene(idx) {
    if (!state.timeline?.scenes?.length) return;
    state.selectedSceneIdx = Math.max(0, Math.min(idx, state.timeline.scenes.length - 1));
    state.selectedPhotoIdx = 0;
    $('inlineEditPopover').hidden = true;
    renderSceneNavigator();
    renderSceneCanvas();
    renderSceneInspector();
  }

  async function loadTimeline() {
    try {
      const res = await apiJson('/api/timeline');
      const banner = $('validationBanner');
      if (!res.exists || !res.timeline) {
        state.timeline = null;
        renderSceneNavigator();
        renderSceneCanvas();
        renderSceneInspector();
        banner.hidden = true;
        return;
      }
      state.timeline = res.timeline;
      renderSceneNavigator();
      renderSceneCanvas();
      renderSceneInspector();
      if (res.validationOutput) {
        banner.hidden = false;
        banner.className = `validation-banner ${res.valid ? 'ok' : 'err'}`;
        banner.textContent = res.validationOutput.trim();
      }
    } catch (e) {
      console.error('loadTimeline err', e);
    }
  }

  async function saveAndValidateTimeline() {
    if (!state.timeline) {
      toast('저장할 장면 구성이 없습니다.', 'err');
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
      banner.textContent = res.validationOutput || (res.valid ? '검증 완료' : '오류 확인');
      toast(res.valid ? '장면 구성 저장 & 검증 완료!' : '검증 오류가 있습니다.', res.valid ? 'ok' : 'err');
      loadStatus();
    } catch (e) {
      toast(`저장 실패: ${e.message}`, 'err');
    }
  }

  function initStoryboardControls() {
    $('btnPrevScene').addEventListener('click', () => goToScene(state.selectedSceneIdx - 1));
    $('btnNextScene').addEventListener('click', () => goToScene(state.selectedSceneIdx + 1));
    $('sceneJumpInput').addEventListener('change', () => {
      const num = parseInt($('sceneJumpInput').value, 10);
      if (Number.isFinite(num) && num >= 1) {
        goToScene(num - 1);
      }
    });
    $('sceneJumpInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const num = parseInt($('sceneJumpInput').value, 10);
        if (Number.isFinite(num) && num >= 1) goToScene(num - 1);
      }
    });

    $('btnFitDuration').addEventListener('click', () => {
      const tl = state.timeline;
      if (!tl?.scenes?.length) return;
      const target = getConfiguredDurationSec() || state.targetDurationSec;
      if (!target) {
        toast('먼저 좌측 "기본 정보 -> 목표 영상 길이"에서 원하는 길이를 설정하세요.', 'err');
        return;
      }
      const curTotal = tl.scenes.reduce((a, s) => a + (Number(s.durationSec) || 1), 0);
      const ratio = target / Math.max(1, curTotal);
      tl.scenes.forEach((s) => {
        s.durationSec = Math.max(0.8, Math.round((Number(s.durationSec) || 2) * ratio * 10) / 10);
      });
      renderSceneNavigator();
      renderSceneInspector();
      toast(`전체 장면 길이를 약 ${target}초에 맞춰 자동 비율 조정했습니다. '저장 & 검증'을 눌러주세요.`);
    });

    $('btnSaveTimeline').addEventListener('click', saveAndValidateTimeline);
    $('btnQuickEditTitle').addEventListener('click', () => openInlineEdit('title'));
    $('btnQuickEditCaption').addEventListener('click', () => openInlineEdit('caption'));
    $('btnQuickRenderSceneStill').addEventListener('click', () => {
      if (!state.timeline?.scenes?.length) return;
      let sec = 0;
      for (let i = 0; i < state.selectedSceneIdx; i++) {
        sec += Number(state.timeline.scenes[i].durationSec) || 0;
      }
      sec += (Number(state.timeline.scenes[state.selectedSceneIdx].durationSec) || 2) * 0.5;
      startJob({ action: 'render-still', sec: Number(sec.toFixed(2)) });
    });

    $('btnCloseInlineEdit').addEventListener('click', () => {
      $('inlineEditPopover').hidden = true;
    });
    $('inlineEditInput').addEventListener('input', applyInlineEditValues);
    $('inlineEditSubInput').addEventListener('input', applyInlineEditValues);
  }

  async function loadSheets() {
    try {
      const res = await apiJson('/api/sheets');
      const grid = $('sheetsGrid');
      const sheets = res.sheets || [];
      if (!sheets.length) {
        grid.innerHTML =
          '<div class="muted-note">생성된 전체 사진표가 없습니다. 좌측 사진·영상 탭에서 "사진·영상 정리"를 실행하세요.</div>';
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

  // ---------- Nano Banana 3 Studio (Antigravity Pro Google Login OR API Key) ----------
  function syncNbAuthModeUI() {
    const isAgy = state.nbAuthMode === 'antigravity';
    document.querySelectorAll('[data-nb-auth]').forEach((b) => {
      b.classList.toggle('active', b.dataset.nbAuth === state.nbAuthMode);
    });
    $('nbAgyAuthCard').hidden = !isAgy;
    $('nbApiKeyDrawer').hidden = isAgy;
    $('nbModel').disabled = isAgy;
  }

  async function refreshAntigravityAuth() {
    try {
      const s = await apiJson('/api/auth/antigravity-status');
      state.agyInstalled = Boolean(s.installed);
      state.agyLoggedIn = Boolean(s.loggedIn);
      const dot = $('agyAuthDot');
      dot.className = `agent-dot ${s.loggedIn ? 'installed' : s.installed ? 'custom' : ''}`;
      $('agyAuthTitle').textContent = s.loggedIn
        ? 'Antigravity Google 계정 연결됨 (나노 바나나 3 준비)'
        : s.installed
          ? 'Antigravity Google 계정 로그인 필요'
          : 'Antigravity CLI (agy) 미설치';
      $('agyAuthSub').textContent = s.statusText || '';
    } catch {
      $('agyAuthTitle').textContent = 'Antigravity 상태 확인 실패';
    }
  }

  async function loadSettings() {
    try {
      const s = await apiJson('/api/settings');
      if (s.defaultModel && $('nbModel').querySelector(`option[value="${s.defaultModel}"]`)) {
        $('nbModel').value = s.defaultModel;
      }
      if (s.nbAuthMode) {
        state.nbAuthMode = s.nbAuthMode;
        syncNbAuthModeUI();
      }
      $('apiKeyStatusText').textContent = s.hasApiKey
        ? `저장된 API 키: ${s.apiKeyMasked}`
        : '저장된 키 없음 (환경변수 GEMINI_API_KEY 또는 아래 입력)';
    } catch (e) {
      console.error('settings err', e);
    }
  }

  async function loadNbGallery() {
    try {
      const [mediaRes, cutoutRes] = await Promise.all([apiJson('/api/media'), apiJson('/api/cutouts')]);
      const items = [
        ...(cutoutRes.files || []).map((f) => ({ ...f, badge: '스티커/누끼', isCutout: true })),
        ...(mediaRes.files || [])
          .filter((f) => f.name.startsWith('nb_') && f.kind === 'image')
          .map((f) => ({ ...f, badge: '나노바나나3', isCutout: false })),
      ];
      const host = $('nbGallery');
      if (!items.length) {
        host.innerHTML = '<div class="muted-note">아직 생성된 나노 바나나 3 이미지가 없습니다.</div>';
        return;
      }
      host.innerHTML = items
        .map(
          (item) => `
          <div class="media-item">
            <div class="media-thumb-box">
              <img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.name)}" loading="lazy" />
              <span class="media-kind-badge">${item.badge}</span>
            </div>
            <div class="media-meta">
              <div class="media-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</div>
              <div class="media-actions">
                <button type="button" class="nb-view-btn" data-name="${escapeHtml(item.name)}" data-url="${escapeHtml(item.url)}">확대</button>
                ${!item.isCutout ? `<button type="button" class="nb-cutout-btn" data-name="${escapeHtml(item.name)}">배경 제거</button>` : ''}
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
    document.querySelectorAll('[data-nb-auth]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.nbAuthMode = btn.dataset.nbAuth;
        syncNbAuthModeUI();
        apiJson('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nbAuthMode: state.nbAuthMode }),
        }).catch(() => {});
      });
    });

    $('btnAgyLogin').addEventListener('click', async () => {
      try {
        const res = await apiJson('/api/auth/antigravity-login', { method: 'POST' });
        toast(res.message || '브라우저에서 Google 로그인을 완료한 뒤 새로고침을 누르세요.');
      } catch (e) {
        toast(`로그인 실행 실패: ${e.message}`, 'err');
      }
    });
    $('btnAgyRefresh').addEventListener('click', refreshAntigravityAuth);
    $('btnAgyLogout').addEventListener('click', async () => {
      await apiJson('/api/auth/antigravity-logout', { method: 'POST' });
      toast('Antigravity 로그아웃 완료');
      refreshAntigravityAuth();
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
      await apiJson('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geminiApiKey: key, defaultModel: $('nbModel').value }),
      });
      $('geminiApiKeyInput').value = '';
      toast('Gemini API 키가 안전하게 저장되었습니다.');
      loadSettings();
    });

    $('btnClearApiKey').addEventListener('click', async () => {
      await apiJson('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearApiKey: true }),
      });
      toast('API 키가 삭제되었습니다.');
      loadSettings();
    });

    $('btnNbGenerate').addEventListener('click', async () => {
      const prompt = $('nbPrompt').value.trim();
      if (!prompt) {
        toast('만들고 싶은 이미지 설명을 입력하세요.', 'err');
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
            authMode: state.nbAuthMode,
            model: $('nbModel').value,
            aspectRatio: $('nbAspect').value,
            imageSize: $('nbSize').value,
            transparent: $('chkNbTransparent').checked,
            target: $('nbTarget').value,
          }),
        });
        toast(`나노 바나나 3 이미지 저장 완료: ${res.filename}`);
        await Promise.all([loadNbGallery(), loadMedia(), loadStatus()]);
      } catch (e) {
        toast(`이미지 생성 실패: ${e.message}`, 'err');
      } finally {
        btn.disabled = false;
        btn.textContent = '이미지 생성';
      }
    });
  }

  // ---------- Jobs, Plain-Korean AI Options & Live Logs ----------
  function collectAiOptions() {
    return {
      beatSync: $('optBeatSync').checked,
      autoCaptions: $('optAutoCaptions').checked,
      decorations: $('optDecorations').checked,
      cutoutHighlight: $('optCutoutHighlight').checked,
      pace: $('optPaceSelect').value,
      targetDurationSec: getConfiguredDurationSec(),
    };
  }

  function appendLogLine(lineObj) {
    const logEl = $('consoleLog');
    const nearBottom = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 60;
    const div = document.createElement('div');
    div.className = `log-line ${lineObj.level || ''}`;
    div.textContent = lineObj.text;
    logEl.appendChild(div);
    while (logEl.children.length > 600) logEl.removeChild(logEl.firstChild);
    if (nearBottom) logEl.scrollTop = logEl.scrollHeight;
  }

  async function pollLogs() {
    try {
      const res = await apiJson(`/api/logs?since=${state.logSeq}`);
      if (Array.isArray(res.lines) && res.lines.length) res.lines.forEach(appendLogLine);
      if (typeof res.nextSeq === 'number') state.logSeq = res.nextSeq;

      const wasRunning = state.isJobRunning;
      const job = res.job;
      if (job) {
        state.isJobRunning = job.status === 'running';
        $('jobLabel').textContent = job.label || job.status;
        $('jobDot').className = `job-dot ${job.status || 'idle'}`;
        $('btnStopJob').disabled = !state.isJobRunning;
        $('btnRunAgent').disabled = state.isJobRunning;
        $('jobElapsed').textContent = job.elapsedMs != null ? `${(job.elapsedMs / 1000).toFixed(1)}초` : '';
      } else {
        state.isJobRunning = false;
        $('jobDot').className = 'job-dot idle';
        $('jobLabel').textContent = '준비 완료';
        $('jobElapsed').textContent = '';
        $('btnStopJob').disabled = true;
        $('btnRunAgent').disabled = false;
      }

      if (wasRunning && !state.isJobRunning) {
        await refreshWorkspace();
        if (job?.status === 'succeeded') toast(`완료: ${job.label}`);
        else if (job?.status === 'failed') toast(`작업 중단됨 (상세 로그 확인)`, 'err');
      }
    } catch {
      // ignore transient shutdown polling errors
    } finally {
      clearTimeout(state.pollTimer);
      state.pollTimer = setTimeout(pollLogs, state.isJobRunning ? 400 : 1800);
    }
  }

  async function startJob(payload) {
    try {
      const fullPayload = {
        agentId: state.selectedAgentId,
        customTemplate: $('customAgentInput').value.trim(),
        autoApprove: $('chkAutoApprove').checked,
        options: collectAiOptions(),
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
      $('jobLabel').textContent = res.label || '진행 중';
      toast(`시작: ${res.label}`);
      clearTimeout(state.pollTimer);
      pollLogs();
    } catch (e) {
      toast(`실행 불가: ${e.message}`, 'err');
    }
  }

  function initControls() {
    $('btnLoadDemo').addEventListener('click', () => startJob({ action: 'demo' }));
    $('btnHeroDemo').addEventListener('click', () => startJob({ action: 'demo' }));
    $('btnHeroFullAuto').addEventListener('click', () =>
      startJob({
        action: 'full-pipeline',
        prompt: '올린 사진·영상과 배경음악을 바탕으로 기본 정보에 맞춰 자연스럽고 감성적인 회고 영상을 만들어줘.',
      })
    );

    $('btnAnalyzeAll').addEventListener('click', () => startJob({ action: 'analyze' }));
    $('btnIndexMedia').addEventListener('click', () => startJob({ action: 'index' }));
    $('btnRenderDraft').addEventListener('click', () => startJob({ action: 'render-draft' }));
    $('btnRenderFinal').addEventListener('click', () => startJob({ action: 'render-final', nvenc: true }));
    $('btnOpenStudio').addEventListener('click', () => startJob({ action: 'studio' }));

    $('btnCaptureStill').addEventListener('click', () => {
      const video = $('mainVideoPlayer');
      const sec = Number.isFinite(video.currentTime) ? video.currentTime : 2.5;
      startJob({ action: 'render-still', sec: Number(sec.toFixed(2)) });
    });

    $('outputSelect').addEventListener('change', (e) => {
      displayOutput(state.outputs.find((f) => f.name === e.target.value));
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

    document.querySelectorAll('[data-quick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.quick;
        if (key === 'full') {
          startJob({
            action: 'full-pipeline',
            prompt: '올린 사진과 음악을 분석해서 기본 정보 분위기에 어울리는 감성 회고 영상을 완성해줘.',
          });
        } else if (key === 'direct') {
          startJob({
            action: 'agent',
            prompt: '현재 사진 목록과 음악 분석 결과를 바탕으로 장면 구성과 전환 효과를 자연스럽게 새로 배치해줘.',
          });
        } else if (key === 'captions') {
          startJob({
            action: 'agent',
            prompt: '현재 영상의 모든 장면 자막과 오프닝/엔딩 문구를 기본 정보에 맞춰 따뜻하고 여운 남는 한국어로 다듬어줘.',
          });
        }
      });
    });

    $('btnRunAgent').addEventListener('click', () => {
      const prompt = $('agentPromptInput').value.trim();
      if (!prompt) {
        toast('AI에게 요청할 내용을 입력하세요.', 'err');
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

    $('btnStopJob').addEventListener('click', async () => {
      await apiJson('/api/jobs/stop', { method: 'POST' });
      toast('작업 중지 요청을 보냈습니다.');
    });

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
        toast('Recap Studio 서버가 종료됩니다.');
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
    $('btnCloseLightbox').addEventListener('click', () => { $('lightboxModal').hidden = true; });
    $('lightboxModal').addEventListener('click', (e) => {
      if (e.target === $('lightboxModal')) $('lightboxModal').hidden = true;
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        $('lightboxModal').hidden = true;
        $('projectModal').hidden = true;
        $('ytModal').hidden = true;
        $('inlineEditPopover').hidden = true;
      }
    });
  }

  async function refreshWorkspace() {
    await Promise.all([
      loadStatus(),
      loadPublicMedia(),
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
    initCanvasResizeObserver();
    initProjects();
    initBrief();
    initMediaBulkActions();
    initYouTubeAndBgm();
    initOutputStorageBar();
    initStoryboardControls();
    initNanoBanana();
    initControls();
    initLightbox();

    wireDropzone($('mediaDropzone'), $('mediaFileInput'), $('btnPickMedia'), '/api/upload/media', loadMedia);
    wireDropzone($('bgmDropzone'), $('bgmFileInput'), $('btnPickBgm'), '/api/upload/bgm', loadBgm);

    await loadAgents();
    await loadSettings();
    await loadBrief();
    await refreshWorkspace();
    pollLogs();
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})();
