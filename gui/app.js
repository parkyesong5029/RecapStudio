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
    'cinema-teal': {
      primary: '#0E4D5C',
      secondary: '#E09F5A',
      accent: '#D86C4A',
      cream: '#121820',
      navy: '#0A1016',
      textDark: '#F2EDE4',
      warmGlow: '#F0B673',
      airmailColors: ['#E09F5A', '#0E4D5C'],
    },
    'film-kodak': {
      primary: '#B85428',
      secondary: '#E6B24A',
      accent: '#4F6D5A',
      cream: '#F4ECDD',
      navy: '#211B17',
      textDark: '#2A211B',
      warmGlow: '#F6CA70',
      airmailColors: ['#B85428', '#4F6D5A'],
    },
    'neon-pulse': {
      primary: '#6D28D9',
      secondary: '#06B6D4',
      accent: '#EC4899',
      cream: '#0D0B18',
      navy: '#06050D',
      textDark: '#F5F3FF',
      warmGlow: '#F472B6',
      airmailColors: ['#EC4899', '#06B6D4'],
    },
    'editorial-mono': {
      primary: '#1E1E1E',
      secondary: '#A39B8F',
      accent: '#B8432F',
      cream: '#F7F5F0',
      navy: '#141414',
      textDark: '#171717',
      warmGlow: '#DDD6C8',
      airmailColors: ['#B8432F', '#1E1E1E'],
    },
    'city-night': {
      primary: '#1E3A8A',
      secondary: '#38BDF8',
      accent: '#F43F5E',
      cream: '#0B1120',
      navy: '#050814',
      textDark: '#E2E8F0',
      warmGlow: '#FB7185',
      airmailColors: ['#F43F5E', '#38BDF8'],
    },
    'minimal-sand': {
      primary: '#7D6A58',
      secondary: '#D6C7B2',
      accent: '#4E5D52',
      cream: '#FAF8F5',
      navy: '#2C2620',
      textDark: '#2E2822',
      warmGlow: '#E8DAC6',
      airmailColors: ['#7D6A58', '#4E5D52'],
    },
    'pastel-wes': {
      primary: '#D97B8C',
      secondary: '#86BBD8',
      accent: '#E3B261',
      cream: '#FBF2EB',
      navy: '#3B3447',
      textDark: '#3A2E39',
      warmGlow: '#F7D08A',
      airmailColors: ['#D97B8C', '#86BBD8'],
    },
    'vivid-adventure': {
      primary: '#FF5A36',
      secondary: '#2563EB',
      accent: '#10B981',
      cream: '#F8FAFC',
      navy: '#0F172A',
      textDark: '#0F172A',
      warmGlow: '#FBBF24',
      airmailColors: ['#FF5A36', '#2563EB'],
    },
  };

  const FONT_PRESETS = [
    { id: 'default', label: '기본 테마 서체 (감성 명조+돋움)', css: "'Cormorant Garamond', 'Gowun Batang', 'Gowun Dodum', 'Noto Sans KR', serif", capCss: "'Gowun Batang', 'Gowun Dodum', 'Noto Sans KR', sans-serif" },
    { id: 'gowun-batang', label: '고운 바탕 (감성 명조)', css: "'Gowun Batang', 'Cormorant Garamond', 'Noto Sans KR', serif" },
    { id: 'gowun-dodum', label: '고운 돋움 (따뜻한 산세리프)', css: "'Gowun Dodum', 'Noto Sans KR', sans-serif" },
    { id: 'nanum-pen', label: '나눔 손글씨 펜', css: "'Nanum Pen Script', 'Gaegu', 'Gowun Dodum', cursive, sans-serif" },
    { id: 'gaegu', label: '개구쟁이 손글씨 (Gaegu)', css: "'Gaegu', 'Nanum Pen Script', 'Gowun Dodum', cursive, sans-serif" },
    { id: 'noto-sans', label: '본고딕 (깔끔 모던 Noto Sans KR)', css: "'Noto Sans KR', sans-serif" },
    { id: 'black-han', label: '검은고딕 (강렬한 타이틀 Black Han)', css: "'Black Han Sans', 'Noto Sans KR', sans-serif" },
    { id: 'jua', label: '주아체 (둥근 브이로그 Jua)', css: "'Jua', 'Gowun Dodum', 'Noto Sans KR', sans-serif" },
    { id: 'song-myung', label: '송명체 (클래식 명조 Song Myung)', css: "'Song Myung', 'Gowun Batang', 'Noto Sans KR', serif" },
  ];

  function getFontPreset(fontId) {
    if (fontId && String(fontId).startsWith('custom-font:')) {
      const cf = (state.customFonts || []).find((f) => f.id === fontId);
      if (cf) {
        return {
          id: cf.id,
          label: `${cf.label} (내 폰트)`,
          css: `'${cf.familyName}', 'Noto Sans KR', 'Malgun Gothic', sans-serif`,
          isCustom: true,
        };
      }
      const fallbackFile = String(fontId).slice('custom-font:'.length);
      const safeFam = `RecapFont_${fallbackFile.replace(/[^A-Za-z0-9_]/g, '_')}`;
      return {
        id: fontId,
        label: `${fallbackFile} (내 폰트)`,
        css: `'${safeFam}', 'Noto Sans KR', 'Malgun Gothic', sans-serif`,
        isCustom: true,
      };
    }
    return FONT_PRESETS.find((f) => f.id === fontId) || FONT_PRESETS[0];
  }

  function resolveEffectiveSceneFonts(tl, scene) {
    const titleFontId = scene?.titleOverlay?.fontFamily || scene?.fontFamily || tl?.fontFamily || 'default';
    const rawCap = scene?.caption?.fontFamily || scene?.captionFontFamily || tl?.captionFontFamily || '';
    const capFontId = rawCap || titleFontId;
    const titlePreset = getFontPreset(titleFontId);
    const capPreset = getFontPreset(capFontId);
    return {
      titleFontId,
      capFontId,
      capIdRaw: rawCap,
      titleCss: titlePreset.css,
      capCss: capFontId === 'default' ? (capPreset.capCss || capPreset.css) : capPreset.css,
      titleItalicOk: !titleFontId || titleFontId === 'default',
    };
  }

  function renderFontSelectOptionsHtml(selectedId, includeSameAsTitle) {
    const customs = state.customFonts || [];
    const customGroup = customs.length
      ? `<optgroup label="내가 올린 폰트 (${customs.length}종)">${customs
          .map((f) => `<option value="${escapeHtml(f.id)}" ${selectedId === f.id ? 'selected' : ''}>${escapeHtml(f.label)} (.${escapeHtml(f.ext || 'ttf')})</option>`)
          .join('')}</optgroup>`
      : '';
    const builtinGroup = `<optgroup label="기본 내장 서체 (9종)">${FONT_PRESETS.map(
      (f) => `<option value="${f.id}" ${selectedId === f.id ? 'selected' : ''}>${escapeHtml(f.label)}</option>`
    ).join('')}</optgroup>`;
    const firstOpt = includeSameAsTitle
      ? `<option value="" ${!selectedId ? 'selected' : ''}>제목 글씨체와 동일</option>`
      : '';
    return `${firstOpt}${customGroup}${builtinGroup}`;
  }

  function renderFontSectionHtml(tl, scene) {
    const fonts = resolveEffectiveSceneFonts(tl, scene);
    const sampleTitle = scene.titleOverlay?.title || scene.locationTitle || scene.bigHeadline || '우리가 함께 걸었던 순간';
    const sampleCap = scene.caption?.text || '따뜻한 마음과 감성이 담긴 자막 미리보기';
    const customs = state.customFonts || [];
    const customChipsHtml = customs.length
      ? `<div class="custom-font-chip-list">
           ${customs
             .map((f) => {
               const active = fonts.capFontId === f.id || fonts.titleFontId === f.id;
               return `
                 <div class="custom-font-chip ${active ? 'active' : ''}" title="${escapeHtml(f.label)} (${escapeHtml(f.fileName)})">
                   <button type="button" class="custom-font-chip-apply" data-apply-custom-font="${escapeHtml(f.id)}" style="--cf-fam:'${escapeHtml(f.familyName)}','Noto Sans KR',sans-serif;">
                     Aa ${escapeHtml(f.label)}
                   </button>
                   <button type="button" class="custom-font-del-btn" data-del-custom-font="${escapeHtml(f.fileName)}" title="이 폰트 삭제" aria-label="이 폰트 삭제">${icon('x', 'ic-sm')}</button>
                 </div>
               `;
             })
             .join('')}
         </div>`
      : '';
    return `
      <div class="insp-section">
        <div class="insp-title">
          <span>글씨체 (폰트) 변경</span>
          <button type="button" class="btn btn-ghost btn-xs" id="btnApplyFontAll">전체 장면에 적용</button>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label for="inspTitleFont">제목·장면 서체</label>
            <select id="inspTitleFont">
              ${renderFontSelectOptionsHtml(fonts.titleFontId, false)}
            </select>
          </div>
          <div class="form-group">
            <label for="inspCapFont">자막 서체</label>
            <select id="inspCapFont">
              ${renderFontSelectOptionsHtml(fonts.capIdRaw, true)}
            </select>
          </div>
        </div>
        <div class="custom-font-actions">
          <button type="button" class="btn btn-secondary btn-xs flex-1" id="btnUploadCustomFont">+ 폰트 파일 불러오기 (.ttf/.otf/.woff2)</button>
          <input type="file" id="customFontFileInput" accept=".ttf,.otf,.woff2,.woff" multiple hidden />
        </div>
        ${customChipsHtml}
        <div class="insp-font-preview" id="inspFontPreview" style="--cf-title:${escapeHtml(fonts.titleCss)};--cf-cap:${escapeHtml(fonts.capCss)};">
          <div class="insp-font-sample-title ${fonts.titleItalicOk ? 'is-italic' : ''}">${escapeHtml(sampleTitle)}</div>
          <div class="insp-font-sample-cap">${escapeHtml(sampleCap)}</div>
        </div>
      </div>
    `;
  }

  async function loadCustomFonts() {
    try {
      const res = await apiJson('/api/fonts');
      state.customFonts = Array.isArray(res.fonts) ? res.fonts : [];
      let styleEl = document.getElementById('recapCustomFontsStyle');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'recapCustomFontsStyle';
        document.head.appendChild(styleEl);
      }
      styleEl.textContent = state.customFonts
        .map(
          (f) =>
            `@font-face { font-family: '${f.familyName}'; src: url('${f.url}') format('${f.format || 'truetype'}'); font-display: swap; }`
        )
        .join('\n');
    } catch (e) {
      console.error('loadCustomFonts err', e);
    }
  }

  const state = {
    selectedAgentId: 'claude',
    editorialMode: false,
    editorialReference: null,
    editorialNotices: new Set(),
    lastModeAgent: null,
    agents: [],
    briefTheme: 'warm-retreat',
    templateId: 'auto',
    aspectRatio: '16:9',
    templateCardAspects: {},
    templatesCatalog: [],
    customTemplates: [],
    customFonts: [],
    templateAnalysis: null,
    templateCategoryFilter: 'all',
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
    selectedGeminiModel: 'gemini-nano-banana-3',
    selectedOpenaiModel: 'gpt-image-2.5-sunburst',
    agyLoggedIn: false,
    agyInstalled: false,
    logSeq: 0,
    isJobRunning: false,
    pollTimer: null,
    targetDurationSec: null,
    audioDurationSec: 0,
    activeProjectId: 'default',
    canvasTool: 'move',
    stageZoomTall: false,
    bboxDraft: null,
    selectedOverlayIdx: -1,
    lastSlotRecommendations: [],
    styleTransferBusy: false,
    lastTimelineFriendlySummary: null,
    lastJob: null,
    totalLogLines: 1,
  };

  let _clipPreviewAudioCtx = null;
  let _clipPreviewVideoEl = null;

  function stopClipAudioPreview() {
    if (_clipPreviewVideoEl) {
      try {
        _clipPreviewVideoEl.pause();
      } catch {}
      _clipPreviewVideoEl = null;
    }
  }

  // 아이콘 SVG 문자열 생성 (Lucide 스프라이트 참조)
  function icon(name, cls = '') {
    return `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  }

  // 버튼 라벨만 교체 (아이콘은 유지)
  function setBtnLabel(btn, text, iconName = null) {
    if (!btn) return;
    if (iconName) {
      const useEl = btn.querySelector('svg use');
      if (useEl) useEl.setAttribute('href', `#i-${iconName}`);
    }
    const label = btn.querySelector('.btn-label');
    if (label) label.textContent = text;
    else btn.textContent = text;
  }

  function formatDurationKo(sec) {
    const sTotal = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(sTotal / 60);
    const s = sTotal % 60;
    return m > 0 ? (s > 0 ? `${m}분 ${s}초` : `${m}분`) : `${s}초`;
  }

  function getAspectKoreanLabel(ar) {
    if (ar === '9:16') return '9:16 세로(릴스·쇼츠)';
    if (ar === '4:5') return '4:5 세로(인스타 피드)';
    if (ar === '1:1') return '1:1 정사각';
    return '16:9 가로(유튜브·PC)';
  }

  function formatFriendlyValidationText(res, tl) {
    const warns = Array.isArray(res?.warnings) ? res.warnings : [];
    const errs = Array.isArray(res?.errors) ? res.errors : [];
    if (res && res.valid === false) {
      const errMsg = errs[0]?.message || String(res.validationOutput || res.error || '').split(/\r?\n/).find((l) => l.trim()) || '일부 장면의 사진과 시간 설정을 확인해요.';
      const scenes = Array.isArray(tl?.scenes) ? tl.scenes : [];
      return `장면 구성을 확인해요 (${scenes.length}개 장면) · ${errMsg.replace(/^\[ERROR\]\s*/i, '')}`;
    }
    if (warns.length > 0) {
      const warnMsgs = warns.map((w) => w.message).slice(0, 2).join(' · ');
      return `주의: ${warnMsgs}`;
    }
    if (res && res.friendlySummary) return String(res.friendlySummary).replace(/^[\u2713\u26A0]\s*/, '');
    const scenes = Array.isArray(tl?.scenes) ? tl.scenes : [];
    const totalSec = scenes.reduce((acc, sc) => acc + (Number(sc.durationSec) || 0), 0);
    const fps = Number(tl?.fps || 30);
    const ar = tl?.aspectRatio || state.aspectRatio || '16:9';
    const orientLabel = ar === '9:16' || ar === '4:5' ? '세로형' : ar === '1:1' ? '정사각형' : '가로형';
    const frames = Math.round(totalSec * fps);
    return `문제 없음 · ${scenes.length}개 장면 · ${formatDurationKo(totalSec)} (${ar} ${orientLabel})`;
  }

  function inferTroubleAnchor(rawText = '', fallback = '12-trouble#validation-error') {
    const t = String(rawText || '').toLowerCase();
    if (!t) return fallback;
    if (t.includes('placeholder') || t.includes('예시 문구') || t.includes('summer memories')) return '12-trouble#placeholder-leak';
    if (t.includes('반복') || t.includes('겹치는 구간') || t.includes('3번')) return '12-trouble#repetition';
    if (t.includes('겨울') || t.includes('여름') || t.includes('summer') || t.includes('계절')) return '12-trouble#season-mismatch';
    if (t.includes('lufs') || t.includes('음량') || t.includes('피크')) return '12-trouble#loudnorm';
    if (t.includes('폴더')) return '12-trouble#folder-behind';
    if (t.includes('에이전트') && (t.includes('설치') || t.includes('찾을 수'))) return '12-trouble#agent-not-found';
    if (t.includes('로그인') || t.includes('api') || t.includes('401') || t.includes('credentials')) return '12-trouble#agent-login';
    if (t.includes('유튜브') || t.includes('yt-dlp')) return '12-trouble#yt-failed';
    if (t.includes('렌더') || t.includes('ffmpeg') || t.includes('chrome') || t.includes('미리보기') || t.includes('내보내기')) return '12-trouble#render-failed';
    return fallback;
  }

  function setValidationBannerContent(banner, isValid, text, rawTitle = '', hasWarnings = false) {
    if (!banner) return;
    banner.hidden = false;
    const cls = !isValid ? 'err' : hasWarnings ? 'warn' : 'ok';
    banner.className = `validation-banner ${cls}`;
    const icName = !isValid || hasWarnings ? 'triangle-alert' : 'check';
    const icCls = !isValid || hasWarnings ? 'ic-sm ic-warn' : 'ic-sm ic-ok';
    banner.innerHTML = `${icon(icName, icCls)}<span>${escapeHtml(text)}</span>`;
    if (!isValid || hasWarnings) {
      const solveBtn = document.createElement('button');
      solveBtn.type = 'button';
      solveBtn.className = 'help-solve-link';
      solveBtn.dataset.helpId = 'common.solve-link';
      solveBtn.title = '이 오류에 맞는 문제 해결 가이드를 열어요';
      solveBtn.setAttribute('aria-label', '해결 방법');
      solveBtn.textContent = '해결 방법';
      solveBtn.addEventListener('click', () => {
        const anchor = inferTroubleAnchor(`${rawTitle} ${text}`, '12-trouble#validation-error');
        if (typeof window.__recapOpenHelp === 'function') {
          window.__recapOpenHelp(anchor);
        }
      });
      banner.appendChild(solveBtn);
    }
    banner.title = rawTitle || '';
  }

  function formatFriendlyErrorLine(raw) {
    const t = String(raw || '').trim();
    if (!t) return '';
    if (t.includes('FFmpeg') || t.includes('ffmpeg')) return '영상 변환 도구를 찾을 수 없어요. 설정에서 자동 설치를 진행해요.';
    if (t.includes('Chrome') || t.includes('browser') || t.includes('chromium')) return '화면 렌더링 브라우저를 실행하지 못했어요. 필수 도구 설치 상태를 확인해요.';
    if (t.includes('timeline.json') || t.includes('not found')) return '아직 장면 구성이 없어요. 먼저 요청 보내기로 장면을 만들어요.';
    if (t.includes('401') || t.includes('로그인') || t.includes('credentials')) return '계정 로그인이나 API 키를 확인해요.';
    if (t.includes('ENOENT') || t.includes('No such file')) return '일부 사진·음악 파일을 찾을 수 없어요. 목록을 새로고침해요.';
    return `일시적인 오류가 발생했어요: ${t.slice(0, 160)}`;
  }

  function isReadinessComplete() {
    return ['pillBrief', 'pillMedia', 'pillAudio', 'pillTimeline'].every((id) =>
      $(id)?.classList.contains('ready')
    );
  }

  function renderJobProgressUI(job) {
    if (!job) return;
    state.lastJob = job;
    const card = $('jobVisualCard');
    const ring = $('jobSpinnerRing');
    const dot = $('jobDot');
    const head = $('jobLabel');
    const sub = $('jobSubDetail');
    const etaPill = $('jobEtaPill');
    const elapsedEl = $('jobElapsed');
    const pctPill = $('jobPctPill');
    const track = $('jobProgressTrack') || card?.querySelector('.job-progress-track');
    const fill = $('jobProgressFill');
    const stepsEl = $('jobMiniSteps');
    const errEl = $('jobFriendlyError');
    if (!card || !head || !fill) return;

    const status = job.status || 'idle';
    const isRunning = status === 'running';
    const isDone = status === 'succeeded' || status === 'done';
    const isErr = status === 'failed' || status === 'error';
    const isStopped = status === 'stopped';
    const cls = isRunning ? 'running' : isDone ? 'done' : isErr ? 'err' : 'idle';
    card.className = `job-visual-card ${cls}`;
    if (ring) ring.className = `job-ring-wrap ${cls}`;
    if (dot) dot.className = `job-dot ${cls}`;

    const stepTotal = Number(job.stepTotal || 0);
    const stepIndex = Number(job.stepIndex || 0);
    // 대기/완료/실패 문구와 구분되도록 작업 중 단계명만 추출
    const baseStepName = String(job.stepName || job.label || '').replace(/^[\u2713\u26A0\u23F9]\s*/, '');
    if (isRunning) {
      const runningLabel = baseStepName || '진행 중';
      head.textContent = stepTotal > 1 && stepIndex > 0
        ? `[${stepIndex}/${stepTotal}단계] ${runningLabel}`
        : runningLabel;
    } else if (isDone) {
      head.innerHTML = `${icon('check', 'ic-sm ic-ok')}<span>완료</span>`;
    } else if (isErr) {
      head.innerHTML = `${icon('triangle-alert', 'ic-sm ic-danger')}<span>문제가 생겼어요</span>`;
      const errKey = `${job.label || ''}|${job.subDetail || ''}|${job.elapsedMs || ''}`;
      if ($('techLogDetails') && state.lastAutoOpenedErrKey !== errKey) {
        $('techLogDetails').open = true;
        state.lastAutoOpenedErrKey = errKey;
      }
    } else if (isStopped) {
      head.innerHTML = `${icon('square', 'ic-sm')}<span>작업을 멈췄어요</span>`;
    } else {
      const ready = state.editorialMode ? $('pillMedia').classList.contains('ready') : isReadinessComplete();
      head.textContent = ready ? '제작할 수 있어요' : '소재를 추가해 주세요';
    }

    if (sub) {
      if (isRunning) {
        sub.textContent = job.subDetail || '작업을 진행하고 있어요...';
      } else if (isDone) {
        sub.textContent = job.subDetail || '미리보기와 장면 편집에서 결과를 확인해요.';
      } else if (isErr) {
        sub.textContent = job.subDetail || '문제가 생겨 멈췄어요. 실행 로그를 확인해요.';
      } else if (isStopped) {
        sub.textContent = '작업을 멈췄어요.';
      } else {
        sub.textContent = '';
      }
    }

    const pct = Math.max(0, Math.min(100, Math.round(Number(job.progressPct ?? (isDone ? 100 : 0)))));
    fill.style.width = `${pct}%`;
    if (track) track.hidden = !isRunning;
    if (pctPill) {
      pctPill.hidden = !isRunning;
      pctPill.textContent = `${pct}%`;
    }

    if (etaPill) {
      if (isRunning) {
        etaPill.hidden = false;
        if (job.etaSec != null && Number.isFinite(Number(job.etaSec))) {
          const eta = Math.max(1, Math.round(Number(job.etaSec)));
          etaPill.textContent = `약 ${formatDurationKo(eta)} 남음`;
        } else {
          etaPill.textContent = '진행 중';
        }
      } else {
        etaPill.hidden = true;
        etaPill.textContent = '';
      }
    }

    if (elapsedEl) {
      const sec = Math.max(0, Math.round(Number(job.elapsedMs || 0) / 1000));
      elapsedEl.textContent = isRunning && sec > 0 ? `경과 ${formatDurationKo(sec)}` : '';
    }

    if (stepsEl) {
      const steps = Array.isArray(job.stepsList) ? job.stepsList : [];
      if (steps.length > 0 && status !== 'idle') {
        stepsEl.hidden = false;
        stepsEl.innerHTML = steps
          .map((st, idx) => {
            let stCls = 'pending';
            let stIcon = 'circle';
            if (isDone || (stepIndex > 0 && idx + 1 < stepIndex)) {
              stCls = 'done';
              stIcon = 'check';
            } else if (stepIndex > 0 && idx + 1 === stepIndex) {
              stCls = isErr ? 'err' : isStopped ? 'pending' : 'active';
              stIcon = isErr ? 'triangle-alert' : isStopped ? 'square' : 'play';
            }
            return `<span class="job-mini-step ${stCls}">${icon(stIcon, 'ic-sm')}<span>${escapeHtml(st)}</span></span>`;
          })
          .join('');
      } else {
        stepsEl.hidden = true;
        stepsEl.innerHTML = '';
      }
    }

    if (errEl) {
      if (isErr) {
        errEl.hidden = false;
        const rawErr = `${job.subDetail || ''} ${job.label || ''}`;
        errEl.innerHTML = '';
        const msgSpan = document.createElement('span');
        msgSpan.textContent = isEditorialJob(job) ? job.subDetail : formatFriendlyErrorLine(job.subDetail || job.label);
        errEl.appendChild(msgSpan);
        const solveBtn = document.createElement('button');
        solveBtn.type = 'button';
        solveBtn.className = 'help-solve-link';
        solveBtn.dataset.helpId = 'common.solve-link';
        solveBtn.title = '오류 원인별 문제 해결 방법을 열어요';
        solveBtn.setAttribute('aria-label', '해결 방법');
        solveBtn.textContent = '해결 방법';
        solveBtn.addEventListener('click', () => {
          const anchor = inferTroubleAnchor(rawErr, '12-trouble#render-failed');
          if (typeof window.__recapOpenHelp === 'function') window.__recapOpenHelp(anchor);
        });
        errEl.appendChild(solveBtn);
        if (isEditorialJob(job)) {
          const retry = document.createElement('button');
          retry.className = 'help-solve-link';
          retry.type = 'button';
          retry.textContent = '전송 내용 확인 후 다시 시도';
          retry.onclick = () => { setEditingMode(true); $('btnEditorialAuto').click(); };
          errEl.appendChild(retry);
        }
      } else {
        errEl.hidden = true;
        errEl.textContent = '';
      }
    }
  }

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

  function toast(msg, kind = 'ok', action = null) {
    const container = $('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    const span = document.createElement('span');
    span.textContent = msg;
    el.appendChild(span);
    const effectiveAction =
      action && action.label && typeof action.onClick === 'function'
        ? action
        : kind === 'err'
          ? {
              label: '해결 방법',
              onClick: () => {
                if (typeof window.__recapOpenHelp === 'function') {
                  window.__recapOpenHelp(inferTroubleAnchor(msg, '12-trouble#render-failed'));
                }
              },
            }
          : null;
    if (effectiveAction) {
      const actBtn = document.createElement('button');
      actBtn.type = 'button';
      actBtn.className = 'toast-action-btn';
      actBtn.dataset.helpId = 'common.solve-link';
      actBtn.title = effectiveAction.label;
      actBtn.setAttribute('aria-label', effectiveAction.label);
      actBtn.textContent = effectiveAction.label;
      actBtn.addEventListener('click', () => {
        effectiveAction.onClick();
        el.remove();
      });
      el.appendChild(actBtn);
    }
    container.appendChild(el);
    setTimeout(() => el.remove(), effectiveAction ? 5500 : 3500);
  }

  async function apiJson(url, opts = {}) {
    if (opts.method==='POST'&&['/api/projects/create','/api/projects/switch','/api/templates/apply','/api/custom-templates/apply'].includes(url))await window.studioV3?.flush();
    const res = await fetch(url, { cache: 'no-store', ...opts });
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
    if (clean.startsWith('custom_assets/')) return '/studio-public/' + clean.split('/').map(encodeURIComponent).join('/');
    return `/api/file/public-media/${encodeURIComponent(clean)}`;
  }

  // ---------- Canvas Scale Observer ----------
  function getTimelineDims() {
    const tl = state.timeline;
    const w = Number(tl?.width) || 1920;
    const h = Number(tl?.height) || 1080;
    return { w, h };
  }

  function updateCanvasScale() {
    const box = $('sceneCanvasBox');
    const vp = $('sceneCanvasViewport');
    const stage = $('sceneStage1080');
    if (!vp || !stage) return;
    const { w: tlW, h: tlH } = getTimelineDims();
    const isPortrait = tlH > tlW;
    const isSquare = tlW === tlH;
    const ar = state.timeline?.aspectRatio || (tlH > tlW ? (tlW / tlH > 0.7 ? '4:5' : '9:16') : tlW === tlH ? '1:1' : '16:9');

    if (box) {
      box.classList.toggle('is-portrait', isPortrait);
      box.classList.toggle('is-square', isSquare);
      box.classList.toggle('zoom-tall', Boolean(state.stageZoomTall && (isPortrait || isSquare)));
    }
    if ($('canvasAspectBadge')) $('canvasAspectBadge').textContent = getAspectKoreanLabel(ar);
    if ($('btnToggleStageZoom')) $('btnToggleStageZoom').hidden = !(isPortrait || isSquare);

    const availW = Math.max(160, vp.clientWidth - 20);
    const availH = Math.max(180, vp.clientHeight - 20);
    let scale = Math.min(availW / tlW, availH / tlH);
    if (state.stageZoomTall && (isPortrait || isSquare)) {
      scale = Math.min(0.48, Math.max(scale, (availW * 0.72) / tlW));
    }

    stage.style.width = `${tlW}px`;
    stage.style.height = `${tlH}px`;
    stage.style.setProperty('--canvas-scale', String(scale));
    const holder = stage.parentElement;
    if (holder && holder.classList.contains('scene-frame-holder')) {
      holder.style.width = `${Math.max(40, Math.round(tlW * scale))}px`;
      holder.style.height = `${Math.max(40, Math.round(tlH * scale))}px`;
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
          Promise.all([loadPublicMedia(), loadCustomFonts()]).then(() => {
            if(!state.timeline)loadTimeline();else window.studioV3?.draw();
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
        $('scenePillsStrip').hidden = true;
        if ($('sbFilmstrip')) $('sbFilmstrip').hidden = view !== 'timeline';
        if (view === 'sheets') loadSheets();
        else requestAnimationFrame(updateCanvasScale);
      });
    });

    // 준비 상태 한 줄 체크리스트 클릭 시 해당 입력/편집 탭으로 이동
    const jumpLeftTab = (tabName) => document.querySelector(`[data-left-tab="${tabName}"]`)?.click();
    const jumpCenterTab = (tabName) => document.querySelector(`[data-center-tab="${tabName}"]`)?.click();
    $('pillBrief')?.addEventListener('click', () => jumpLeftTab('brief'));
    $('pillMedia')?.addEventListener('click', () => jumpLeftTab('media'));
    $('pillAudio')?.addEventListener('click', () => jumpLeftTab('bgm'));
    $('pillTimeline')?.addEventListener('click', () => jumpCenterTab('storyboard'));

    // 상단 에이전트 드롭다운, 도움말 메뉴 및 더보기(…) 메뉴 토글
    const closeMenus = () => {
      if ($('agentDropdownMenu')) $('agentDropdownMenu').hidden = true;
      if ($('btnAgentMenuToggle')) $('btnAgentMenuToggle').setAttribute('aria-expanded', 'false');
      if ($('topbarHelpMenu')) $('topbarHelpMenu').hidden = true;
      if ($('btnTopbarHelp')) $('btnTopbarHelp').setAttribute('aria-expanded', 'false');
      if ($('topbarMoreMenu')) $('topbarMoreMenu').hidden = true;
      if ($('btnTopbarMore')) $('btnTopbarMore').setAttribute('aria-expanded', 'false');
    };
    $('btnAgentMenuToggle')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const menu = $('agentDropdownMenu');
      const willOpen = Boolean(menu?.hidden);
      closeMenus();
      if (menu && willOpen) {
        menu.hidden = false;
        $('btnAgentMenuToggle')?.setAttribute('aria-expanded', 'true');
      }
    });
    $('btnTopbarHelp')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const menu = $('topbarHelpMenu');
      const willOpen = Boolean(menu?.hidden);
      closeMenus();
      if (menu && willOpen) {
        menu.hidden = false;
        $('btnTopbarHelp')?.setAttribute('aria-expanded', 'true');
      }
    });
    $('topbarHelpMenu')?.querySelectorAll('.dropdown-item').forEach((item) => {
      item.addEventListener('click', () => closeMenus());
    });
    $('btnTopbarMore')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const menu = $('topbarMoreMenu');
      const willOpen = Boolean(menu?.hidden);
      closeMenus();
      if (menu && willOpen) {
        menu.hidden = false;
        $('btnTopbarMore')?.setAttribute('aria-expanded', 'true');
      }
    });
    $('topbarMoreMenu')?.querySelectorAll('.dropdown-item').forEach((item) => {
      item.addEventListener('click', () => closeMenus());
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.agent-dropdown-wrap') && !e.target.closest('.help-menu-wrap') && !e.target.closest('.more-menu-wrap')) {
        closeMenus();
      }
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

      if (!state.isJobRunning && (!state.lastJob || (state.lastJob.status || 'idle') === 'idle')) {
        renderJobProgressUI(state.lastJob || { status: 'idle', progressPct: 0 });
      }

      if ($('outputDirInput') && document.activeElement !== $('outputDirInput')) {
        $('outputDirInput').value = s.outputDir || '';
      }
      if ($('outputNameInput') && document.activeElement !== $('outputNameInput')) {
        $('outputNameInput').value = s.outputName || '';
      }

      const hwParts = [];
      hwParts.push(s.gpuName || 'CPU');
      if (s.hasFfmpeg) hwParts.push('FFmpeg');
      if (s.hasYtdlp) hwParts.push('yt-dlp');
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
        host.innerHTML = '<div class="muted-note">저장된 프로젝트가 없어요.</div>';
        return;
      }
      host.innerHTML = projects
        .map((p) => {
          const active = p.id === res.activeId;
          const durText = p.targetDurationSec ? `${Math.round(p.targetDurationSec)}초` : 'BGM 맞춤';
          return `
            <div class="project-row ${active ? 'active' : ''}">
              <div>
                <div class="project-row-name">${escapeHtml(p.name)}</div>
                <div class="project-row-meta">테마: ${escapeHtml(p.theme || 'warm-retreat')} · 사진/영상 ${p.mediaCount}개 · 음악 ${p.bgmCount}곡 · 목표길이: ${durText}</div>
              </div>
              <div class="project-row-actions">
                ${
                  active
                    ? '<span class="project-active-pill">현재 열림</span>'
                    : `<button type="button" class="btn btn-secondary btn-xs proj-switch" data-id="${escapeHtml(p.id)}">열기</button>`
                }
                <button type="button" class="btn btn-ghost btn-xs proj-rename" data-id="${escapeHtml(p.id)}" data-name="${escapeHtml(p.name)}">이름</button>
                <button type="button" class="btn btn-ghost btn-xs btn-danger-subtle proj-del" data-id="${escapeHtml(p.id)}" data-name="${escapeHtml(p.name)}">보관</button>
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
            toast('프로젝트를 전환했어요');
            state.legacyCandidate = false;
            await refreshWorkspace();
            await loadBrief();
          } catch (e) {
            toast(`전환 실패: ${e.message}`, 'err');
          }
        });
      });

      host.querySelectorAll('.proj-rename').forEach((b) => {
        b.addEventListener('click', async () => {
          const nextName = window.prompt('새 프로젝트 이름을 적어요:', b.dataset.name || '');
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
          if (!window.confirm(`"${b.dataset.name}" 프로젝트를 보관 폴더로 옮길까요?`)) return;
          try {
            await apiJson(`/api/projects/${encodeURIComponent(b.dataset.id)}`, { method: 'DELETE' });
            toast('프로젝트를 archived 폴더에 보관했어요');
            await loadProjectsModal();
            state.legacyCandidate = false;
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
    let durationChosen = false;
    $('newProjDur').addEventListener('change', () => { durationChosen = true; });
    $('newProjAspect').addEventListener('change', () => {
      if (!durationChosen) $('newProjDur').value = isPortrait($('newProjAspect').value) ? '60' : '';
    });

    $('btnCreateProject').addEventListener('click', async () => {
      const name = $('newProjName').value.trim();
      if (!name) {
        toast('새 프로젝트 이름을 적어요', 'err');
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
            aspectRatio: $('newProjAspect')?.value || '16:9',
            targetDurationSec,
          }),
        });
        $('newProjName').value = '';
        durationChosen = false;
        $('newProjAspect').value = '16:9';
        $('newProjDur').value = '';
        $('projectModal').hidden = true;
        toast(`새 프로젝트 "${name}"을 만들었어요`);
        state.legacyCandidate = false;
        await refreshWorkspace();
        await loadBrief();
      } catch (e) {
        toast(`생성 실패: ${e.message}`, 'err');
      }
    });
  }

  // ---------- Agents ----------
  async function copyTextToClipboard(text) {
    if (!text) return false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.className = 'sr-copy-tmp';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  async function loadAgents(forceRefresh = false) {
    try {
      const url = forceRefresh ? '/api/agents?refresh=1' : '/api/agents';
      const [agentRes, settingsRes] = await Promise.all([
        apiJson(url),
        apiJson('/api/settings').catch(() => ({})),
      ]);
      state.agents = [...(agentRes.agents || []),{id:'local',name:'로컬 제작',installed:true,authStatus:'ready',statusLabel:'AI 없이 사용'}];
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

  function agentDotClass(agent) {
    if (!agent) return '';
    if (agent.id === 'custom') return 'custom';
    if (!agent.installed) return '';
    if (agent.authStatus === 'login_needed' || agent.authStatus === 'api_key_needed') return 'warn';
    return 'installed';
  }

  function agentBadgeClass(agent) {
    if (!agent || agent.id === 'custom') return 'badge-neutral';
    if (!agent.installed) return 'badge-missing';
    if (agent.authStatus === 'ready') return 'badge-ok';
    return 'badge-warn';
  }

  function renderAgents() {
    const host = $('agentPills');
    host.innerHTML = '';
    for (const agent of state.agents) {
      const row = document.createElement('div');
      row.className = `agent-row ${agent.id === state.selectedAgentId ? 'active' : ''}`;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `agent-pill ${agent.id === state.selectedAgentId ? 'active' : ''}`;
      btn.dataset.helpId = 'agents.select';
      const statusText = agent.statusLabel || (agent.installed ? '설치됨' : '설치 안 됨');
      const pathHint = agent.resolvedPath ? ` (${agent.resolvedPath})` : '';
      btn.title = `${agent.name} — ${statusText}${pathHint}`;
      btn.setAttribute('aria-label', `${agent.name} 선택 (${statusText})`);
      const dotClass = agentDotClass(agent);
      btn.innerHTML = `
        <span class="agent-dot ${dotClass}"></span>
        <span class="agent-row-name">${escapeHtml(agent.name)}</span>
        <span class="agent-status-badge ${agentBadgeClass(agent)}">${escapeHtml(statusText)}</span>
      `;
      btn.addEventListener('click', () => {
        state.selectedAgentId = agent.id;
        renderAgents();
        if ($('agentDropdownMenu')) $('agentDropdownMenu').hidden = true;
        if ($('btnAgentMenuToggle')) $('btnAgentMenuToggle').setAttribute('aria-expanded', 'false');
        apiJson('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ preferredAgent: agent.id }),
        }).catch(() => {});
      });
      row.appendChild(btn);

      const actions = document.createElement('div');
      actions.className = 'agent-row-actions';

      const guideBtn = document.createElement('button');
      guideBtn.type = 'button';
      guideBtn.className = 'btn btn-ghost btn-xs agent-action-btn';
      guideBtn.dataset.helpId = 'agents.install-guide';
      guideBtn.title = `${agent.name} 설치·로그인 방법 열기`;
      guideBtn.setAttribute('aria-label', `${agent.name} 설치 방법`);
      guideBtn.textContent = '설치 방법';
      guideBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if ($('agentDropdownMenu')) $('agentDropdownMenu').hidden = true;
        if ($('btnAgentMenuToggle')) $('btnAgentMenuToggle').setAttribute('aria-expanded', 'false');
        if (typeof window.__recapOpenHelp === 'function') {
          window.__recapOpenHelp(agent.guideAnchor || '11-agents#claude');
        } else {
          toast(`${agent.name} 안내 문서를 여는 중이에요`);
        }
      });
      actions.appendChild(guideBtn);

      if (agent.installCmd) {
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'btn btn-ghost btn-xs agent-action-btn';
        copyBtn.dataset.helpId = 'agents.copy-cmd';
        copyBtn.title = `PowerShell 설치 명령 복사: ${agent.installCmd}`;
        copyBtn.setAttribute('aria-label', `${agent.name} 명령 복사`);
        copyBtn.textContent = '명령 복사';
        copyBtn.addEventListener('click', async (ev) => {
          ev.stopPropagation();
          const ok = await copyTextToClipboard(agent.installCmd);
          toast(ok ? `${agent.name} 설치 명령을 복사했어요` : '복사할 수 없어요. 설치 방법에서 확인해요', ok ? 'ok' : 'err');
        });
        actions.appendChild(copyBtn);
      }

      row.appendChild(actions);
      host.appendChild(row);
    }

    const menu = $('agentDropdownMenu');
    if (menu) {
      let footer = menu.querySelector('.agent-dropdown-footer');
      if (!footer) {
        footer = document.createElement('div');
        footer.className = 'agent-dropdown-footer';
        const refreshBtn = document.createElement('button');
        refreshBtn.type = 'button';
        refreshBtn.id = 'btnRefreshAgents';
        refreshBtn.className = 'btn btn-secondary btn-xs btn-block';
        refreshBtn.dataset.helpId = 'agents.refresh';
        refreshBtn.title = 'PC에 설치된 에이전트 버전과 로그인 상태를 다시 확인해요';
        refreshBtn.setAttribute('aria-label', '에이전트 상태 다시 확인');
        refreshBtn.textContent = '다시 확인';
        refreshBtn.addEventListener('click', async (ev) => {
          ev.stopPropagation();
          refreshBtn.disabled = true;
          refreshBtn.textContent = '확인 중...';
          await loadAgents(true);
          refreshBtn.disabled = false;
          refreshBtn.textContent = '다시 확인';
          toast('에이전트 설치 상태를 다시 확인했어요');
        });
        footer.appendChild(refreshBtn);
        menu.appendChild(footer);
      }
    }

    if (state.lastModeAgent !== state.selectedAgentId) {
      state.lastModeAgent = state.selectedAgentId;
      setEditingMode(state.selectedAgentId === 'codex');
    }
    const cur = state.agents.find((a) => a.id === state.selectedAgentId);
    if (cur) {
      const stTxt = cur.statusLabel || (cur.id === 'custom' ? '사용자 지정' : cur.installed ? '연결됨' : '설치 안 됨');
      $('wbAgentSummary').textContent = `${cur.name} (${stTxt})`;
      if ($('agentMenuLabel')) $('agentMenuLabel').textContent = cur.name;
      if ($('agentMenuDot')) {
        $('agentMenuDot').className = `agent-dot ${agentDotClass(cur)}`;
      }
    }
  }

  // ---------- Brief Editor (with Target Duration & Plain-Korean Audio Mode) ----------
  function isPortrait(aspect) {
    return ['9:16', '4:5'].includes(aspect);
  }

  function durationClock(seconds) {
    const n = Math.round(seconds);
    return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
  }

  function getConfiguredDurationSec() {
    if ($('briefDurationMode').value !== 'custom') return null;
    const m = $('briefTargetMin').valueAsNumber;
    const s = $('briefTargetSec').valueAsNumber;
    return Number.isInteger(m) && m >= 0 && Number.isInteger(s) && s >= 0 && s < 60 && m * 60 + s >= 5
      ? m * 60 + s : NaN;
  }

  function durationText() {
    const sec = getConfiguredDurationSec();
    if (sec === null && state.editorialMode) return '원본에 맞춤';
    if (Number.isNaN(sec)) return '5초 이상으로 입력하세요';
    if (sec === null) return state.audioDurationSec ? `음악 전체 (${formatDurationKo(state.audioDurationSec)})` : '음악 전체';
    if (state.bgmStartSec != null) return `60초 하이라이트 (${durationClock(state.bgmStartSec)}~${durationClock(state.bgmStartSec + 60)})`;
    return `직접 설정 ${formatDurationKo(sec)}`;
  }

  function updateDurationWarnings() {
    const sec = getConfiguredDurationSec();
    const total = state.audioDurationSec || 0;
    const invalid = Number.isNaN(sec);
    $('durationError').hidden = !invalid;
    $('durationError').textContent = $('briefTargetSec').valueAsNumber >= 60
      ? '초는 0부터 59까지 입력하세요' : '5초 이상으로 입력하세요';
    $('btnSaveBrief').disabled = invalid;
    $('durationLabel').textContent = durationText();
    $('pillDuration').textContent = '길이 · ' + durationText();
    $('briefDurationWarning').hidden = !((sec ?? total) > 180);
    const portrait = state.portraitSuggestion && isPortrait(state.aspectRatio) && total > 90;
    $('bgmTrimSuggestion').hidden = sec !== null || state.durationChoiceConfirmed === 'full' || !(portrait || total > 180);
    $('durationMessage').textContent = portrait
      ? `세로 영상은 보통 60초 안팎으로 만들어요. 지금은 배경음악 전체 길이(${formatDurationKo(total)})에 맞춰져 있어요.`
      : `배경음악이 ${formatDurationKo(total)}예요. 60초 하이라이트로 줄일까요?`;
    $('btnApplyBgmHighlight').disabled = !Number.isFinite(state.highlightStartSec);
    const legacy = state.legacyCandidate && total > 60 && sec === 60 && state.bgmStartSec == null && isPortrait(state.aspectRatio);
    $('legacyDuration').hidden = !legacy;
    if (legacy && !state.legacyShown) {
      state.legacyShown = true;
      apiJson('/api/duration/seen', { method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({projectId: state.durationProject}) }).catch(e => toast(e.message, 'err'));
    }
  }

  function syncDurationInputs(sec, start = null) {
    state.bgmStartSec = start;
    state.targetDurationSec = sec;
    $('briefDurationMode').value = sec == null ? 'auto' : 'custom';
    $('briefDurationCustomBox').hidden = sec == null;
    const n = Math.round(sec ?? (state.audioDurationSec || 60));
    $('briefTargetMin').value = String(Math.floor(n / 60));
    $('briefTargetSec').value = String(n % 60);
    updateDurationWarnings();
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
      state.templateId = b.templateId || 'auto';
      if (state.durationProject !== b.projectId) {
        state.editorialReference = state.timeline?.editorial?.templateId || null;
        $('agentPromptInput').value = '';
      }
      selectThemeCard(b.theme || 'warm-retreat');
      state.legacyCandidate = false;
      state.portraitSuggestion = false;
      state.durationChoiceConfirmed = b.durationChoiceConfirmed;
      state.durationProject = b.projectId;
      state.legacyShown = false;
      syncAspectUi((state.timeline?.editorial && state.timeline.aspectRatio) || b.aspectRatio || '16:9');
      state.legacyCandidate = b.legacyDuration && isPortrait(b.aspectRatio) && b.targetDurationSec === 60 && b.bgmStartSec == null;
      syncDurationInputs(b.targetDurationSec ?? null, b.bgmStartSec ?? null);
      syncEditorialReference();
      renderTemplatesTab();
      updateBriefTemplateCard();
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

  async function saveBrief(silent = false) {
    const td = getConfiguredDurationSec();
    if (Number.isNaN(td)) {
      updateDurationWarnings();
      $('briefDurationMode').closest('details').open = true;
      toast($('durationError').textContent, 'err');
      return false;
    }
    state.targetDurationSec = td;
    updateDurationWarnings();
    try {
      await window.studioV3?.flush();
      await apiJson('/api/brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: $('briefTitle').value.trim(),
          mainTitle: $('briefMainTitle').value.trim(),
          subTitle: $('briefSubTitle').value.trim(),
          dateLocation: $('briefDateLocation').value.trim(),
          theme: state.briefTheme,
          templateId: state.templateId || 'auto',
          aspectRatio: state.aspectRatio || '16:9',
          tone: $('briefTone').value.trim(),
          openingText: $('briefOpening').value.trim(),
          endingText: $('briefEnding').value.trim(),
          keyScenes: $('briefKeyScenes').value.trim(),
          audioMode: $('briefAudioMode').value,
          targetDurationSec: td,
          bgmStartSec: state.bgmStartSec ?? null,
          durationChoiceConfirmed: state.durationChoiceConfirmed ?? null,
        }),
      });
      if (state.timeline) await window.studioV3?.refreshSaved();
      if (!silent) {
        toast('기본 정보를 저장했어요');
        loadStatus();
      }
      return true;
    } catch (e) {
      if (!silent) toast(`저장 실패: ${e.message}`, 'err');
      return false;
    }
  }

  function initBrief() {
    document.querySelectorAll('#themePickerGrid .theme-card').forEach((card) => {
      card.addEventListener('click', () => selectThemeCard(card.dataset.theme));
    });

    $('pillDuration').addEventListener('click', () => {
      $('pillBrief').click();
      $('briefDurationMode').closest('details').open = true;
      $('briefDurationMode').focus();
    });
    $('briefDurationMode').addEventListener('change', () => {
      state.legacyCandidate = false;
      syncDurationInputs($('briefDurationMode').value === 'custom' ? Math.round(state.audioDurationSec || 60) : null);
    });
    for (const id of ['briefTargetMin', 'briefTargetSec']) {
      $(id).addEventListener('input', () => {
        state.legacyCandidate = false;
        state.bgmStartSec = null;
        updateDurationWarnings();
      });
    }
    document.querySelectorAll('.dur-preset').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.legacyCandidate = false;
        syncDurationInputs(btn.dataset.sec === 'auto' ? null : Number(btn.dataset.sec));
      });
    });
    const keepFull = async () => {
      state.legacyCandidate = false;
      state.durationChoiceConfirmed = 'full';
      syncDurationInputs(null);
      if (await saveBrief(false)) await loadTimeline();
    };
    $('btnKeepFull').addEventListener('click', keepFull);
    $('btnRestoreFull').addEventListener('click', keepFull);
    $('btnKeepMinute').addEventListener('click', () => {
      state.legacyCandidate = false;
      updateDurationWarnings();
    });
    $('btnApplyBgmHighlight').addEventListener('click', async () => {
      const start = state.highlightStartSec;
      if (!Number.isFinite(start)) return;
      state.legacyCandidate = false;
      syncDurationInputs(60, start);
      if (await saveBrief(true)) {
        toast(`${durationClock(start)}부터 60초 하이라이트로 맞췄어요`);
        await loadTimeline();
      } else toast('하이라이트를 저장하지 못했어요', 'err');
    });

    $('btnSaveBrief').addEventListener('click', () => saveBrief(false));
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
          '<div class="muted-note media-empty-note">사진·영상이 없어요. 파일을 끌어다 놓거나 데모 체험을 열어봐요.</div>';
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
          toast('파일을 삭제했어요');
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
        toast(`${names.length}개 파일을 삭제했어요`);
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
        toast('사진·영상 목록을 비웠어요');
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
      host.innerHTML = '<div class="muted-note">등록된 음악이 없어요. 파일을 올리거나 유튜브에서 가져와요.</div>';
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
              <button type="button" class="bgm-mini-btn bgm-up" data-name="${escapeHtml(f.name)}" title="위로 이동" aria-label="위로 이동" ${!selected || idx === 0 ? 'disabled' : ''}>${icon('chevron-up', 'ic-sm')}</button>
              <button type="button" class="bgm-mini-btn bgm-down" data-name="${escapeHtml(f.name)}" title="아래로 이동" aria-label="아래로 이동" ${!selected || idx === state.bgmPlaylist.length - 1 ? 'disabled' : ''}>${icon('chevron-down', 'ic-sm')}</button>
              <button type="button" class="bgm-mini-btn bgm-play" data-name="${escapeHtml(f.name)}" data-url="${escapeHtml(f.url)}" title="미리듣기" aria-label="미리듣기">${icon('play', 'ic-sm')}</button>
              <button type="button" class="bgm-mini-btn bgm-del" data-name="${escapeHtml(f.name)}" title="삭제" aria-label="삭제">${icon('x', 'ic-sm')}</button>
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
        toast('배경음악을 삭제했어요');
        await loadBgm();
        loadStatus();
      });
    });
  }

  function initYouTubeAndBgm() {
    $('btnApplyBgmPlaylist').addEventListener('click', async () => {
      if (!state.bgmPlaylist.length) {
        toast('사용할 음악을 1곡 이상 선택해요', 'err');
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
        toast(`배경음악 ${state.bgmPlaylist.length}곡 순서와 박자를 반영했어요`);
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
      toast('배경음악 목록을 비웠어요');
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
        toast('추출 도구 설치를 마쳤어요. 유튜브 음악을 가져올 수 있어요');
        await loadBgm();
        loadStatus();
      } catch (e) {
        toast(`yt-dlp 설치 실패: ${e.message}`, 'err');
      } finally {
        btn.disabled = false;
        btn.textContent = '자동 설치';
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
        toast('유튜브 링크를 붙여넣어요', 'err');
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
          $('ytResultsStatus').textContent = '검색 결과가 없어요.';
          return;
        }
        $('ytResultsStatus').textContent = '원하는 영상을 클릭하면 오디오만 배경음악에 추가해요.';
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
                <button type="button" class="btn btn-secondary btn-xs mt-auto">이 음악 선택</button>
              </div>
            </div>
          `
          )
          .join('');

        $('ytResultsGrid').querySelectorAll('.yt-card').forEach((card) => {
          card.addEventListener('click', async () => {
            const url = card.dataset.url;
            $('ytResultsStatus').textContent = '선택한 영상에서 음악을 가져오고 있어요...';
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
        state.highlightStartSec = null;
        state.audioDurationSec = 0;
        updateDurationWarnings();
        box.textContent = '음악을 고르고 순서 적용을 눌러요.';
        return;
      }
      const d = res.data;
      const sections = Array.isArray(d.sections) ? d.sections : [];
      const tracks = Array.isArray(d.tracks) ? d.tracks : [];
      const total = d.durationSec || 1;
      state.highlightStartSec = res.highlightStartSec;
      state.audioDurationSec = d.durationSec || 0;
      updateDurationWarnings();
      const secHtml = sections.length
        ? `<div class="section-bar">${sections
            .map((sec, idx) => {
              const sStart = sec.startSec ?? 0;
              const sEnd = sec.endSec ?? total;
              const pct = Math.max(6, ((sEnd - sStart) / total) * 100);
              return `<div class="section-seg sec-seg-${idx % 6}" style="width:${pct.toFixed(1)}%" title="${escapeHtml(sec.label || '')}">${escapeHtml(sec.label || '')}</div>`;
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
  // The output directory is shared across projects. Only the timeline itself
  // identifies its final AI export. A draft is tied to this specific request.
  function chooseOutput(files, timeline, previous, completed) {
    if (completed?.action === 'render-still') {
      const still = files.find(f => f.name === 'still_preview.png');
      if (still) return still;
    }
    if (timeline?.editorial) {
      if (completed?.action === 'render-draft') {
        const draft = files.find(f => /^AI-Recap-preview-\d+\.mp4$/i.test(f.name) && !completed.priorFiles.has(f.name));
        if (draft) return draft;
      }
      return files.find(f => f.kind === 'video' && f.name === timeline.editorial.outputName);
    }
    const manual = files.filter(f => !/^AI-Recap-/i.test(f.name));
    return manual.find(f => f.name === previous) || manual.find(f => f.kind === 'video') || manual[0];
  }

  async function restorePreview() {
    state.editorialReference = state.timeline?.editorial?.templateId || null;
    if (state.timeline?.aspectRatio) syncAspectUi(state.timeline.aspectRatio);
    syncEditorialReference();
    updateBriefTemplateCard();
    renderTemplatesTab();
    await loadOutputs();
  }

  async function loadOutputs(forceReload = false, completed = null) {
    const token = state.outputsRequest = Symbol('outputs');
    try {
      const res = await apiJson('/api/outputs');
      if (token !== state.outputsRequest) return;
      state.outputs = (res.files || []).filter(f => !f.name.startsWith('.editorial-pending-'));
      const sel = $('outputSelect');
      const request = completed?.project === state.activeProjectId ? completed : null;
      const target = chooseOutput(state.outputs, state.timeline, forceReload ? '' : sel.value, request);
      sel.innerHTML = (target ? '' : '<option value="" disabled>현재 버전의 출력 없음</option>') + state.outputs
        .map(
          (f) =>
            `<option value="${escapeHtml(f.name)}">${f.kind === 'video' ? '영상' : '사진'} · ${escapeHtml(f.name)} (${formatBytes(f.sizeBytes)})</option>`
        )
        .join('');

      sel.value = target?.name || '';
      displayOutput(target, forceReload, request);
    } catch (e) {
      if (token !== state.outputsRequest) return;
      state.outputs = [];
      $('outputSelect').innerHTML = '';
      displayOutput();
      toast('출력 목록을 열지 못했어요. 출력 폴더를 확인하고 다시 열어 주세요.', 'err');
      console.error('outputs err', e);
    }
  }

  function displayOutput(fileObj, forceReload = false, request = null) {
    $('previewToolbar').hidden = !state.outputs.length && !state.timeline?.editorial;
    $('previewEmptyState').hidden = !!fileObj;
    $('videoPlayerWrap').hidden = !fileObj;
    $('outputInfo').textContent = fileObj ? formatBytes(fileObj.sizeBytes) : '';
    window.studioV3?.setPreview(fileObj, request);
    const videoEl = $('mainVideoPlayer');
    const imgEl = $('mainStillViewer');
    if (!fileObj) {
      videoEl.pause();
      videoEl.removeAttribute('src');
      delete videoEl.dataset.src;
      delete videoEl.dataset.size;
      videoEl.load();
      imgEl.removeAttribute('src');
      document.querySelector('#previewEmptyState .hero-empty-msg').textContent = state.timeline?.editorial
        ? '현재 버전의 MP4가 출력 폴더에 없습니다. 폴더를 확인하거나 다시 내보내세요.'
        : '소재를 추가하면 여기에 미리보기가 표시돼요';
      return;
    }
    if (fileObj.kind === 'video') {
      imgEl.hidden = true;
      videoEl.hidden = false;
      const sizeKey = `${fileObj.sizeBytes || 0}_${fileObj.modifiedMs || 0}`;
      if (forceReload || videoEl.dataset.src !== fileObj.url || videoEl.dataset.size !== sizeKey) {
        videoEl.src = `${fileObj.url}?v=${encodeURIComponent(sizeKey)}_${Date.now()}`;
        videoEl.dataset.src = fileObj.url;
        videoEl.dataset.size = sizeKey;
        try {
          videoEl.load();
        } catch {
          // ignore
        }
      }
    } else {
      videoEl.pause();
      videoEl.hidden = true;
      imgEl.hidden = false;
      imgEl.src = `${fileObj.url}?t=${Date.now()}`;
    }
  }

  function initOutputStorageBar() {
    const btnPick = $('btnPickOutputFolder');
    const overlay = $('folderPickerOverlay');
    const btnFocus = $('btnFocusFolderDialog');

    if (btnFocus) {
      btnFocus.addEventListener('click', async () => {
        try {
          const res = await apiJson('/api/pick-folder/focus', { method: 'POST' });
          if (!res.focused) {
            toast('열린 폴더 선택 창을 찾지 못했어요. 작업 표시줄도 함께 확인해 주세요');
          }
        } catch {
          // ignore focus retry errors
        }
      });
    }

    btnPick.addEventListener('click', async () => {
      if (state.folderPickerOpen) {
        try {
          await apiJson('/api/pick-folder/focus', { method: 'POST' });
        } catch {
          // ignore
        }
        return;
      }
      state.folderPickerOpen = true;
      btnPick.disabled = true;
      if (overlay) overlay.hidden = false;
      try {
        const res = await apiJson('/api/pick-folder', { method: 'POST' });
        if (res.ok && res.path) {
          $('outputDirInput').value = res.path;
          await saveOutputSettings();
        } else if (res.busy) {
          toast('이미 폴더 선택 창이 열려 있어요. 열린 창에서 선택해 주세요');
        } else if (res.unsupported) {
          toast('저장 위치 입력칸에 폴더 경로를 적고 저장을 눌러요');
          $('outputDirInput').focus();
        }
        // res.cancelled 인 경우 아무 토스트 없이 조용히 닫음
      } catch (e) {
        toast(`폴더 선택 실패: ${e.message}`, 'err');
      } finally {
        state.folderPickerOpen = false;
        btnPick.disabled = false;
        if (overlay) overlay.hidden = true;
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
        toast('저장 위치와 파일 이름을 저장했어요');
        await loadOutputs(true);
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
    if (scene.type === 'custom' && (Array.isArray(scene.customConfig?.slots) || Array.isArray(scene.photos))) {
      if (!Array.isArray(scene.photos)) scene.photos = [];
      return scene.photos;
    }
    if (
      scene.type === 'postcard' ||
      scene.type === 'polaroid-stack' ||
      scene.type === 'film-strip' ||
      scene.type === 'magazine-grid' ||
      scene.type === 'collage-grid'
    ) {
      if (!Array.isArray(scene.photos)) scene.photos = [];
      return scene.photos;
    }
    return null;
  }

  function getActiveMediaItem(scene, idx) {
    if (scene.type === 'single' || scene.type === 'kinetic-title' || scene.type === 'full-bleed') {
      return scene.media || null;
    }
    if (scene.type === 'custom') {
      if ((Array.isArray(scene.customConfig?.slots) && scene.customConfig.slots.length > 0) || (Array.isArray(scene.photos) && scene.photos.length > 0)) {
        if (!Array.isArray(scene.photos)) scene.photos = [];
        return scene.photos[idx] || scene.photos[0] || scene.media || null;
      }
      if (scene.media) return scene.media;
      return null;
    }
    if (scene.type === 'split') return idx === 1 ? scene.rightMedia || null : scene.leftMedia || null;
    if (scene.type === 'cutout-hero') return scene.bgMedia || null;
    const arr = getScenePhotosArray(scene);
    return arr && arr[idx] ? arr[idx] : arr && arr[0] ? arr[0] : (scene.media || null);
  }

  function assignMediaToSceneSlot(scene, slotIdx, src, kind, fx, fy) {
    if (!scene || !src) return;
    const targetKind = kind || 'image';
    if (scene.editorial && scene.type === 'single' && src !== scene.media?.src) {
      const copy = state.timeline.scenes.find(s => s.media?.src === src)?.media;
      scene.media = { src, kind: targetKind, focusX: fx ?? 0.5, focusY: fy ?? 0.5, fit: 'cover',
        originalName: copy?.originalName, sourceDurationSec: copy?.sourceDurationSec };
      if (targetKind === 'video') {
        Object.assign(scene.media, { startFromSec: 0, volume: 1, duckBgm: true });
        if (copy?.sourceDurationSec) {
          const fps = state.timeline.fps || 30;
          scene.durationSec = Math.min(scene.durationSec, Math.floor(copy.sourceDurationSec * fps) / fps);
        }
      } else scene.media.kenBurns = 'none';
      // Timed quotations only apply to the source in which they were heard.
      if (scene.caption?.endSec != null) delete scene.caption;
      return;
    }
    if (scene.type === 'split') {
      const key = slotIdx === 1 ? 'rightMedia' : 'leftMedia';
      if (!scene[key]) scene[key] = { src, kind: targetKind, focusX: 0.5, focusY: 0.5 };
      scene[key].src = src;
      scene[key].kind = targetKind;
      if (fx != null && Number.isFinite(fx)) scene[key].focusX = fx;
      if (fy != null && Number.isFinite(fy)) scene[key].focusY = fy;
      return;
    }
    if (scene.type === 'cutout-hero') {
      if (!scene.bgMedia) scene.bgMedia = { src, kind: targetKind, focusX: 0.5, focusY: 0.5 };
      scene.bgMedia.src = src;
      scene.bgMedia.kind = targetKind;
      if (fx != null && Number.isFinite(fx)) scene.bgMedia.focusX = fx;
      if (fy != null && Number.isFinite(fy)) scene.bgMedia.focusY = fy;
      return;
    }
    const arr = getScenePhotosArray(scene);
    if (arr) {
      while (arr.length <= slotIdx) {
        arr.push({ src, kind: targetKind, focusX: 0.5, focusY: 0.5, kenBurns: 'none' });
      }
      arr[slotIdx].src = src;
      arr[slotIdx].kind = targetKind;
      if (fx != null && Number.isFinite(fx)) arr[slotIdx].focusX = fx;
      if (fy != null && Number.isFinite(fy)) arr[slotIdx].focusY = fy;
      return;
    }
    if (!scene.media) scene.media = { src, kind: targetKind, focusX: 0.5, focusY: 0.5 };
    scene.media.src = src;
    scene.media.kind = targetKind;
    if (fx != null && Number.isFinite(fx)) scene.media.focusX = fx;
    if (fy != null && Number.isFinite(fy)) scene.media.focusY = fy;
  }

  function renderMediaImgOrVidHtml(item, extraStyle = '', applyOffset = false) {
    if (!item || !item.src) {
      return '<div class="st-empty-media">사진 없음</div>';
    }
    const url = mediaSrcToPreviewUrl(item.src);
    const fx = Math.round((item.focusX ?? 0.5) * 100);
    const fy = Math.round((item.focusY ?? 0.5) * 100);
    let offsetCss = '';
    if (applyOffset) {
      const ox = Number(item.offsetX) || 0;
      const oy = Number(item.offsetY) || 0;
      const sc = Number(item.cardScale ?? 1) || 1;
      if (ox !== 0 || oy !== 0 || sc !== 1) {
        offsetCss = `transform:translate(${ox}px,${oy}px) scale(${sc});transform-origin:center center;`;
      }
    }
    const posStyle = `width:100%;height:100%;object-fit:cover;object-position:${fx}% ${fy}%;display:block;${offsetCss}${extraStyle}`;
    if (item.kind === 'video') {
      return `<video src="${escapeHtml(url)}#t=${Number(item.startFromSec || 0)}" muted playsinline preload="metadata" draggable="false" style="${posStyle}"></video>`;
    }
    return `<img src="${escapeHtml(url)}" alt="" draggable="false" style="${posStyle}" />`;
  }

  function renderSceneCanvas() {
    const stage = $('sceneStage1080');
    const tl = state.timeline;
    const { w: tlW, h: tlH } = getTimelineDims();
    const isPortrait = tlH > tlW;
    const isSquare = Math.abs(tlW - tlH) < Math.min(tlW, tlH) * 0.12;

    if (!tl || !Array.isArray(tl.scenes) || !tl.scenes.length) {
      stage.innerHTML = `<div class="st-empty-stage" style="width:${tlW}px;height:${tlH}px;">아직 장면 구성이 없어요.</div>`;
      updateCanvasScale();
      return;
    }

    if (state.selectedSceneIdx >= tl.scenes.length) state.selectedSceneIdx = tl.scenes.length - 1;
    if (state.selectedSceneIdx < 0) state.selectedSceneIdx = 0;

    const scene = tl.scenes[state.selectedSceneIdx];
    const basePalette = THEME_PALETTES[tl.theme] || THEME_PALETTES['warm-retreat'];
    const palette =
      tl.customPalette && typeof tl.customPalette === 'object' ? { ...basePalette, ...tl.customPalette } : basePalette;
    const { titleCss, capCss, titleItalicOk } = resolveEffectiveSceneFonts(tl, scene);
    const isSpread = (scene.photoLayout ?? 'spread') !== 'overlap';
    let bodyHtml = '';

    if (scene.type === 'single' || scene.type === 'full-bleed') {
      bodyHtml = `
        <div class="canvas-photo-slot st-abs-full ${state.selectedPhotoIdx === 0 ? 'active-photo' : ''}" data-photo-idx="0" data-drag-mode="media">
          ${renderMediaImgOrVidHtml(scene.media, '', true)}
        </div>
      `;
    } else if (scene.type === 'split') {
      const isDiag = (scene.splitDirection ?? 'diagonal') !== 'vertical';
      const paneW = isPortrait ? '100%' : isDiag ? '54.5%' : '50%';
      const paneH = isPortrait ? (isDiag ? '54.5%' : '50%') : '100%';
      const lClip = isPortrait
        ? isDiag ? 'clip-path:polygon(0 0,100% 0,100% 84%,0 100%);' : ''
        : isDiag ? 'clip-path:polygon(0 0,100% 0,83.5% 100%,0 100%);' : '';
      const rClip = isPortrait
        ? isDiag ? 'clip-path:polygon(0 16%,100% 0,100% 100%,0 100%);' : ''
        : isDiag ? 'clip-path:polygon(16.5% 0,100% 0,100% 100%,0 100%);' : '';
      bodyHtml = `
        <div class="st-fill st-bg-crm">
          <div class="canvas-photo-slot st-split-pane ${state.selectedPhotoIdx === 0 ? 'active-photo' : ''}" data-photo-idx="0" data-drag-mode="media" style="left:0;top:0;width:${paneW};height:${paneH};${lClip}">
            ${renderMediaImgOrVidHtml(scene.leftMedia, '', true)}
          </div>
          <div class="canvas-photo-slot st-split-pane ${state.selectedPhotoIdx === 1 ? 'active-photo' : ''}" data-photo-idx="1" data-drag-mode="media" style="right:0;bottom:0;width:${paneW};height:${paneH};${rClip}">
            ${renderMediaImgOrVidHtml(scene.rightMedia, '', true)}
          </div>
          ${
            isPortrait
              ? `<svg viewBox="0 0 1080 1920" class="st-split-svg"><line x1="0" y1="${isDiag ? 1046 : 960}" x2="1080" y2="${isDiag ? 874 : 960}" stroke="#FFFFFF" stroke-width="10"/></svg>`
              : `<svg viewBox="0 0 1920 1080" class="st-split-svg"><line x1="${isDiag ? 1046 : 960}" y1="0" x2="${isDiag ? 874 : 960}" y2="1080" stroke="#FFFFFF" stroke-width="10"/></svg>`
          }
          <div class="canvas-clickable-text st-split-label st-split-l" data-edit-field="splitLabels">
            ${escapeHtml(scene.leftLabel || '왼쪽 문구 (클릭 수정)')}
          </div>
          <div class="canvas-clickable-text st-split-label st-split-r" data-edit-field="splitLabels">
            ${escapeHtml(scene.rightLabel || '오른쪽 문구 (클릭 수정)')}
          </div>
        </div>
      `;
    } else if (scene.type === 'postcard') {
      const photos = (scene.photos || []).slice(0, 3);
      const layouts = isPortrait
        ? photos.length === 1
          ? [{ top: 540, left: 86, width: tlW - 228, height: tlH - 740, rot: -1.0 }]
          : photos.length === 2
            ? [
                { top: 470, left: 86, width: tlW - 228, height: Math.round((tlH - 690) / 2), rot: -1.2 },
                { top: Math.round(470 + (tlH - 690) / 2 + 28), left: 86, width: tlW - 228, height: Math.round((tlH - 690) / 2), rot: 1.2 },
              ]
            : [
                { top: 470, left: 76, width: Math.round((tlW - 228) * 0.49), height: Math.round((tlH - 700) * 0.46), rot: -1.6 },
                { top: 470, left: Math.round(76 + (tlW - 228) * 0.51), width: Math.round((tlW - 228) * 0.49), height: Math.round((tlH - 700) * 0.46), rot: 1.6 },
                { top: Math.round(470 + (tlH - 700) * 0.49), left: 86, width: tlW - 228, height: Math.round((tlH - 700) * 0.48), rot: -0.7 },
              ]
        : isSquare
          ? photos.length === 1
            ? [{ top: 320, left: 120, width: tlW - 296, height: tlH - 430, rot: -1.0 }]
            : [
                { top: 330, left: 80, width: Math.round((tlW - 240) / 2), height: 420, rot: -1.4 },
                { top: 330, left: Math.round(80 + (tlW - 240) / 2 + 24), width: Math.round((tlW - 240) / 2), height: 420, rot: 1.4 },
                { top: 775, left: 160, width: tlW - 380, height: 220, rot: -0.6 },
              ]
          : isSpread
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
            <div class="canvas-photo-slot st-card-paper ${state.selectedPhotoIdx === idx ? 'active-photo' : ''}" data-photo-idx="${idx}" data-drag-mode="card" data-base-left="${l.left}" data-base-top="${l.top}"
                 style="left:${lp}px;top:${tp}px;width:${l.width}px;height:${l.height}px;transform:rotate(${rot}deg) scale(${sc});z-index:${10 + idx};">
              <div class="st-card-photo-well">${renderMediaImgOrVidHtml(p)}</div>
              ${p.label ? `<div class="st-card-label">${escapeHtml(p.label)}</div>` : ''}
            </div>
          `;
        })
        .join('');

      bodyHtml = `
        <div class="st-postcard-frame">
          <svg class="st-svg-bg" viewBox="0 0 ${tlW} ${tlH}" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <pattern id="stAirmailPat" width="88" height="88" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
                <rect x="0" y="0" width="24" height="88" fill="${escapeHtml(sa)}"/>
                <rect x="24" y="0" width="20" height="88" fill="${escapeHtml(palette.cream)}"/>
                <rect x="44" y="0" width="24" height="88" fill="${escapeHtml(sb)}"/>
                <rect x="68" y="0" width="20" height="88" fill="${escapeHtml(palette.cream)}"/>
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#stAirmailPat)"/>
          </svg>
          <div class="st-postcard-inner">
            <div class="canvas-clickable-text st-location-box" data-edit-field="location" style="width:${isPortrait || isSquare ? tlW - 160 : 580}px;">
              <div class="st-location-title">
                ${escapeHtml(scene.locationTitle || 'Memories')}
              </div>
              <div class="st-location-sub">
                ${escapeHtml(scene.locationSubtitle || '부제 클릭하여 수정')}
              </div>
            </div>
            ${cardsHtml}
          </div>
        </div>
      `;
    } else if (scene.type === 'polaroid-stack') {
      const photos = (scene.photos || []).slice(0, 3);
      const cards = isPortrait
        ? photos.length === 1
          ? [{ left: 90, top: Math.round(tlH * 0.17), w: tlW - 180, h: Math.round(tlH * 0.56), rot: -0.8, z: 20 }]
          : photos.length === 2
            ? [
                { left: 85, top: 120, w: tlW - 170, h: Math.round((tlH - 320) * 0.48), rot: -1.6, z: 14 },
                { left: 85, top: Math.round(145 + (tlH - 320) * 0.5), w: tlW - 170, h: Math.round((tlH - 320) * 0.48), rot: 1.6, z: 16 },
              ]
            : [
                { left: 74, top: 110, w: Math.round((tlW - 172) * 0.49), h: Math.round((tlH - 360) * 0.45), rot: -1.8, z: 14 },
                { left: Math.round(74 + (tlW - 172) * 0.51), top: 110, w: Math.round((tlW - 172) * 0.49), h: Math.round((tlH - 360) * 0.45), rot: 1.8, z: 16 },
                { left: 100, top: Math.round(135 + (tlH - 360) * 0.47), w: tlW - 200, h: Math.round((tlH - 360) * 0.51), rot: -0.4, z: 20 },
              ]
        : isSquare
          ? photos.length === 1
            ? [{ left: 140, top: 120, w: tlW - 280, h: tlH - 260, rot: -0.8, z: 20 }]
            : [
                { left: 65, top: 140, w: 460, h: 410, rot: -1.8, z: 14 },
                { left: 555, top: 140, w: 460, h: 410, rot: 1.8, z: 16 },
                { left: 260, top: 575, w: 560, h: 420, rot: -0.4, z: 20 },
              ]
          : isSpread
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
        <div class="st-fill st-bg-nvy">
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
                <div class="canvas-photo-slot st-polaroid-card ${isHero ? 'st-polaroid-hero' : ''} ${state.selectedPhotoIdx === idx ? 'active-photo' : ''}" data-photo-idx="${idx}" data-drag-mode="card" data-base-left="${s.left}" data-base-top="${s.top}"
                     style="left:${lp}px;top:${tp}px;width:${s.w}px;height:${s.h}px;transform:rotate(${rot}deg) scale(${sc});z-index:${s.z};">
                  <div class="st-polaroid-well">${renderMediaImgOrVidHtml(p)}</div>
                  <div ${isHero ? 'class="canvas-clickable-text st-polaroid-cap"' : 'class="st-polaroid-cap"'}${isHero ? ' data-edit-field="stackCaption"' : ''}>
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
        <div class="st-fill st-bg-cutout">
          ${scene.bgMedia ? `<div class="canvas-photo-slot st-abs-full st-cutout-blur ${state.selectedPhotoIdx === 0 ? 'active-photo' : ''}" data-photo-idx="0" data-drag-mode="media">${renderMediaImgOrVidHtml(scene.bgMedia, '', true)}</div>` : ''}
          <div class="st-cutout-orb"></div>
          ${cutUrl ? `<img src="${escapeHtml(cutUrl)}" draggable="false" class="st-cutout-img" />` : ''}
          <div class="canvas-clickable-text st-hero-word" data-edit-field="heroWord">
            ${escapeHtml(scene.heroWord || 'Moments')}
          </div>
        </div>
      `;
    } else if (scene.type === 'notebook-outro') {
      const photos = (scene.outroPhotos || scene.photos || []).slice(0, 3);
      const slots = isPortrait
        ? photos.length === 1
          ? [{ left: 95, top: 130, w: tlW - 190, h: Math.round(tlH * 0.38), rot: -1.2, z: 15 }]
          : photos.length === 2
            ? [
                { left: 85, top: 110, w: Math.round((tlW - 195) * 0.5), h: Math.round(tlH * 0.36), rot: -1.6, z: 12 },
                { left: Math.round(85 + (tlW - 195) * 0.52), top: 140, w: Math.round((tlW - 195) * 0.5), h: Math.round(tlH * 0.36), rot: 1.5, z: 15 },
              ]
            : [
                { left: 74, top: 96, w: Math.round((tlW - 170) * 0.49), h: Math.round(tlH * 0.21), rot: -1.8, z: 12 },
                { left: Math.round(74 + (tlW - 170) * 0.51), top: 108, w: Math.round((tlW - 170) * 0.49), h: Math.round(tlH * 0.21), rot: 1.6, z: 13 },
                { left: 110, top: Math.round(122 + tlH * 0.22), w: tlW - 220, h: Math.round(tlH * 0.21), rot: -0.6, z: 16 },
              ]
        : isSquare
          ? photos.length === 1
            ? [{ left: 100, top: 80, w: tlW - 200, h: 450, rot: -1.2, z: 15 }]
            : [
                { left: 70, top: 70, w: 450, h: 400, rot: -1.8, z: 12 },
                { left: 560, top: 90, w: 450, h: 400, rot: 1.6, z: 14 },
                { left: 310, top: 320, w: 460, h: 360, rot: -0.8, z: 16 },
              ]
          : isSpread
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
      const closing = (scene.closingLines || ['함께여서 빛났던 시간', '기억이 오래 남길 바랍니다']).map((l) => `<div>${escapeHtml(l)}</div>`).join('');

      bodyHtml = `
        <div class="st-fill st-bg-crm">
          <svg class="st-svg-bg" viewBox="0 0 ${tlW} ${tlH}" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <pattern id="stNotebookPat" width="49" height="49" patternUnits="userSpaceOnUse">
                <line x1="0" y1="48" x2="49" y2="48" stroke="rgba(110,134,178,0.22)" stroke-width="2"/>
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#stNotebookPat)"/>
          </svg>
          <div class="st-notebook-margin"></div>
          ${photos
            .map((p, idx) => {
              const s = slots[idx] || slots[0];
              const lp = s.left + (p.offsetX ?? 0);
              const tp = s.top + (p.offsetY ?? 0);
              const rot = p.rotationDeg ?? s.rot;
              const sc = p.cardScale ?? 1;
              return `
                <div class="canvas-photo-slot st-notebook-card ${state.selectedPhotoIdx === idx ? 'active-photo' : ''}" data-photo-idx="${idx}" data-drag-mode="card" data-base-left="${s.left}" data-base-top="${s.top}"
                     style="left:${lp}px;top:${tp}px;width:${s.w}px;height:${s.h}px;transform:rotate(${rot}deg) scale(${sc});z-index:${s.z};">
                  <div class="st-card-photo-well">${renderMediaImgOrVidHtml(p)}</div>
                  ${p.label ? `<div class="st-notebook-card-label">${escapeHtml(p.label)}</div>` : ''}
                </div>
              `;
            })
            .join('')}
          <div class="canvas-clickable-text st-closing-box" data-edit-field="closing" style="top:${isPortrait ? Math.round(tlH * 0.56) : isSquare ? 690 : 310}px;width:${isPortrait || isSquare ? tlW - 168 : 780}px;">
            <div class="st-closing-lines">${closing}</div>
            <div class="st-closing-rule"></div>
            <div class="st-closing-sig">${escapeHtml(scene.signature || '서명 클릭 수정')}</div>
          </div>
        </div>
      `;
    } else if (scene.type === 'film-strip') {
      const photos = (scene.photos && scene.photos.length ? scene.photos : scene.media ? [scene.media] : []).slice(0, 2);
      bodyHtml = `
        <div class="st-fill st-film-bg">
          <svg class="st-svg-bg st-film-rails-svg" viewBox="0 0 ${tlW} ${tlH}" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <pattern id="stFilmRailPat" width="84" height="84" patternUnits="userSpaceOnUse">
                <rect x="8" y="12" width="38" height="22" rx="4" fill="rgba(255,255,255,0.18)"/>
              </pattern>
            </defs>
            <rect x="16" y="16" width="${tlW - 32}" height="52" fill="url(#stFilmRailPat)"/>
            <rect x="16" y="${tlH - 68}" width="${tlW - 32}" height="52" fill="url(#stFilmRailPat)"/>
          </svg>
          <div class="st-film-slots">
            ${photos
              .map(
                (p, idx) => `
              <div class="canvas-photo-slot st-film-frame ${state.selectedPhotoIdx === idx ? 'active-photo' : ''}" data-photo-idx="${idx}" data-drag-mode="media">
                ${renderMediaImgOrVidHtml(p, '', true)}
              </div>
            `
              )
              .join('')}
          </div>
          <div class="st-film-meta">
            <span>${escapeHtml(scene.dateStamp || '35MM · KODAK PORTRA')}</span>
            <span class="st-film-rec">REC ● FILM</span>
          </div>
          ${
            scene.locationTitle
              ? `<div class="st-film-title">${escapeHtml(scene.locationTitle)}</div>`
              : ''
          }
        </div>
      `;
    } else if (scene.type === 'magazine-grid') {
      const photos = (scene.photos && scene.photos.length ? scene.photos : scene.media ? [scene.media] : []).slice(0, 3);
      const cols = isPortrait ? (photos.length >= 2 ? '1fr 1fr' : '1fr') : photos.length === 1 ? '1fr' : photos.length === 2 ? '1.3fr 1fr' : '1.35fr 1fr 1fr';
      bodyHtml = `
        <div class="st-fill st-mag-wrap">
          <div class="st-mag-header">
            <span>${escapeHtml(scene.issueLabel || 'TRAVEL EDITION')}</span>
            <span>${escapeHtml(scene.kickerText || 'CURATED')}</span>
          </div>
          <div class="st-mag-headline">${escapeHtml(scene.bigHeadline || scene.locationTitle || 'EDITORIAL ISSUE')}</div>
          <div class="st-mag-grid" style="grid-template-columns:${cols};">
            ${photos
              .map(
                (p, idx) => `
              <div class="canvas-photo-slot st-mag-card ${state.selectedPhotoIdx === idx ? 'active-photo' : ''}" data-photo-idx="${idx}" data-drag-mode="media">
                ${renderMediaImgOrVidHtml(p, '', true)}
                <div class="st-mag-num">0${idx + 1}</div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      `;
    } else if (scene.type === 'kinetic-title') {
      const m = scene.media || (scene.photos && scene.photos[0]);
      bodyHtml = `
        <div class="st-fill st-bg-nvy">
          ${m ? `<div class="canvas-photo-slot st-abs-full active-photo" data-photo-idx="0" data-drag-mode="media">${renderMediaImgOrVidHtml(m, '', true)}</div>` : ''}
          <div class="st-kinetic-scrim"></div>
          <div class="st-kinetic-body">
            <div class="st-kinetic-kicker">${escapeHtml(scene.kickerText || scene.dateStamp || 'HIGHLIGHT REEL')}</div>
            <div class="st-kinetic-headline">${escapeHtml(scene.bigHeadline || scene.locationTitle || 'ON THE MOVE')}</div>
            ${scene.subHeadline ? `<div class="st-kinetic-sub">${escapeHtml(scene.subHeadline)}</div>` : ''}
          </div>
        </div>
      `;
    } else if (scene.type === 'collage-grid') {
      const photos = (scene.photos && scene.photos.length ? scene.photos : scene.media ? [scene.media] : []).slice(0, 4);
      const cols = photos.length === 1 ? '1fr' : photos.length === 2 && isPortrait ? '1fr' : '1fr 1fr';
      const rows = photos.length <= 2 && !isPortrait ? '1fr' : '1fr 1fr';
      bodyHtml = `
        <div class="st-fill st-collage-wrap">
          <div class="st-collage-head">
            <div class="st-collage-title">${escapeHtml(scene.locationTitle || scene.bigHeadline || 'MEMORY COLLAGE')}</div>
            ${scene.dateStamp ? `<div class="st-collage-stamp">${escapeHtml(scene.dateStamp)}</div>` : ''}
          </div>
          <div class="st-collage-grid" style="grid-template-columns:${cols};grid-template-rows:${rows};">
            ${photos
              .map(
                (p, idx) => `
              <div class="canvas-photo-slot st-collage-card ${state.selectedPhotoIdx === idx ? 'active-photo' : ''}" data-photo-idx="${idx}" data-drag-mode="media">
                <div class="st-collage-photo">${renderMediaImgOrVidHtml(p, '', true)}</div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      `;
    } else if (scene.type === 'custom') {
      const cfg = scene.customConfig || {};
      const slots = Array.isArray(cfg.slots) ? cfg.slots : [];
      if (slots.length > 0) {
        const bgMode = cfg.background || 'navy';
        const bgCls =
          bgMode === 'cream'
            ? 'st-bg-crm'
            : bgMode === 'dark-film'
              ? 'st-bg-dark-film'
              : bgMode === 'gradient'
                ? 'st-bg-pri'
                : 'st-bg-nvy';
        const mediaPool = Array.isArray(scene.photos) && scene.photos.length ? scene.photos : scene.media ? [scene.media] : [];
        const padBase = Math.round(Math.min(tlW, tlH) * 0.015);
        const slotsHtml = slots
          .map((sl, i) => {
            const m = mediaPool[i] || null;
            const ox = Number(m?.offsetX) || 0;
            const oy = Number(m?.offsetY) || 0;
            const sc = Number(m?.cardScale ?? 1) || 1;
            const rot = Number(m?.rotationDeg ?? sl.rot ?? 0);
            const baseLeft = Math.round((Number(sl.x || 0) / 100) * tlW);
            const baseTop = Math.round((Number(sl.y || 0) / 100) * tlH);
            const wPx = Math.round((Number(sl.w || 35) / 100) * tlW);
            const hPx = Math.round((Number(sl.h || 35) / 100) * tlH);
            const frameKind = sl.frame || cfg.frameStyle || 'card';
            const frameCls = ['card', 'polaroid', 'film', 'circle', 'clean'].includes(frameKind) ? `st-cslot-${frameKind}` : 'st-cslot-card';
            const padStyle =
              frameKind === 'polaroid'
                ? `padding:${padBase}px ${padBase}px ${Math.round(padBase * 2.8)}px ${padBase}px;`
                : frameKind === 'film'
                  ? `padding:${Math.round(padBase * 1.1)}px;`
                  : '';
            return `
              <div class="canvas-photo-slot st-cslot ${frameCls} ${state.selectedPhotoIdx === i ? 'active-photo' : ''}" data-photo-idx="${i}" data-drag-mode="card" data-base-left="${baseLeft}" data-base-top="${baseTop}" style="left:${baseLeft + ox}px;top:${baseTop + oy}px;width:${wPx}px;height:${hPx}px;transform:scale(${sc}) rotate(${rot}deg);z-index:${10 + i};${padStyle}">
                <div class="st-cslot-inner">${renderMediaImgOrVidHtml(m, '', false)}</div>
              </div>
            `;
          })
          .join('');
        bodyHtml = `
          <div class="st-fill ${bgCls}">
            ${slotsHtml}
          </div>
        `;
      } else {
        const heroMedia = scene.media || (Array.isArray(scene.photos) && scene.photos[0]) || null;
        const assets = Array.isArray(scene.customAssets) ? scene.customAssets : [];
        const assetsHtml = assets.length
          ? `<div class="st-custom-assets">
               ${assets
                 .slice(0, 3)
                 .map((a) => `<img src="${escapeHtml(mediaSrcToPreviewUrl(a))}" alt="" class="st-custom-asset-img" />`)
                 .join('')}
             </div>`
          : '';
        bodyHtml = `
          <div class="st-fill st-bg-nvy">
            <div class="canvas-photo-slot st-abs-full ${state.selectedPhotoIdx === 0 ? 'active-photo' : ''}" data-photo-idx="0" data-drag-mode="media">
              ${heroMedia ? renderMediaImgOrVidHtml(heroMedia, '', true) : '<div class="st-custom-fallback-bg"></div>'}
            </div>
            <div class="st-custom-scrim"></div>
            <div class="st-custom-pill">
              맞춤 장면 · ${escapeHtml(scene.customComponent || 'default')}
            </div>
            ${assetsHtml}
          </div>
        `;
      }
    } else {
      const m = scene.media || (scene.photos && scene.photos[0]) || null;
      bodyHtml = `
        <div class="canvas-photo-slot st-abs-full ${state.selectedPhotoIdx === 0 ? 'active-photo' : ''}" data-photo-idx="0" data-drag-mode="media">
          ${renderMediaImgOrVidHtml(m, '', true)}
        </div>
      `;
    }

    const frameStyle = scene.outerFrame || 'none';

    const titleOx = Number(scene.titleOverlay?.offsetX) || 0;
    const titleOy = Number(scene.titleOverlay?.offsetY) || 0;
    const titlePos = scene.titleOverlay?.position || 'center';
    const buildTitleTransformCss = (p, ox, oy) => {
      if (p === 'top-right') return `translate(${ox}px, ${oy}px)`;
      if (p === 'center-top') return `translate(calc(-50% + ${ox}px), ${oy}px)`;
      return `translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px))`;
    };
    const titleAnchorCss =
      titlePos === 'top-right'
        ? `top:28%;right:11%;transform:${buildTitleTransformCss(titlePos, titleOx, titleOy)};`
        : titlePos === 'center-top'
          ? `top:16%;left:50%;transform:${buildTitleTransformCss(titlePos, titleOx, titleOy)};text-align:center;`
          : `top:48%;left:50%;transform:${buildTitleTransformCss(titlePos, titleOx, titleOy)};text-align:center;`;

    const titleHtml = scene.titleOverlay
      ? `
        <div class="canvas-clickable-text st-title-box" data-edit-field="title" data-draggable-text="title" style="${titleAnchorCss}">
          <div class="st-title-main">${escapeHtml(scene.titleOverlay.title || '')}</div>
          ${scene.titleOverlay.subtitle ? `<div class="st-title-sub">${escapeHtml(scene.titleOverlay.subtitle)}</div>` : ''}
        </div>
      `
      : '';

    const capOx = Number(scene.caption?.offsetX) || 0;
    const capOy = Number(scene.caption?.offsetY) || 0;
    const pos = scene.caption?.position || 'bottom-center';
    const capCenterLeft = isPortrait ? '48%' : '50%';
    const buildCaptionTransformCss = (p, ox, oy) => {
      if (p === 'top-left' || p === 'mid-left') return `translate(${ox}px, ${oy}px)`;
      if (p === 'center') return `translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px))`;
      return `translate(calc(-50% + ${ox}px), ${oy}px)`;
    };
    let capPosStyle = `left:${capCenterLeft};bottom:${isPortrait ? '24%' : '11%'};transform:${buildCaptionTransformCss(pos, capOx, capOy)};text-align:center;`;
    if (pos === 'top-left') capPosStyle = `left:8%;top:12%;transform:${buildCaptionTransformCss(pos, capOx, capOy)};text-align:left;`;
    else if (pos === 'center') capPosStyle = `left:${capCenterLeft};top:48%;transform:${buildCaptionTransformCss(pos, capOx, capOy)};text-align:center;`;
    else if (pos === 'lower-third') capPosStyle = `left:${capCenterLeft};bottom:${isPortrait ? '27%' : '18%'};transform:${buildCaptionTransformCss(pos, capOx, capOy)};text-align:center;`;
    else if (pos === 'mid-left') capPosStyle = `left:${isPortrait ? '8%' : '10%'};top:44%;transform:${buildCaptionTransformCss(pos, capOx, capOy)};text-align:left;`;

    const capStyle = scene.caption?.style || 'handwritten';
    const capCls = capStyle === 'note-tag' ? 'st-caption-note' : 'st-caption-dark';

    const captionHtml = scene.caption?.text
      ? `<div class="canvas-clickable-text st-caption-box ${capCls}" data-edit-field="caption" data-draggable-text="caption" style="${capPosStyle}max-width:${Math.round(tlW * (isPortrait ? 0.76 : 0.82))}px;">${escapeHtml(scene.caption.text)}</div>`
      : '';

    const portraitSafeGuideHtml = isPortrait
      ? `<div class="sb-safe-zone-guide" aria-hidden="true"><span class="sb-safe-zone-label">세로 안전 영역</span></div>`
      : '';

    const aiImageOverlaysHtml = (Array.isArray(scene.imageOverlays) ? scene.imageOverlays : [])
      .map(
        (ov, ovIdx) => `
          <div class="canvas-ai-overlay ${state.selectedOverlayIdx === ovIdx ? 'selected' : ''}" data-ai-ov-idx="${ovIdx}" style="left:${Math.round(ov.x || 0)}px;top:${Math.round(ov.y || 0)}px;width:${Math.round(ov.width || 300)}px;height:${Math.round(ov.height || 300)}px;opacity:${ov.opacity ?? 1};">
            <img src="${escapeHtml(mediaSrcToPreviewUrl(ov.src))}" alt="" draggable="false" />
            <button type="button" class="ai-ov-del" data-ai-ov-del="${ovIdx}" title="스티커 삭제" aria-label="스티커 삭제">${icon('x', 'ic-sm')}</button>
            <div class="ai-ov-resize" data-ai-ov-resize="${ovIdx}" title="드래그해 크기 조절"></div>
          </div>
        `
      )
      .join('');

    stage.innerHTML = `
      <div class="st-stage ${isPortrait ? 'st-portrait' : isSquare ? 'st-square' : 'st-landscape'} st-frame-${escapeHtml(frameStyle)}" style="width:${tlW}px;height:${tlH}px;--st-pri:${palette.primary};--st-sec:${palette.secondary};--st-acc:${palette.accent};--st-crm:${palette.cream};--st-nvy:${palette.navy};--st-td:${palette.textDark};--st-tf:${escapeHtml(titleCss)};--st-cf:${escapeHtml(capCss)};--st-ts:${titleItalicOk ? 'italic' : 'normal'};--st-bgc:${escapeHtml(scene.bgColor || palette.cream)};--st-am0:${escapeHtml(palette.airmailColors[0])};--st-am1:${escapeHtml(palette.airmailColors[1])};">
        <div class="st-frame-inner">
          ${bodyHtml}
          ${aiImageOverlaysHtml}
          ${titleHtml}
          ${captionHtml}
          ${portraitSafeGuideHtml}
        </div>
      </div>
    `;

    window.studioV3?.draw();
    // Interactive direct mouse drag + click handlers
    const dragHud = $('canvasDragHud');
    const clampOffset = (v) => Math.max(-900, Math.min(900, Math.round(v)));
    const getLiveScale = () => {
      const rect = stage.getBoundingClientRect();
      return rect.width > 10 ? rect.width / tlW : 0.35;
    };

    stage.querySelectorAll('.canvas-clickable-text').forEach((el) => {
      const dragType = el.dataset.draggableText;
      if (!dragType) {
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          openInlineEdit(el.dataset.editField);
        });
        return;
      }

      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }

        const startX = e.clientX;
        const startY = e.clientY;
        const targetObj = dragType === 'title' ? scene.titleOverlay : scene.caption;
        const origOx = Number(targetObj?.offsetX) || 0;
        const origOy = Number(targetObj?.offsetY) || 0;
        let dragged = false;

        const onMove = (ev) => {
          const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
          if (!dragged && dist <= 4) return;
          dragged = true;
          el.classList.add('is-dragging');
          const sc = getLiveScale();
          const nx = clampOffset(origOx + (ev.clientX - startX) / sc);
          const ny = clampOffset(origOy + (ev.clientY - startY) / sc);
          if (targetObj) {
            targetObj.offsetX = nx;
            targetObj.offsetY = ny;
          }
          el.style.transform =
            dragType === 'title'
              ? buildTitleTransformCss(scene.titleOverlay?.position || 'center', nx, ny)
              : buildCaptionTransformCss(scene.caption?.position || 'bottom-center', nx, ny);
          if (dragHud) {
            dragHud.hidden = false;
            dragHud.textContent = `${dragType === 'title' ? '제목' : '자막'} 위치 · X: ${nx}px, Y: ${ny}px`;
          }
        };

        const onEnd = () => {
          el.removeEventListener('pointermove', onMove);
          el.removeEventListener('pointerup', onEnd);
          el.removeEventListener('pointercancel', onEnd);
          try {
            el.releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          el.classList.remove('is-dragging');
          if (dragHud) dragHud.hidden = true;
          if (!dragged) {
            openInlineEdit(el.dataset.editField);
          } else {
            renderSceneInspector();
          }
        };

        el.addEventListener('pointermove', onMove);
        el.addEventListener('pointerup', onEnd);
        el.addEventListener('pointercancel', onEnd);
      });
    });

    stage.querySelectorAll('.canvas-photo-slot').forEach((el) => {
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        if (e.target && e.target.closest && e.target.closest('.canvas-clickable-text')) return;
        e.preventDefault();
        e.stopPropagation();
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }

        const idx = Number(el.dataset.photoIdx) || 0;
        const dragMode = el.dataset.dragMode || 'media';
        state.selectedPhotoIdx = idx;
        stage.querySelectorAll('.canvas-photo-slot').forEach((slot) => {
          slot.classList.toggle('active-photo', (Number(slot.dataset.photoIdx) || 0) === idx);
        });

        const item = getActiveMediaItem(scene, idx);
        const startX = e.clientX;
        const startY = e.clientY;
        const origOx = Number(item?.offsetX) || 0;
        const origOy = Number(item?.offsetY) || 0;
        const baseLeft = Number(el.dataset.baseLeft) || 0;
        const baseTop = Number(el.dataset.baseTop) || 0;
        let dragged = false;

        const onMove = (ev) => {
          if (!item) return;
          const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
          if (!dragged && dist <= 4) return;
          dragged = true;
          el.classList.add('is-dragging');
          const sc = getLiveScale();
          const nx = clampOffset(origOx + (ev.clientX - startX) / sc);
          const ny = clampOffset(origOy + (ev.clientY - startY) / sc);
          item.offsetX = nx;
          item.offsetY = ny;

          if (dragMode === 'card') {
            el.style.left = `${baseLeft + nx}px`;
            el.style.top = `${baseTop + ny}px`;
          } else {
            const mediaEl = el.querySelector('img, video');
            if (mediaEl) {
              const cardScale = Number(item.cardScale ?? 1) || 1;
              mediaEl.style.transform = `translate(${nx}px,${ny}px) scale(${cardScale})`;
              mediaEl.style.transformOrigin = 'center center';
            }
          }
          if (dragHud) {
            dragHud.hidden = false;
            dragHud.textContent = `사진 #${idx + 1} 위치 · X: ${nx}px, Y: ${ny}px`;
          }
        };

        const onEnd = () => {
          el.removeEventListener('pointermove', onMove);
          el.removeEventListener('pointerup', onEnd);
          el.removeEventListener('pointercancel', onEnd);
          try {
            el.releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          el.classList.remove('is-dragging');
          if (dragHud) dragHud.hidden = true;
          renderSceneInspector();
        };

        el.addEventListener('pointermove', onMove);
        el.addEventListener('pointerup', onEnd);
        el.addEventListener('pointercancel', onEnd);
      });
    });

    // AI Image Overlay drag, corner resize, and delete handlers
    stage.querySelectorAll('.canvas-ai-overlay').forEach((ovEl) => {
      const ovIdx = Number(ovEl.dataset.aiOvIdx);
      const ovObj = Array.isArray(scene.imageOverlays) ? scene.imageOverlays[ovIdx] : null;
      if (!ovObj) return;

      const delBtn = ovEl.querySelector('.ai-ov-del');
      if (delBtn) {
        delBtn.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          e.preventDefault();
        });
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          e.preventDefault();
          scene.imageOverlays.splice(ovIdx, 1);
          state.selectedOverlayIdx = -1;
          renderSceneCanvas();
          renderSceneInspector();
        });
      }

      const resizeEl = ovEl.querySelector('.ai-ov-resize');
      if (resizeEl) {
        resizeEl.addEventListener('pointerdown', (e) => {
          if (e.button !== 0 || state.canvasTool === 'ai-bbox') return;
          e.preventDefault();
          e.stopPropagation();
          state.selectedOverlayIdx = ovIdx;
          const startX = e.clientX;
          const startY = e.clientY;
          const origW = Number(ovObj.width) || 300;
          const origH = Number(ovObj.height) || 300;

          const onMove = (ev) => {
            const sc = getLiveScale();
            const nw = Math.max(80, Math.min(tlW, Math.round(origW + (ev.clientX - startX) / sc)));
            const nh = Math.max(80, Math.min(tlH, Math.round(origH + (ev.clientY - startY) / sc)));
            ovObj.width = nw;
            ovObj.height = nh;
            ovEl.style.width = `${nw}px`;
            ovEl.style.height = `${nh}px`;
            if (dragHud) {
              dragHud.hidden = false;
              dragHud.textContent = `스티커 크기 · ${nw} × ${nh} px`;
            }
          };

          const onEnd = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onEnd);
            window.removeEventListener('pointercancel', onEnd);
            if (dragHud) dragHud.hidden = true;
            renderSceneInspector();
          };

          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onEnd);
          window.addEventListener('pointercancel', onEnd);
        });
      }

      ovEl.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || state.canvasTool === 'ai-bbox') return;
        if (e.target.closest('.ai-ov-del') || e.target.closest('.ai-ov-resize')) return;
        e.preventDefault();
        e.stopPropagation();
        state.selectedOverlayIdx = ovIdx;
        stage.querySelectorAll('.canvas-ai-overlay').forEach((node) => {
          node.classList.toggle('selected', Number(node.dataset.aiOvIdx) === ovIdx);
        });

        const startX = e.clientX;
        const startY = e.clientY;
        const origX = Number(ovObj.x) || 0;
        const origY = Number(ovObj.y) || 0;

        const onMove = (ev) => {
          const sc = getLiveScale();
          const nx = Math.max(-200, Math.min(tlW - 40, Math.round(origX + (ev.clientX - startX) / sc)));
          const ny = Math.max(-200, Math.min(tlH - 40, Math.round(origY + (ev.clientY - startY) / sc)));
          ovObj.x = nx;
          ovObj.y = ny;
          ovEl.style.left = `${nx}px`;
          ovEl.style.top = `${ny}px`;
          if (dragHud) {
            dragHud.hidden = false;
            dragHud.textContent = `스티커 위치 · X: ${nx}px, Y: ${ny}px`;
          }
        };

        const onEnd = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onEnd);
          window.removeEventListener('pointercancel', onEnd);
          if (dragHud) dragHud.hidden = true;
          renderSceneInspector();
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onEnd);
        window.addEventListener('pointercancel', onEnd);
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
      lbl.textContent = '자막 수정';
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

  function getSceneThumbItem(scene) {
    if (!scene || typeof scene !== 'object') return null;
    if (scene.type === 'split') return scene.leftMedia || scene.rightMedia || null;
    if (scene.type === 'notebook-outro') return (Array.isArray(scene.outroPhotos) && scene.outroPhotos[0]) || scene.media || null;
    if (scene.type === 'custom') {
      if (Array.isArray(scene.photos) && scene.photos[0]) return scene.photos[0];
      if (Array.isArray(scene.customConfig?.slots)) {
        const sl = scene.customConfig.slots.find((x) => x && x.src);
        if (sl) return sl;
      }
      return scene.media || scene.bgMedia || null;
    }
    if (Array.isArray(scene.photos) && scene.photos[0]) return scene.photos[0];
    return scene.media || scene.bgMedia || null;
  }

  let filmstripDragSrcIdx = null;

  function renderSceneNavigator() {
    const tl = state.timeline;
    const strip = $('scenePillsStrip');
    const filmstrip = $('sbFilmstrip');
    const badge = $('sbSceneCountBadge');
    if (strip) {
      strip.hidden = true;
      strip.innerHTML = '';
    }
    if (!tl || !Array.isArray(tl.scenes) || !tl.scenes.length) {
      $('sceneTotalSpan').textContent = '/ 0';
      $('sceneJumpInput').value = '0';
      $('sbStatsText').textContent = '0.0초';
      if ($('btnPrevScene')) $('btnPrevScene').disabled = true;
      if ($('btnNextScene')) $('btnNextScene').disabled = true;
      if (filmstrip) {
        filmstrip.innerHTML = '<span class="sb-film-empty-msg">장면이 아직 없어요.</span>';
      }
      if (badge) {
        badge.textContent = '0';
        badge.hidden = true;
      }
      return;
    }
    const total = tl.scenes.length;
    if (badge) {
      badge.textContent = String(total);
      badge.hidden = false;
    }
    const fps = tl.fps || 30;
    const totalSec = tl.scenes.reduce((a, s) => a + Math.max(1, Math.round(s.durationSec * fps)), 0) / fps;
    const { w: tlW, h: tlH } = getTimelineDims();
    $('sceneTotalSpan').textContent = `/ ${total}`;
    $('sceneJumpInput').value = String(state.selectedSceneIdx + 1);
    $('sceneJumpInput').max = String(total);
    $('sbStatsText').textContent = `${tlW}×${tlH} · ${totalSec.toFixed(1)}초`;
    $('btnPrevScene').disabled = state.selectedSceneIdx <= 0;
    $('btnNextScene').disabled = state.selectedSceneIdx >= total - 1;

    if (!filmstrip) return;
    const typeNames = {
      single: '단독',
      split: '분할',
      postcard: '엽서',
      'polaroid-stack': '폴라로이드',
      'film-strip': '필름레일',
      'magazine-grid': '매거진',
      'kinetic-title': '키네틱',
      'collage-grid': '콜라주',
      'cutout-hero': '누끼',
      'notebook-outro': '엔딩편지',
      custom: '맞춤',
    };

    filmstrip.innerHTML = tl.scenes
      .map((s, i) => {
        const isActive = i === state.selectedSceneIdx;
        const thumb = getSceneThumbItem(s);
        let mediaHtml = `<div class="sb-film-placeholder">${icon('film', 'ic-sm')}</div>`;
        if (thumb?.src) {
          const thumbUrl = mediaSrcToPreviewUrl(thumb.src);
          mediaHtml =
            thumb.kind === 'video'
              ? `<video class="sb-film-img" src="${escapeHtml(thumbUrl)}#t=${Number(thumb.startFromSec || 0) + Math.min(0.5, s.durationSec / 2)}" muted playsinline preload="metadata" draggable="false"></video>`
              : `<img class="sb-film-img" src="${escapeHtml(thumbUrl)}" alt="장면 ${i + 1}" loading="lazy" draggable="false" />`;
        }
        const durText = `${Number(s.durationSec || 0).toFixed(1)}초`;
        const typeLabel = (s.locked ? '잠금 · ' : '') + (s.editorial ? (s.media?.kind === 'video' ? '영상' : '사진') : typeNames[s.type] || s.type || '장면');
        return `<button type="button" class="sb-film-item ${isActive ? 'active' : ''}" data-idx="${i}" draggable="true" role="option" aria-selected="${isActive}" title="#${i + 1} ${escapeHtml(typeLabel)} · ${durText}">${mediaHtml}<span class="sb-film-num">${i + 1}</span><span class="sb-film-meta"><span class="sb-film-type">${escapeHtml(typeLabel)}</span><span class="sb-film-dur">${durText}</span></span></button>`;
      })
      .join('');

    filmstrip.querySelectorAll('.sb-film-item').forEach((btn) => {
      const idx = Number(btn.dataset.idx);
      btn.addEventListener('click', () => {
        goToScene(idx);
      });
      btn.addEventListener('dragstart', (e) => {
        filmstripDragSrcIdx = idx;
        btn.classList.add('dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', String(idx));
        }
      });
      btn.addEventListener('dragend', () => {
        filmstripDragSrcIdx = null;
        btn.classList.remove('dragging');
        filmstrip.querySelectorAll('.sb-film-item.drag-over').forEach((el) => el.classList.remove('drag-over'));
      });
      btn.addEventListener('dragover', (e) => {
        if (filmstripDragSrcIdx === null || filmstripDragSrcIdx === idx) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        btn.classList.add('drag-over');
      });
      btn.addEventListener('dragleave', () => {
        btn.classList.remove('drag-over');
      });
      btn.addEventListener('drop', (e) => {
        e.preventDefault();
        btn.classList.remove('drag-over');
        const fromIdx = filmstripDragSrcIdx !== null ? filmstripDragSrcIdx : Number(e.dataTransfer?.getData('text/plain'));
        filmstripDragSrcIdx = null;
        if (!Number.isInteger(fromIdx) || fromIdx < 0 || fromIdx >= tl.scenes.length || fromIdx === idx) return;
        const [moved] = tl.scenes.splice(fromIdx, 1);
        tl.scenes.splice(idx, 0, moved);
        state.selectedSceneIdx = idx;
        state.selectedPhotoIdx = 0;
        state.selectedOverlayIdx = -1;
        renderSceneNavigator();
        renderSceneCanvas();
        renderSceneInspector();
        toast('장면 순서를 바꿨어요. 저장을 눌러 반영해요');
      });
    });

    const activeBtn = filmstrip.querySelector('.sb-film-item.active');
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  function renderSceneInspector() {
    const insp = $('sceneInspector');
    const tl = state.timeline;
    if (!tl || !tl.scenes?.length) {
      insp.innerHTML = '<div class="muted-note">편집할 장면이 없어요.</div>';
      return;
    }

    const scene = tl.scenes[state.selectedSceneIdx];
    const customSlots = scene.type === 'custom' && Array.isArray(scene.customConfig?.slots) ? scene.customConfig.slots : null;
    const multiPhotos = getScenePhotosArray(scene);
    const activeItem = getActiveMediaItem(scene, state.selectedPhotoIdx);
    const maxPhotosAllowed = customSlots ? Math.max(4, customSlots.length) : scene.type === 'collage-grid' ? 4 : scene.type === 'film-strip' ? 2 : 3;
    const slotLabels =
      customSlots && customSlots.length
        ? customSlots.map((sl, i) => sl.role || `슬롯 ${i + 1}`)
        : scene.type === 'split'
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

    const mediaPool = new Map(state.publicMedia.map(m => [m.src, m]));
    for (const s of tl.scenes) {
      if (s.editorial && s.media?.src) mediaPool.set(s.media.src, {
        src: s.media.src, kind: s.media.kind, name: s.media.originalName || s.media.src.split('/').pop(),
      });
    }
    const activeSrcMissingFromPool = activeItem?.src && !mediaPool.has(activeItem.src);
    const mediaOptions = [
      ...(activeSrcMissingFromPool
        ? [`<option value="${escapeHtml(activeItem.src)}" data-kind="${escapeHtml(activeItem.kind || 'image')}" selected>현재 적용됨 (${escapeHtml(String(activeItem.src).split('/').pop())})</option>`]
        : []),
      ...Array.from(mediaPool.values()).map(
        (m) => `<option value="${escapeHtml(m.src)}" data-kind="${m.kind}" ${activeItem?.src === m.src ? 'selected' : ''}>${escapeHtml(m.name)} (${m.kind === 'video' ? '영상' : '사진'})</option>`
      ),
    ].join('');

    const showMetaBlock = ['film-strip', 'magazine-grid', 'kinetic-title', 'collage-grid', 'postcard', 'custom'].includes(scene.type);

    const recsAll = Array.isArray(state.lastSlotRecommendations) ? state.lastSlotRecommendations : [];
    const activeRecObj = recsAll.find((r) => Number(r.slotIndex) === state.selectedPhotoIdx) || recsAll[0];
    const recChipsList = activeRecObj
      ? [
          { src: activeRecObj.src, kind: activeRecObj.kind || 'image', label: activeRecObj.label || activeRecObj.src, focusX: activeRecObj.focusX, focusY: activeRecObj.focusY, reason: activeRecObj.reason },
          ...((Array.isArray(activeRecObj.candidates) ? activeRecObj.candidates : []).filter((c) => c.src !== activeRecObj.src)),
        ]
      : [];
    const recChipsHtml = recChipsList.length
      ? `
        <div class="slot-rec-block">
          <div class="slot-rec-header">추천 사진 (클릭해 적용)</div>
          <div class="slot-rec-chips">
            ${recChipsList
              .slice(0, 5)
              .map(
                (c) => `
              <button type="button" class="slot-rec-chip ${activeItem?.src === c.src ? 'active' : ''}" data-src="${escapeHtml(c.src)}" data-kind="${escapeHtml(c.kind || 'image')}" data-fx="${c.focusX ?? 0.5}" data-fy="${c.focusY ?? 0.5}" title="${escapeHtml(c.reason || c.label || c.src)}">
                <img src="${escapeHtml(mediaSrcToPreviewUrl(c.src))}" alt="" class="slot-rec-thumb" />
                <span class="slot-rec-label">${escapeHtml(c.label || String(c.src).split('/').pop())}</span>
              </button>
            `
              )
              .join('')}
          </div>
          ${activeRecObj.reason ? `<div class="muted-note insp-note-sm">${escapeHtml(activeRecObj.reason)}</div>` : ''}
        </div>
      `
      : '';

    const activeVideoVol = activeItem
      ? Number(activeItem.volume ?? (activeItem.duckBgm ? 1 : 0))
      : 1;
    const activeDuckLvl = activeItem && activeItem.bgmDuckLevel != null ? Number(activeItem.bgmDuckLevel) : 0.22;

    const aiImageOverlays = Array.isArray(scene.imageOverlays) ? scene.imageOverlays : [];
    const aiOverlaysHtml = aiImageOverlays.length
      ? `
        <div class="insp-section">
          <div class="insp-title"><span>그래픽 · 이미지 (${aiImageOverlays.length})</span></div>
          ${aiImageOverlays
            .map(
              (ov, idx) => `
            <div class="ov-list-row">
              <span class="ov-row-label" title="${escapeHtml(ov.prompt || ov.src)}">#${idx + 1} ${escapeHtml(ov.prompt || String(ov.src).split('/').pop())} (${Math.round(ov.width || 0)}px)</span>
              <button type="button" class="btn btn-ghost btn-xs btn-del-ai-overlay" data-ov-idx="${idx}">삭제</button>
            </div>
            <div data-graphic-controls="${idx}"></div>
          `
            )
            .join('')}
        </div>
      `
      : '';

    insp.innerHTML = `
      <div class="insp-section">
        <div class="insp-title">
          <span>장면 #${state.selectedSceneIdx + 1} 구성</span>
          <span class="insp-dur-text">${Number(scene.durationSec || 3).toFixed(1)}초</span>
        </div>
        <div class="form-group">
          <label for="inspType">화면 레이아웃 (11종)</label>
          <select id="inspType">
            <option value="single" ${scene.type === 'single' ? 'selected' : ''}>단독 풀화면 (사진·영상 1장)</option>
            <option value="split" ${scene.type === 'split' ? 'selected' : ''}>좌우·상하 2분할 비교</option>
            <option value="postcard" ${scene.type === 'postcard' ? 'selected' : ''}>감성 항공 엽서 (1~3장)</option>
            <option value="polaroid-stack" ${scene.type === 'polaroid-stack' ? 'selected' : ''}>폴라로이드 앨범 (1~3장)</option>
            <option value="film-strip" ${scene.type === 'film-strip' ? 'selected' : ''}>35mm 필름 레일 (1~2장)</option>
            <option value="magazine-grid" ${scene.type === 'magazine-grid' ? 'selected' : ''}>트래블 매거진 화보 (1~3장)</option>
            <option value="kinetic-title" ${scene.type === 'kinetic-title' ? 'selected' : ''}>키네틱 비트 타이틀 (릴스·오프닝)</option>
            <option value="collage-grid" ${scene.type === 'collage-grid' ? 'selected' : ''}>벤토·테이프 콜라주 (1~4장)</option>
            <option value="cutout-hero" ${scene.type === 'cutout-hero' ? 'selected' : ''}>인물 누끼 주인공 강조</option>
            <option value="notebook-outro" ${scene.type === 'notebook-outro' ? 'selected' : ''}>엔딩 노트북 편지</option>
            <option value="custom" ${scene.type === 'custom' ? 'selected' : ''}>맞춤 레이아웃</option>
          </select>
        </div>

        <div class="ai-layout-card">
          <div class="insp-accent-title">맞춤 장면 배치</div>
          <textarea id="inspAiLayoutPrompt" rows="2" placeholder="예: 왼쪽 큰 대표 사진 1장, 오른쪽 작은 폴라로이드 2장 배치">${escapeHtml(scene.customConfig?.layoutPrompt || '')}</textarea>
          <div class="ai-layout-opts">
            <label class="toggle-inline"><input type="checkbox" id="chkAiLayoutAutoFill" checked /><span>어울리는 사진 자동 추천</span></label>
            <label class="toggle-inline"><input type="checkbox" id="chkAiLayoutUseAgent" /><span>에이전트 정밀 배치</span></label>
          </div>
          <button type="button" class="btn btn-secondary btn-xs" id="btnRunAiSceneLayout">${icon('layout-grid', 'ic-sm')}<span class="btn-label">레이아웃 만들기</span></button>
        </div>

        ${
          scene.type === 'custom'
            ? `
        <div class="form-group insp-slug-group">
          <label for="inspCustomComp">커스텀 컴포넌트 슬러그 (기본: default)</label>
          <input type="text" id="inspCustomComp" value="${escapeHtml(scene.customComponent || '')}" placeholder="default 또는 커스텀 슬러그" />
        </div>
        `
            : ''
        }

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
            <label for="inspFrame">테두리 액자 (7종)</label>
            <select id="inspFrame">
              <option value="none" ${(scene.outerFrame || 'none') === 'none' ? 'selected' : ''}>꽉 찬 화면</option>
              <option value="cream" ${scene.outerFrame === 'cream' ? 'selected' : ''}>크림 액자</option>
              <option value="navy" ${scene.outerFrame === 'navy' ? 'selected' : ''}>네이비 액자</option>
              <option value="tilted-cream" ${scene.outerFrame === 'tilted-cream' ? 'selected' : ''}>기울어진 크림</option>
              <option value="cinema" ${scene.outerFrame === 'cinema' ? 'selected' : ''}>시네마 레터박스</option>
              <option value="filmstrip" ${scene.outerFrame === 'filmstrip' ? 'selected' : ''}>35mm 필름 레일</option>
              <option value="minimal-white" ${scene.outerFrame === 'minimal-white' ? 'selected' : ''}>갤러리 화이트</option>
            </select>
          </div>
        </div>
      </div>

      ${
        showMetaBlock
          ? `
      <div class="insp-section">
        <div class="insp-title"><span>장면 타이틀 · 스탬프 문구</span></div>
        ${
          scene.type === 'kinetic-title' || scene.type === 'magazine-grid'
            ? `
          <div class="form-group">
            <label for="inspBigHeadline">메인 헤드라인</label>
            <input type="text" id="inspBigHeadline" value="${escapeHtml(scene.bigHeadline || '')}" placeholder="예: SUMMER 2026" />
          </div>
          <div class="form-group">
            <label for="inspKickerText">상단 배지 / 키커</label>
            <input type="text" id="inspKickerText" value="${escapeHtml(scene.kickerText || '')}" placeholder="예: HIGHLIGHT · DAY 01" />
          </div>
        `
            : `
          <div class="form-group">
            <label for="inspLocTitle">장소 · 카드 제목</label>
            <input type="text" id="inspLocTitle" value="${escapeHtml(scene.locationTitle || '')}" placeholder="예: JEJU ISLAND" />
          </div>
        `
        }
        <div class="form-group">
          <label for="inspDateStamp">날짜 스탬프 / 부제</label>
          <input type="text" id="inspDateStamp" value="${escapeHtml(scene.dateStamp || scene.subHeadline || scene.locationSubtitle || '')}" placeholder="예: 35MM · DAY 01" />
        </div>
      </div>
      `
          : ''
      }

      <div class="insp-section">
        <div class="insp-title">
          <span>사진 배치 · 위치 이동</span>
          ${activeItem || multiPhotos ? `<button type="button" class="btn btn-ghost btn-xs" id="btnResetPhotoOffsets">위치 초기화</button>` : ''}
        </div>

        ${
          multiPhotos && !customSlots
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
          ${slotLabels.map((lbl, idx) => `<button type="button" class="photo-slot-btn ${idx === state.selectedPhotoIdx ? 'active' : ''}" data-slot="${idx}">${escapeHtml(lbl)}</button>`).join('')}
        </div>

        <div class="form-group">
          <label for="inspMediaSelect">사진/영상 바꾸기</label>
          <select id="inspMediaSelect">
            ${mediaOptions || '<option value="">(먼저 소재 정리를 실행해요)</option>'}
          </select>
        </div>

        <div class="quick-attach-row">
          <button type="button" class="btn btn-secondary btn-xs flex-1" id="btnAttachSceneMedia">내 PC에서 첨부</button>
        </div>

        ${recChipsHtml}

        ${
          multiPhotos && !customSlots
            ? `
          <div class="toolbar-row slot-actions-row">
            <button type="button" class="btn btn-ghost btn-xs flex-1" id="btnAddSlotPhoto" ${multiPhotos.length >= maxPhotosAllowed ? 'disabled' : ''}>+ 사진 추가</button>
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
          <div class="insp-slider-row">
            <div class="insp-slider-head"><span>사진 가로 위치 (드래그 가능)</span><span class="insp-slider-val">${Math.round(activeItem.offsetX ?? 0)}px</span></div>
            <input type="range" id="inspOffsetX" min="-900" max="900" step="5" value="${activeItem.offsetX ?? 0}" />
          </div>
          <div class="insp-slider-row">
            <div class="insp-slider-head"><span>사진 세로 위치 (드래그 가능)</span><span class="insp-slider-val">${Math.round(activeItem.offsetY ?? 0)}px</span></div>
            <input type="range" id="inspOffsetY" min="-900" max="900" step="5" value="${activeItem.offsetY ?? 0}" />
          </div>
          <div class="insp-slider-row">
            <div class="insp-slider-head"><span>사진/카드 크기</span><span class="insp-slider-val">${Math.round((activeItem.cardScale ?? 1) * 100)}%</span></div>
            <input type="range" id="inspCardScale" min="0.5" max="1.6" step="0.05" value="${activeItem.cardScale ?? 1}" />
          </div>
          ${
            multiPhotos
              ? `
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
            <div class="video-audio-box">
              <div class="insp-slider-head">
                <span class="insp-icon-title insp-sub-accent">${icon('film', 'ic-sm')}<span>영상 현장음 · 음량 조절</span></span>
                <span class="insp-slider-val">${Math.round(activeVideoVol * 100)}%</span>
              </div>
              <input type="range" id="inspVideoVolume" min="0" max="3.5" step="0.05" value="${activeVideoVol}" />
              <div class="vol-quick-row">
                <button type="button" class="vol-chip ${activeVideoVol === 0 ? 'active' : ''}" data-vol="0">0% 음소거</button>
                <button type="button" class="vol-chip ${Math.abs(activeVideoVol - 1) < 0.05 ? 'active' : ''}" data-vol="1">100%</button>
                <button type="button" class="vol-chip ${Math.abs(activeVideoVol - 1.8) < 0.05 ? 'active' : ''}" data-vol="1.8">180%</button>
                <button type="button" class="vol-chip ${Math.abs(activeVideoVol - 2.6) < 0.05 ? 'active' : ''}" data-vol="2.6">260%</button>
                <button type="button" class="vol-chip ${Math.abs(activeVideoVol - 3.5) < 0.05 ? 'active' : ''}" data-vol="3.5">350%</button>
              </div>
              <button type="button" class="btn btn-secondary btn-xs" id="btnPreviewClipAudio">${icon('volume-2', 'ic-sm')}<span class="btn-label">증폭 음량 미리듣기</span></button>
              <label class="toggle-inline">
                <input type="checkbox" id="inspDuckBgm" ${activeItem.duckBgm ? 'checked' : ''} />
                <span>영상 나올 때 배경음악 자동으로 줄이기</span>
              </label>
              ${
                activeItem.duckBgm
                  ? `
                <div class="form-group">
                  <label for="inspBgmDuckLevel">영상 재생 중 배경음악 크기</label>
                  <select id="inspBgmDuckLevel">
                    <option value="0" ${activeDuckLvl <= 0.02 ? 'selected' : ''}>0% (배경음악 완전 끄기)</option>
                    <option value="0.1" ${activeDuckLvl > 0.02 && activeDuckLvl <= 0.15 ? 'selected' : ''}>10% (영상 목소리 우선)</option>
                    <option value="0.22" ${activeDuckLvl > 0.15 && activeDuckLvl <= 0.35 ? 'selected' : ''}>22% (은은하게 · 추천)</option>
                    <option value="0.45" ${activeDuckLvl > 0.35 && activeDuckLvl <= 0.7 ? 'selected' : ''}>45% (배경음악 절반)</option>
                    <option value="1" ${activeDuckLvl > 0.7 ? 'selected' : ''}>100% (배경음악 그대로)</option>
                  </select>
                </div>
              `
                  : ''
              }
            </div>
          `
              : `
            <div class="style-transfer-box">
              <div class="insp-sub-accent insp-sub-title">스타일 변환</div>
              <div class="style-transfer-row">
                <select id="inspStylePreset">
                  <option value="Warm Studio Ghibli watercolor film aesthetic, preserve faces and composition">지브리 수채화 감성</option>
                  <option value="Kodak Portra 400 analog 35mm vintage film photography, warm glow">35mm 아날로그 필름</option>
                  <option value="Oil painting impressionist sunlit canvas brushwork aesthetic">따뜻한 유화 그림</option>
                  <option value="3D stylized cute diorama illustration aesthetic">3D 애니메이션 감성</option>
                  <option value="Classic high-contrast monochrome editorial portrait photography">흑백 클래식 화보</option>
                  <option value="">직접 입력</option>
                </select>
              </div>
              <input type="text" id="inspStylePrompt" placeholder="추가 스타일 요청 (선택사항)" />
              <div class="toolbar-row">
                <button type="button" class="btn btn-secondary btn-xs flex-1" id="btnRunStyleTransfer">${icon('palette', 'ic-sm')}<span class="btn-label">스타일 변환</span></button>
                ${activeItem._origSrc ? `<button type="button" class="btn btn-ghost btn-xs" id="btnRevertStyleTransfer">${icon('undo-2', 'ic-sm')}<span class="btn-label">원본 복구</span></button>` : ''}
              </div>
            </div>
          `
          }
        `
            : ''
        }
      </div>

      ${aiOverlaysHtml}

      ${
        scene.titleOverlay
          ? `
      <div class="insp-section">
        <div class="insp-title">
          <span>메인 제목 위치 (드래그 가능)</span>
          <button type="button" class="btn btn-ghost btn-xs" id="btnResetTitleOffset">위치 초기화</button>
        </div>
        <div class="insp-slider-row">
          <div class="insp-slider-head"><span>제목 가로 이동</span><span class="insp-slider-val">${Math.round(scene.titleOverlay.offsetX ?? 0)}px</span></div>
          <input type="range" id="inspTitleOffsetX" min="-900" max="900" step="5" value="${scene.titleOverlay.offsetX ?? 0}" />
        </div>
        <div class="insp-slider-row">
          <div class="insp-slider-head"><span>제목 세로 이동</span><span class="insp-slider-val">${Math.round(scene.titleOverlay.offsetY ?? 0)}px</span></div>
          <input type="range" id="inspTitleOffsetY" min="-900" max="900" step="5" value="${scene.titleOverlay.offsetY ?? 0}" />
        </div>
      </div>
      `
          : ''
      }

      <div class="insp-section">
        <div class="insp-title">
          <span>자막 스타일 & 위치 (드래그 가능)</span>
          <div class="insp-cap-actions">
            ${scene.caption?.text ? '<button type="button" class="btn btn-ghost btn-xs" id="btnResetCapOffset">위치 초기화</button>' : ''}
            ${scene.caption?.text ? '<button type="button" class="btn btn-ghost btn-xs" id="btnRemoveCap">자막 제거</button>' : ''}
          </div>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label for="inspCapPos">기본 위치</label>
            <select id="inspCapPos">
              <option value="bottom-center" ${(scene.caption?.position || 'bottom-center') === 'bottom-center' ? 'selected' : ''}>하단 가운데</option>
              <option value="top-left" ${scene.caption?.position === 'top-left' ? 'selected' : ''}>왼쪽 위</option>
              <option value="center" ${scene.caption?.position === 'center' ? 'selected' : ''}>정중앙</option>
              <option value="lower-third" ${scene.caption?.position === 'lower-third' ? 'selected' : ''}>하단 3분의1</option>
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
        ${
          scene.caption?.text
            ? `
          <div class="insp-slider-row">
            <div class="insp-slider-head"><span>자막 가로 이동</span><span class="insp-slider-val">${Math.round(scene.caption.offsetX ?? 0)}px</span></div>
            <input type="range" id="inspCapOffsetX" min="-900" max="900" step="5" value="${scene.caption.offsetX ?? 0}" />
          </div>
          <div class="insp-slider-row">
            <div class="insp-slider-head"><span>자막 세로 이동</span><span class="insp-slider-val">${Math.round(scene.caption.offsetY ?? 0)}px</span></div>
            <input type="range" id="inspCapOffsetY" min="-900" max="900" step="5" value="${scene.caption.offsetY ?? 0}" />
          </div>
        `
            : ''
        }
      </div>

      ${renderFontSectionHtml(tl, scene)}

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
          <button type="button" class="btn btn-ghost btn-xs" id="btnSceneMoveLeft" ${state.selectedSceneIdx === 0 ? 'disabled' : ''}>${icon('chevron-left', 'ic-sm')}<span class="btn-label">앞으로</span></button>
          <button type="button" class="btn btn-ghost btn-xs" id="btnSceneMoveRight" ${state.selectedSceneIdx >= tl.scenes.length - 1 ? 'disabled' : ''}><span class="btn-label">뒤로</span>${icon('chevron-right', 'ic-sm')}</button>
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
      if ((nextType === 'single' || nextType === 'kinetic-title' || nextType === 'film-strip' || nextType === 'custom') && !scene.media) {
        scene.media = { ...fallbackMedia };
      }
      if (nextType === 'split') {
        if (!scene.leftMedia) scene.leftMedia = { ...fallbackMedia };
        if (!scene.rightMedia) scene.rightMedia = state.publicMedia[1] ? { src: state.publicMedia[1].src, kind: state.publicMedia[1].kind } : { ...fallbackMedia };
      }
      if (['postcard', 'polaroid-stack', 'magazine-grid', 'collage-grid', 'film-strip'].includes(nextType) && (!scene.photos || !scene.photos.length)) {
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

    if ($('inspCustomComp')) {
      $('inspCustomComp').addEventListener('input', (e) => {
        const val = e.target.value.trim();
        if (val) scene.customComponent = val;
        else delete scene.customComponent;
        renderSceneCanvas();
      });
    }

    if ($('inspBigHeadline')) {
      $('inspBigHeadline').addEventListener('input', (e) => {
        scene.bigHeadline = e.target.value;
        renderSceneCanvas();
      });
    }
    if ($('inspKickerText')) {
      $('inspKickerText').addEventListener('input', (e) => {
        scene.kickerText = e.target.value;
        renderSceneCanvas();
      });
    }
    if ($('inspLocTitle')) {
      $('inspLocTitle').addEventListener('input', (e) => {
        scene.locationTitle = e.target.value;
        renderSceneCanvas();
      });
    }
    if ($('inspDateStamp')) {
      $('inspDateStamp').addEventListener('input', (e) => {
        const val = e.target.value;
        if (scene.type === 'kinetic-title' || scene.type === 'magazine-grid') scene.subHeadline = val;
        else if (scene.type === 'postcard') scene.locationSubtitle = val;
        else scene.dateStamp = val;
        renderSceneCanvas();
      });
    }

    if (scene.editorial) {
      window.studioV3.bindEditorialInspector(insp, scene, activeItem, renderSceneNavigator, renderSceneCanvas);
    } else $('inspDurRange').addEventListener('input', (e) => {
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
        if (multiPhotos) {
          scene.photoLayout = 'spread';
          multiPhotos.forEach((p) => {
            delete p.offsetX;
            delete p.offsetY;
            delete p.cardScale;
            delete p.rotationDeg;
          });
        } else {
          const item = getActiveMediaItem(scene, state.selectedPhotoIdx);
          if (item) {
            delete item.offsetX;
            delete item.offsetY;
            delete item.cardScale;
          }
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

    if ($('btnAttachSceneMedia')) {
      $('btnAttachSceneMedia').addEventListener('click', () => {
        $('sceneQuickAttachInput')?.click();
      });
    }

    insp.querySelectorAll('.slot-rec-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const src = chip.dataset.src;
        const kind = chip.dataset.kind || 'image';
        const fx = chip.dataset.fx != null ? Number(chip.dataset.fx) : undefined;
        const fy = chip.dataset.fy != null ? Number(chip.dataset.fy) : undefined;
        if (!src) return;
        const slotIdx = Math.max(0, state.selectedPhotoIdx || 0);
        if (typeof assignMediaToSceneSlot === 'function') {
          assignMediaToSceneSlot(scene, slotIdx, src, kind, fx, fy);
        } else {
          const item = getActiveMediaItem(scene, slotIdx);
          if (item) {
            item.src = src;
            item.kind = kind;
            if (fx != null && Number.isFinite(fx)) item.focusX = fx;
            if (fy != null && Number.isFinite(fy)) item.focusY = fy;
          }
        }
        renderSceneNavigator();
        renderSceneCanvas();
        renderSceneInspector();
        toast(`슬롯 #${slotIdx + 1}에 추천 사진을 넣었어요`);
      });
    });

    if ($('btnRunAiSceneLayout')) {
      $('btnRunAiSceneLayout').addEventListener('click', async () => {
        const prompt = ($('inspAiLayoutPrompt')?.value || '').trim();
        if (!prompt) {
          toast('원하는 화면 배치를 적어요', 'err');
          $('inspAiLayoutPrompt')?.focus();
          return;
        }
        const btn = $('btnRunAiSceneLayout');
        const origTxt = btn.querySelector('.btn-label')?.textContent || '레이아웃 만들기';
        btn.disabled = true;
        setBtnLabel(btn, '배치 만드는 중...');
        try {
          const res = await apiJson('/api/scenes/ai-layout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt,
              aspectRatio: state.timeline?.aspectRatio || state.aspectRatio || '16:9',
              agentId: state.selectedAgentId,
              autoApprove: $('chkAutoApprove')?.checked ?? true,
              useAgent: $('chkAiLayoutUseAgent')?.checked ?? false,
            }),
          });
          scene.type = 'custom';
          scene.customConfig = { ...(res.customConfig || {}), layoutPrompt: prompt };
          if (!scene.customComponent) scene.customComponent = 'default';
          const slots = Array.isArray(scene.customConfig.slots) ? scene.customConfig.slots : [];
          const recs = Array.isArray(res.recommendedPhotos) ? res.recommendedPhotos : [];
          state.lastSlotRecommendations = recs;
          if (!Array.isArray(scene.photos)) scene.photos = [];
          const autoFill = $('chkAiLayoutAutoFill')?.checked ?? true;
          const fallbackPool = state.publicMedia || [];
          while (scene.photos.length < Math.max(1, slots.length)) {
            const i = scene.photos.length;
            const r = recs.find((x) => Number(x.slotIndex) === i) || recs[i];
            const fb = fallbackPool[i % Math.max(1, fallbackPool.length)];
            scene.photos.push({
              src: (autoFill && r?.src) || fb?.src || 'media/P01.jpg',
              kind: (autoFill && r?.kind) || fb?.kind || 'image',
              focusX: Number(r?.focusX ?? 0.5),
              focusY: Number(r?.focusY ?? 0.5),
              kenBurns: 'none',
            });
          }
          if (scene.photos.length > slots.length && slots.length > 0) {
            scene.photos = scene.photos.slice(0, slots.length);
          }
          if (autoFill && recs.length) {
            slots.forEach((_, i) => {
              const r = recs.find((x) => Number(x.slotIndex) === i) || recs[i];
              if (r?.src && scene.photos[i]) {
                scene.photos[i].src = r.src;
                scene.photos[i].kind = r.kind || 'image';
                scene.photos[i].focusX = Number(r.focusX ?? 0.5);
                scene.photos[i].focusY = Number(r.focusY ?? 0.5);
                delete scene.photos[i].offsetX;
                delete scene.photos[i].offsetY;
              }
            });
          }
          state.selectedPhotoIdx = 0;
          renderSceneNavigator();
          renderSceneCanvas();
          renderSceneInspector();
          toast(`${res.layoutName || '맞춤'} 레이아웃을 적용했어요`);
        } catch (e) {
          toast(`레이아웃 실패: ${e.message}`, 'err');
        } finally {
          btn.disabled = false;
          setBtnLabel(btn, origTxt);
        }
      });
    }

    if ($('inspMediaSelect')) {
      $('inspMediaSelect').addEventListener('change', (e) => {
        const opt = e.target.selectedOptions[0];
        const newSrc = e.target.value;
        const newKind = opt?.dataset.kind || 'image';
        if (!newSrc) return;
        const item = getActiveMediaItem(scene, state.selectedPhotoIdx);
        if (item) assignMediaToSceneSlot(scene, state.selectedPhotoIdx, newSrc, newKind);
        renderSceneNavigator();
        renderSceneCanvas();
        renderSceneInspector();
      });
    }

    if ($('btnAddSlotPhoto')) {
      $('btnAddSlotPhoto').addEventListener('click', () => {
        if (!multiPhotos || multiPhotos.length >= maxPhotosAllowed) return;
        const cand = state.publicMedia[multiPhotos.length] || state.publicMedia[0];
        if (!cand) {
          toast('먼저 왼쪽에서 소재 정리를 실행해요', 'err');
          return;
        }
        multiPhotos.push({ src: cand.src, kind: cand.kind, focusX: 0.5, focusY: 0.5, kenBurns: 'none' });
        scene.photoLayout = 'spread';
        state.selectedPhotoIdx = multiPhotos.length - 1;
        renderSceneNavigator();
        renderSceneCanvas();
        renderSceneInspector();
      });
    }

    if ($('btnRemSlotPhoto')) {
      $('btnRemSlotPhoto').addEventListener('click', () => {
        if (!multiPhotos || multiPhotos.length <= 1) return;
        multiPhotos.splice(state.selectedPhotoIdx, 1);
        state.selectedPhotoIdx = Math.max(0, state.selectedPhotoIdx - 1);
        renderSceneNavigator();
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
          if (id === 'inspFocusX' || id === 'inspFocusY' || id === 'inspCardScale' || id === 'inspVideoVolume') {
            valSpan.textContent = `${Math.round(Number(el.value) * 100)}%`;
          } else if (id === 'inspRotDeg') {
            valSpan.textContent = `${el.value}°`;
          } else {
            valSpan.textContent = `${el.value}px`;
          }
        }
        if (id !== 'inspVideoVolume') renderSceneCanvas();
      });
    };

    bindSlider('inspFocusX', (item, v) => { item.focusX = v; });
    bindSlider('inspFocusY', (item, v) => { item.focusY = v; });
    bindSlider('inspOffsetX', (item, v) => { item.offsetX = v; });
    bindSlider('inspOffsetY', (item, v) => { item.offsetY = v; });
    bindSlider('inspCardScale', (item, v) => { item.cardScale = v; });
    bindSlider('inspRotDeg', (item, v) => { item.rotationDeg = v; });

    if ($('inspVideoVolume')) {
      $('inspVideoVolume').addEventListener('input', (e) => {
        const item = getActiveMediaItem(scene, state.selectedPhotoIdx);
        if (!item) return;
        const v = Number(e.target.value);
        item.volume = v;
        if (v > 0 && item.duckBgm === undefined) {
          item.duckBgm = true;
          if ($('inspDuckBgm')) $('inspDuckBgm').checked = true;
        }
        const valSpan = e.target.parentElement?.querySelector('.insp-slider-val');
        if (valSpan) valSpan.textContent = `${Math.round(v * 100)}%`;
        insp.querySelectorAll('.vol-chip').forEach((c) => {
          c.classList.toggle('active', Math.abs(Number(c.dataset.vol) - v) < 0.05);
        });
      });
    }

    insp.querySelectorAll('.vol-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = getActiveMediaItem(scene, state.selectedPhotoIdx);
        if (!item) return;
        const v = Number(btn.dataset.vol);
        item.volume = v;
        if (v > 0 && !item.duckBgm) {
          item.duckBgm = true;
        } else if (v === 0) {
          item.duckBgm = false;
        }
        renderSceneInspector();
      });
    });

    if ($('btnPreviewClipAudio')) {
      $('btnPreviewClipAudio').addEventListener('click', () => {
        const item = getActiveMediaItem(scene, state.selectedPhotoIdx);
        if (!item || item.kind !== 'video') return;
        if (_clipPreviewVideoEl) {
          stopClipAudioPreview();
          setBtnLabel($('btnPreviewClipAudio'), '증폭 음량 미리듣기', 'volume-2');
          return;
        }
        try {
          const url = mediaSrcToPreviewUrl(item.src);
          const vol = Number(item.volume ?? (item.duckBgm ? 1 : 0));
          const vid = document.createElement('video');
          vid.src = url;
          vid.crossOrigin = 'anonymous';
          const start = Number(item.startFromSec || 0);
          vid.currentTime = start;
          const Ctx = window.AudioContext || window.webkitAudioContext;
          if (Ctx) {
            if (!_clipPreviewAudioCtx) _clipPreviewAudioCtx = new Ctx();
            if (_clipPreviewAudioCtx.state === 'suspended') _clipPreviewAudioCtx.resume();
            const srcNode = _clipPreviewAudioCtx.createMediaElementSource(vid);
            const gainNode = _clipPreviewAudioCtx.createGain();
            gainNode.gain.value = Math.max(0, Math.min(4, vol));
            srcNode.connect(gainNode);
            gainNode.connect(_clipPreviewAudioCtx.destination);
          } else {
            vid.volume = Math.min(1, vol);
          }
          _clipPreviewVideoEl = vid;
          setBtnLabel($('btnPreviewClipAudio'), '미리듣기 중지', 'square');
          vid.onended = () => {
            stopClipAudioPreview();
            if ($('btnPreviewClipAudio')) setBtnLabel($('btnPreviewClipAudio'), '증폭 음량 미리듣기', 'volume-2');
          };
          vid.ontimeupdate = () => {
            if (_clipPreviewVideoEl === vid && vid.currentTime >= start + scene.durationSec + (item.audioTailSec || 0)) vid.onended();
          };
          vid.play().catch((err) => {
            stopClipAudioPreview();
            toast(`오디오 미리듣기 실패: ${err.message}`, 'err');
          });
          setTimeout(() => {
            if (_clipPreviewVideoEl === vid) {
              stopClipAudioPreview();
              if ($('btnPreviewClipAudio')) setBtnLabel($('btnPreviewClipAudio'), '증폭 음량 미리듣기', 'volume-2');
            }
          }, 6000);
        } catch (err) {
          stopClipAudioPreview();
          toast(`미리듣기 오류: ${err.message}`, 'err');
        }
      });
    }

    if ($('inspDuckBgm')) {
      $('inspDuckBgm').addEventListener('change', (e) => {
        const item = getActiveMediaItem(scene, state.selectedPhotoIdx);
        if (item) {
          item.duckBgm = e.target.checked;
          if (!item.duckBgm) delete item.bgmDuckLevel;
          if (e.target.checked && (item.volume == null || Number(item.volume) === 0)) item.volume = 1.0;
          if (e.target.checked && item.bgmDuckLevel == null) item.bgmDuckLevel = 0.22;
          renderSceneInspector();
        }
      });
    }

    if ($('inspBgmDuckLevel')) {
      $('inspBgmDuckLevel').addEventListener('change', (e) => {
        const item = getActiveMediaItem(scene, state.selectedPhotoIdx);
        if (item) item.bgmDuckLevel = Number(e.target.value);
      });
    }

    if ($('btnRunStyleTransfer')) {
      $('btnRunStyleTransfer').addEventListener('click', async () => {
        const item = getActiveMediaItem(scene, state.selectedPhotoIdx);
        if (!item || item.kind !== 'image') {
          toast('사진 슬롯을 먼저 선택해요', 'err');
          return;
        }
        const preset = $('inspStylePreset')?.value || '';
        const customPrompt = ($('inspStylePrompt')?.value || '').trim();
        const combined = customPrompt ? (preset ? `${preset}, ${customPrompt}` : customPrompt) : preset;
        if (!combined) {
          toast('변환할 스타일이나 설명을 입력해요', 'err');
          return;
        }
        const btn = $('btnRunStyleTransfer');
        const origTxt = btn.querySelector('.btn-label')?.textContent || '스타일 변환';
        btn.disabled = true;
        setBtnLabel(btn, '변환 중...');
        try {
          const isOpenai = state.nbAuthMode === 'openai';
          const model = isOpenai ? (state.selectedOpenaiModel || 'gpt-image-2.5-sunburst') : (state.selectedGeminiModel || 'gemini-nano-banana-3');
          const res = await apiJson('/api/nanobanana/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt: combined,
              stylePreset: preset || undefined,
              sourceImage: item.src,
              model,
              aspectRatio: state.timeline?.aspectRatio || state.aspectRatio || '16:9',
              imageSize: '1K',
              target: 'custom_assets',
              authMode: state.nbAuthMode,
              provider: isOpenai ? 'openai' : 'gemini',
            }),
          });
          if (!item._origSrc) item._origSrc = item.src;
          item.src = res.publicSrc;
          renderSceneCanvas();
          renderSceneInspector();
          toast('스타일을 바꿨어요', 'ok', {
            label: '되돌리기',
            onClick: () => {
              if (item && item._origSrc) {
                item.src = item._origSrc;
                delete item._origSrc;
                renderSceneCanvas();
                renderSceneInspector();
                toast('원본 사진으로 되돌렸어요');
              }
            },
          });
        } catch (err) {
          toast(`스타일 변환 실패: ${err.message}`, 'err');
        } finally {
          btn.disabled = false;
          setBtnLabel(btn, origTxt);
        }
      });
    }

    if ($('btnRevertStyleTransfer')) {
      $('btnRevertStyleTransfer').addEventListener('click', () => {
        const item = getActiveMediaItem(scene, state.selectedPhotoIdx);
        if (item && item._origSrc) {
          item.src = item._origSrc;
          delete item._origSrc;
          renderSceneCanvas();
          renderSceneInspector();
          toast('원본 사진으로 되돌렸어요');
        }
      });
    }

    insp.querySelectorAll('.btn-del-ai-overlay').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ovIdx = Number(btn.dataset.ovIdx);
        if (Array.isArray(scene.imageOverlays) && Number.isFinite(ovIdx)) {
          scene.imageOverlays.splice(ovIdx, 1);
          state.selectedOverlayIdx = -1;
          renderSceneCanvas();
          renderSceneInspector();
        }
      });
    });

    const bindOverlayOffsetSlider = (id, getTarget, key) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => {
        const obj = getTarget();
        if (!obj) return;
        obj[key] = Number(el.value);
        const valSpan = el.parentElement?.querySelector('.insp-slider-val');
        if (valSpan) valSpan.textContent = `${el.value}px`;
        renderSceneCanvas();
      });
    };
    bindOverlayOffsetSlider('inspTitleOffsetX', () => scene.titleOverlay, 'offsetX');
    bindOverlayOffsetSlider('inspTitleOffsetY', () => scene.titleOverlay, 'offsetY');
    bindOverlayOffsetSlider('inspCapOffsetX', () => scene.caption, 'offsetX');
    bindOverlayOffsetSlider('inspCapOffsetY', () => scene.caption, 'offsetY');

    if ($('btnResetTitleOffset')) {
      $('btnResetTitleOffset').addEventListener('click', () => {
        if (scene.titleOverlay) {
          delete scene.titleOverlay.offsetX;
          delete scene.titleOverlay.offsetY;
        }
        renderSceneCanvas();
        renderSceneInspector();
      });
    }

    if ($('btnResetCapOffset')) {
      $('btnResetCapOffset').addEventListener('click', () => {
        if (scene.caption) {
          delete scene.caption.offsetX;
          delete scene.caption.offsetY;
        }
        renderSceneCanvas();
        renderSceneInspector();
      });
    }

    $('inspCapPos').addEventListener('change', (e) => {
      scene.caption = scene.caption || { text: '자막을 적어요', position: e.target.value, style: 'handwritten' };
      scene.caption.position = e.target.value;
      renderSceneCanvas();
    });
    $('inspCapStyle').addEventListener('change', (e) => {
      scene.caption = scene.caption || { text: '자막을 적어요', position: 'bottom-center', style: e.target.value };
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
    if ($('inspTitleFont')) {
      $('inspTitleFont').addEventListener('change', (e) => {
        const fontId = e.target.value || 'default';
        scene.fontFamily = fontId;
        if (scene.titleOverlay) scene.titleOverlay.fontFamily = fontId;
        renderSceneCanvas();
        renderSceneInspector();
      });
    }
    if ($('inspCapFont')) {
      $('inspCapFont').addEventListener('change', (e) => {
        const capFont = e.target.value;
        if (capFont) {
          scene.captionFontFamily = capFont;
          if (scene.caption) scene.caption.fontFamily = capFont;
        } else {
          delete scene.captionFontFamily;
          if (scene.caption) delete scene.caption.fontFamily;
        }
        renderSceneCanvas();
        renderSceneInspector();
      });
    }
    if ($('btnApplyFontAll')) {
      $('btnApplyFontAll').addEventListener('click', () => {
        const titleFont = $('inspTitleFont')?.value || 'default';
        const capFont = $('inspCapFont')?.value || '';
        tl.fontFamily = titleFont;
        if (capFont) tl.captionFontFamily = capFont;
        else delete tl.captionFontFamily;

        (tl.scenes || []).forEach((s) => {
          s.fontFamily = titleFont;
          if (s.titleOverlay) s.titleOverlay.fontFamily = titleFont;
          if (capFont) {
            s.captionFontFamily = capFont;
            if (s.caption) s.caption.fontFamily = capFont;
          } else {
            delete s.captionFontFamily;
            if (s.caption) delete s.caption.fontFamily;
          }
        });

        renderSceneCanvas();
        renderSceneInspector();
        toast('글씨체를 전체 장면에 적용했어요. 상단 저장 버튼을 눌러 반영해요');
      });
    }
    if ($('btnUploadCustomFont') && $('customFontFileInput')) {
      $('btnUploadCustomFont').addEventListener('click', () => $('customFontFileInput').click());
      $('customFontFileInput').addEventListener('change', async (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        if (!files.length) return;
        let lastFont = null;
        for (const f of files) {
          try {
            const res = await uploadRawFile('/api/upload/fonts', f);
            if (res && res.font) lastFont = res.font;
          } catch (err) {
            toast(`${f.name} 업로드 실패: ${err.message}`, 'err');
          }
        }
        await loadCustomFonts();
        if (lastFont && lastFont.id) {
          scene.captionFontFamily = lastFont.id;
          if (scene.caption) scene.caption.fontFamily = lastFont.id;
          toast(`'${lastFont.label}' 폰트를 적용했어요. 상단 저장 버튼을 눌러 반영해요`);
        }
        renderSceneCanvas();
        renderSceneInspector();
      });
    }
    insp.querySelectorAll('[data-apply-custom-font]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fontId = btn.dataset.applyCustomFont;
        if (!fontId) return;
        scene.captionFontFamily = fontId;
        if (scene.caption) scene.caption.fontFamily = fontId;
        renderSceneCanvas();
        renderSceneInspector();
      });
    });
    insp.querySelectorAll('[data-del-custom-font]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const fileName = btn.dataset.delCustomFont;
        if (!fileName) return;
        try {
          await apiJson(`/api/fonts/${encodeURIComponent(fileName)}`, { method: 'DELETE' });
          const removedId = `custom-font:${fileName}`;
          if (tl.fontFamily === removedId) tl.fontFamily = 'default';
          if (tl.captionFontFamily === removedId) delete tl.captionFontFamily;
          (tl.scenes || []).forEach((s) => {
            if (s.fontFamily === removedId) s.fontFamily = 'default';
            if (s.captionFontFamily === removedId) delete s.captionFontFamily;
            if (s.caption?.fontFamily === removedId) delete s.caption.fontFamily;
            if (s.titleOverlay?.fontFamily === removedId) s.titleOverlay.fontFamily = 'default';
          });
          await loadCustomFonts();
          toast('폰트를 삭제했어요');
          renderSceneCanvas();
          renderSceneInspector();
        } catch (err) {
          toast(`폰트 삭제 실패: ${err.message}`, 'err');
        }
      });
    });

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
    stopClipAudioPreview();
    state.selectedSceneIdx = Math.max(0, Math.min(idx, state.timeline.scenes.length - 1));
    state.selectedPhotoIdx = 0;
    state.selectedOverlayIdx = -1;
    state.lastSlotRecommendations = [];
    state.bboxDraft = null;
    if ($('inlineEditPopover')) $('inlineEditPopover').hidden = true;
    if ($('canvasBboxOverlay')) $('canvasBboxOverlay').hidden = true;
    if ($('aiBboxPopover')) $('aiBboxPopover').hidden = true;
    renderSceneNavigator();
    renderSceneCanvas();
    renderSceneInspector();
  }

  async function loadTimeline(discardEdits = false) {
    try {
      const res = await apiJson('/api/timeline');
      if (!discardEdits && window.studioV3?.hasEdits() && res.project && state.activeProjectId===res.project) return;
      const banner = $('validationBanner');
      if (!res.exists || !res.timeline) {
        state.timeline = null;
        window.studioV3?.reset(res);
        state.lastTimelineFriendlySummary = null;
        renderSceneNavigator();
        renderSceneCanvas();
        renderSceneInspector();
        banner.hidden = true;
        return;
      }
      state.timeline = res.timeline;
      if (state.editorialReference == null && res.timeline.editorial?.templateId) {
        state.editorialReference = res.timeline.editorial.templateId;
        syncEditorialReference();
        updateBriefTemplateCard();
        renderTemplatesTab();
      }
      window.studioV3?.reset(res);
      if (res.timeline.aspectRatio) syncAspectUi(res.timeline.aspectRatio);
      state.lastTimelineFriendlySummary = res.friendlySummary || formatFriendlyValidationText(res, res.timeline);
      renderSceneNavigator();
      renderSceneCanvas();
      renderSceneInspector();
      if (res.validationOutput || state.lastTimelineFriendlySummary) {
        const hasWarns = Array.isArray(res.warnings) && res.warnings.length > 0;
        setValidationBannerContent(banner, res.valid, formatFriendlyValidationText(res, res.timeline), res.validationOutput || '', hasWarns);
      }
    } catch (e) {
      console.error('loadTimeline err', e);
    }
  }

  async function saveAndValidateTimeline() {
    if (!state.timeline) {
      toast('저장할 장면 구성이 없어요', 'err');
      return;
    }
    try {
      const res = await window.studioV3.save(true);
      state.lastTimelineFriendlySummary = res.friendlySummary || formatFriendlyValidationText(res, state.timeline);
      const banner = $('validationBanner');
      const hasWarns = Array.isArray(res.warnings) && res.warnings.length > 0;
      setValidationBannerContent(banner, res.valid, formatFriendlyValidationText(res, state.timeline), res.validationOutput || '', hasWarns);
      toast(res.valid ? '장면 구성을 저장했어요' : '확인이 필요한 항목이 있어요', res.valid ? 'ok' : 'err');
      loadStatus();
    } catch (e) {
      toast(`저장 실패: ${e.message}`, 'err');
    }
  }

  async function runFastVerify() {
    const bar = $('fastVerifyResultBar');
    const btn = $('btnFastVerify');
    if (!bar || !btn) return;
    btn.disabled = true;
    const origText = btn.querySelector('.btn-label')?.textContent || '점검';
    setBtnLabel(btn, '점검 중...');
    bar.hidden = false;
    bar.className = 'fast-verify-bar';
    bar.innerHTML = `<div class="fast-verify-head"><span class="fast-verify-title">${icon('shield-check', 'ic-sm')}<span>화면 3곳을 점검하고 있어요...</span></span></div>`;
    try {
      const res = await apiJson('/api/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stills: 3, typecheck: true, autoQuarantine: true }),
      });
      const stillsHtml = (res.stills || [])
        .map((s) => {
          const fname = s.fileName || s.filename || 'still.png';
          const baseUrl = s.url || `/api/verify/stills/${encodeURIComponent(fname)}`;
          const url = `${baseUrl}?t=${Date.now()}`;
          return `
            <div class="fast-verify-still-card" data-url="${escapeHtml(url)}" data-name="${escapeHtml(fname)}">
              <img src="${escapeHtml(url)}" alt="${escapeHtml(fname)}" class="fast-verify-thumb" />
              <div class="fast-verify-still-meta">${formatDurationKo(Number(s.sec || 0))} 지점</div>
            </div>
          `;
        })
        .join('');

      const totalSecTxt = ((res.totalMs ?? 0) / 1000).toFixed(1);
      bar.className = `fast-verify-bar ${res.ok ? 'ok' : 'err'}`;
      bar.innerHTML = `
        <div class="fast-verify-head">
          <strong class="fast-verify-title">${icon(res.ok ? 'check' : 'triangle-alert', `ic-sm ${res.ok ? 'ic-ok' : 'ic-warn'}`)}<span>${res.ok ? '문제 없음' : '점검 확인 필요'} (${totalSecTxt}초)</span></strong>
          <button type="button" class="btn btn-ghost btn-xs" id="btnCloseFastVerify">닫기</button>
        </div>
        <div class="fast-verify-meta">
          <span class="fast-verify-pill ${res.lintOk !== false ? 'hit' : ''}">구성 정상</span>
          <span class="fast-verify-pill ${res.tscOk !== false ? 'hit' : ''}">출력 준비</span>
          <span class="fast-verify-pill">미리보기 ${(res.stills || []).length}장</span>
        </div>
        ${stillsHtml ? `<div class="fast-verify-stills">${stillsHtml}</div>` : ''}
      `;
      $('btnCloseFastVerify')?.addEventListener('click', () => {
        bar.hidden = true;
      });
      bar.querySelectorAll('.fast-verify-still-card').forEach((card) => {
        card.addEventListener('click', () => openLightbox(card.dataset.name, card.dataset.url));
      });
      toast(res.ok ? `점검을 마쳤어요 (${totalSecTxt}초)` : '점검 결과를 확인해요', res.ok ? 'ok' : 'err');
    } catch (e) {
      bar.className = 'fast-verify-bar err';
      bar.innerHTML = `<div class="fast-verify-head"><strong class="fast-verify-title">${icon('circle-x', 'ic-sm ic-danger')}<span>점검 실패: ${escapeHtml(formatFriendlyErrorLine(e.message) || e.message)}</span></strong></div>`;
      toast(`점검 실패: ${e.message}`, 'err');
    } finally {
      btn.disabled = false;
      setBtnLabel(btn, origText);
    }
  }

  function setCanvasTool(tool) {
    state.canvasTool = tool === 'ai-bbox' ? 'ai-bbox' : 'move';
    if ($('btnToolMove')) $('btnToolMove').classList.toggle('active', state.canvasTool === 'move');
    if ($('btnToolAiBbox')) $('btnToolAiBbox').classList.toggle('active', state.canvasTool === 'ai-bbox');
    if ($('sceneStage1080')) {
      $('sceneStage1080').classList.toggle('tool-ai-bbox', state.canvasTool === 'ai-bbox');
    }
    if (state.canvasTool === 'move') {
      if ($('canvasBboxOverlay')) $('canvasBboxOverlay').hidden = true;
      if ($('aiBboxPopover')) $('aiBboxPopover').hidden = true;
      state.bboxDraft = null;
    } else {
      toast('화면 위를 드래그해 영역을 그려요');
    }
  }

  function closestGeneratedAspect(w, h) {
    const r = w / Math.max(1, h);
    if (r >= 1.45) return '16:9';
    if (r >= 1.15) return '4:3';
    if (r <= 0.68) return '9:16';
    if (r <= 0.88) return '3:4';
    return '1:1';
  }

  function initStoryboardControls() {
    $('btnPrevScene').addEventListener('click', () => goToScene(state.selectedSceneIdx - 1));
    $('btnNextScene').addEventListener('click', () => goToScene(state.selectedSceneIdx + 1));
    if ($('sbFilmstrip')) {
      $('sbFilmstrip').addEventListener(
        'wheel',
        (e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            $('sbFilmstrip').scrollLeft += e.deltaY;
            e.preventDefault();
          }
        },
        { passive: false }
      );
    }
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

    if ($('btnToolMove')) $('btnToolMove').addEventListener('click', () => setCanvasTool('move'));
    if ($('btnToolAiBbox')) $('btnToolAiBbox').addEventListener('click', () => setCanvasTool('ai-bbox'));

    if ($('btnToggleStageZoom')) {
      $('btnToggleStageZoom').addEventListener('click', () => {
        state.stageZoomTall = !state.stageZoomTall;
        setBtnLabel($('btnToggleStageZoom'), state.stageZoomTall ? '화면 맞춤' : '크게 보기', state.stageZoomTall ? 'minimize-2' : 'maximize-2');
        updateCanvasScale();
      });
    }

    // AI Bounding-Box Drag Handler inside Stage Canvas Box
    const canvasBox = $('sceneCanvasBox');
    let bboxDrag = null;
    if (canvasBox) {
      canvasBox.addEventListener('pointerdown', (e) => {
        if (state.canvasTool !== 'ai-bbox') return;
        if (e.target.closest('.ai-bbox-popover') || e.target.closest('.inline-edit-popover')) return;
        const stage = $('sceneStage1080');
        const tl = state.timeline;
        if (!stage || !tl?.scenes?.[state.selectedSceneIdx]) return;

        const stageRect = stage.getBoundingClientRect();
        const boxRect = canvasBox.getBoundingClientRect();
        if (e.clientX < stageRect.left || e.clientX > stageRect.right || e.clientY < stageRect.top || e.clientY > stageRect.bottom) {
          return;
        }
        e.preventDefault();
        const scale = parseFloat(stage.style.getPropertyValue('--canvas-scale')) || (stageRect.width / (tl.width || 1920));
        bboxDrag = {
          startClientX: e.clientX,
          startClientY: e.clientY,
          stageRect,
          boxRect,
          scale,
          tlW: tl.width || 1920,
          tlH: tl.height || 1080,
        };
        if ($('aiBboxPopover')) $('aiBboxPopover').hidden = true;
        const ov = $('canvasBboxOverlay');
        if (ov) {
          ov.hidden = false;
          ov.style.left = `${e.clientX - boxRect.left}px`;
          ov.style.top = `${e.clientY - boxRect.top}px`;
          ov.style.width = '4px';
          ov.style.height = '4px';
        }
      });

      window.addEventListener('pointermove', (e) => {
        if (!bboxDrag) return;
        const { startClientX, startClientY, stageRect, boxRect, scale } = bboxDrag;
        const curX = Math.max(stageRect.left, Math.min(stageRect.right, e.clientX));
        const curY = Math.max(stageRect.top, Math.min(stageRect.bottom, e.clientY));
        const leftClient = Math.min(startClientX, curX);
        const topClient = Math.min(startClientY, curY);
        const wClient = Math.max(4, Math.abs(curX - startClientX));
        const hClient = Math.max(4, Math.abs(curY - startClientY));

        const ov = $('canvasBboxOverlay');
        if (ov) {
          ov.style.left = `${leftClient - boxRect.left}px`;
          ov.style.top = `${topClient - boxRect.top}px`;
          ov.style.width = `${wClient}px`;
          ov.style.height = `${hClient}px`;
        }
        const hud = $('canvasDragHud');
        if (hud) {
          hud.hidden = false;
          hud.textContent = `생성 영역 · ${Math.round(wClient / scale)} × ${Math.round(hClient / scale)} px`;
        }
      });

      window.addEventListener('pointerup', (e) => {
        if (!bboxDrag) return;
        const { startClientX, startClientY, stageRect, boxRect, scale, tlW, tlH } = bboxDrag;
        bboxDrag = null;
        if ($('canvasDragHud')) $('canvasDragHud').hidden = true;

        const curX = Math.max(stageRect.left, Math.min(stageRect.right, e.clientX));
        const curY = Math.max(stageRect.top, Math.min(stageRect.bottom, e.clientY));
        let stX = Math.round((Math.min(startClientX, curX) - stageRect.left) / scale);
        let stY = Math.round((Math.min(startClientY, curY) - stageRect.top) / scale);
        let stW = Math.round(Math.abs(curX - startClientX) / scale);
        let stH = Math.round(Math.abs(curY - startClientY) / scale);

        if (stW < 60 || stH < 60) {
          const defSize = Math.round(Math.min(tlW, tlH) * 0.32);
          stW = defSize;
          stH = defSize;
          stX = Math.max(20, Math.min(tlW - stW - 20, Math.round((curX - stageRect.left) / scale - stW / 2)));
          stY = Math.max(20, Math.min(tlH - stH - 20, Math.round((curY - stageRect.top) / scale - stH / 2)));
          const ov = $('canvasBboxOverlay');
          if (ov) {
            ov.style.left = `${stageRect.left - boxRect.left + stX * scale}px`;
            ov.style.top = `${stageRect.top - boxRect.top + stY * scale}px`;
            ov.style.width = `${stW * scale}px`;
            ov.style.height = `${stH * scale}px`;
          }
        }

        stX = Math.max(0, Math.min(tlW - 40, stX));
        stY = Math.max(0, Math.min(tlH - 40, stY));
        stW = Math.max(80, Math.min(tlW - stX, stW));
        stH = Math.max(80, Math.min(tlH - stY, stH));
        state.bboxDraft = { x: stX, y: stY, width: stW, height: stH };

        if ($('aiBboxDimsLabel')) $('aiBboxDimsLabel').textContent = `${stW} × ${stH} px`;
        if ($('aiBboxModel')) {
          $('aiBboxModel').value = state.nbAuthMode === 'openai'
            ? (state.selectedOpenaiModel || 'gpt-image-2.5-sunburst')
            : (state.selectedGeminiModel || 'gemini-nano-banana-3');
        }
        if ($('aiBboxPopover')) $('aiBboxPopover').hidden = false;
        $('aiBboxPrompt')?.focus();
      });
    }

    if ($('btnCancelBbox')) {
      $('btnCancelBbox').addEventListener('click', () => {
        if ($('canvasBboxOverlay')) $('canvasBboxOverlay').hidden = true;
        if ($('aiBboxPopover')) $('aiBboxPopover').hidden = true;
        state.bboxDraft = null;
      });
    }

    if ($('btnRunBboxGenerate')) {
      $('btnRunBboxGenerate').addEventListener('click', async () => {
        const scene = state.timeline?.scenes?.[state.selectedSceneIdx];
        if (!scene || !state.bboxDraft) {
          toast('먼저 화면에서 영역을 드래그해요', 'err');
          return;
        }
        const prompt = ($('aiBboxPrompt')?.value || '').trim();
        if (!prompt) {
          toast('이미지 설명을 입력해요', 'err');
          $('aiBboxPrompt')?.focus();
          return;
        }
        const btn = $('btnRunBboxGenerate');
        const origTxt = btn.querySelector('.btn-label')?.textContent || '이 영역에 생성';
        btn.disabled = true;
        setBtnLabel(btn, '이미지 생성 중...');
        try {
          const model = $('aiBboxModel')?.value || state.selectedGeminiModel || 'gemini-nano-banana-3';
          const isOpenai = model.startsWith('gpt-') || state.nbAuthMode === 'openai';
          const transparent = $('aiBboxTransparent')?.checked ?? true;
          const ar = closestGeneratedAspect(state.bboxDraft.width, state.bboxDraft.height);
          const res = await apiJson('/api/nanobanana/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt,
              model,
              aspectRatio: ar,
              imageSize: '1K',
              transparent,
              target: 'custom_assets',
              authMode: isOpenai ? 'openai' : state.nbAuthMode,
              provider: isOpenai ? 'openai' : 'gemini',
            }),
          });
          if (!Array.isArray(scene.imageOverlays)) scene.imageOverlays = [];
          scene.imageOverlays.push({
            id: `ov_${Date.now()}_${scene.imageOverlays.length + 1}`,
            src: res.publicSrc,
            x: state.bboxDraft.x,
            y: state.bboxDraft.y,
            width: state.bboxDraft.width,
            height: state.bboxDraft.height,
            fit: 'contain',
            opacity: 1,
            prompt,
          });
          state.selectedOverlayIdx = scene.imageOverlays.length - 1;
          setCanvasTool('move');
          renderSceneCanvas();
          renderSceneInspector();
          toast('이미지를 배치했어요');
        } catch (e) {
          toast(`영역 이미지 생성 실패: ${e.message}`, 'err');
        } finally {
          btn.disabled = false;
          setBtnLabel(btn, origTxt);
        }
      });
    }

    if ($('sceneQuickAttachInput')) {
      $('sceneQuickAttachInput').addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const scene = state.timeline?.scenes?.[state.selectedSceneIdx];
        const slotIdx = Math.max(0, state.selectedPhotoIdx || 0);
        try {
          const res = await fetch('/api/upload/scene-media', {
            method: 'POST',
            headers: { 'X-Filename': encodeURIComponent(file.name) },
            body: file,
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
          await Promise.all([loadPublicMedia(), loadMedia(), loadStatus()]);
          if (scene && state.timeline?.scenes?.includes(scene)) {
            if (typeof assignMediaToSceneSlot === 'function') {
              assignMediaToSceneSlot(scene, slotIdx, data.src, data.kind);
            } else {
              const arr = getScenePhotosArray(scene);
              if (arr[slotIdx]) {
                arr[slotIdx].src = data.src;
                arr[slotIdx].kind = data.kind;
              }
            }
            renderSceneNavigator();
            renderSceneCanvas();
            renderSceneInspector();
            toast(`사진 첨부 완료: ${data.name}`);
          }
        } catch (err) {
          toast(`사진 첨부 실패: ${err.message}`, 'err');
        } finally {
          e.target.value = '';
        }
      });
    }

    $('btnFitDuration').addEventListener('click', () => {
      const tl = state.timeline;
      if (!tl?.scenes?.length) return;
      const target = getConfiguredDurationSec() ?? state.audioDurationSec;
      if (!target) {
        toast('먼저 왼쪽 기본 정보에서 길이를 설정해요', 'err');
        return;
      }
      const adjustable = tl.scenes.filter(s => !s.locked && !(s.editorial && s.media?.kind === 'video'));
      const fixed = tl.scenes.filter(s => !adjustable.includes(s)).reduce((a, s) => a + s.durationSec, 0);
      if (!adjustable.length || target - fixed < adjustable.length * 0.35) {
        toast('잠금과 원본 영상 구간을 보존하기 위해 길이를 바꾸지 않았어요. 장면별로 길이를 조정하세요.', 'err');
        return;
      }
      const ratio = (target - fixed) / adjustable.reduce((a, s) => a + s.durationSec, 0);
      adjustable.forEach(s => {
        s.durationSec = Math.max(1, Math.round(Math.max(s.editorial ? 0.35 : 0.8, s.durationSec * ratio) * tl.fps)) / tl.fps;
      });
      renderSceneNavigator();
      renderSceneInspector();
      toast(`전체 길이를 약 ${tl.scenes.reduce((a, s) => a + s.durationSec, 0).toFixed(1)}초로 맞췄어요. 상단 저장을 눌러 반영해요`);
    });

    if ($('btnFastVerify')) {
      $('btnFastVerify').addEventListener('click', runFastVerify);
    }
    $('btnSaveTimeline').addEventListener('click', saveAndValidateTimeline);
    $('btnQuickEditTitle').addEventListener('click', () => openInlineEdit('title'));
    $('btnQuickEditCaption').addEventListener('click', () => openInlineEdit('caption'));
    $('btnQuickRenderSceneStill').addEventListener('click', () => {
      if (!state.timeline?.scenes?.length) return;
      const fps = state.timeline.fps || 30;
      let frames = 0;
      for (let i = 0; i < state.selectedSceneIdx; i++) {
        frames += Math.max(1, Math.round(state.timeline.scenes[i].durationSec * fps));
      }
      const sec = (frames + Math.floor(state.timeline.scenes[state.selectedSceneIdx].durationSec * fps / 2)) / fps;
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
          '<div class="muted-note">아직 사진표가 없어요. 상단 소재 정리를 먼저 실행해요.</div>';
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

  // ---------- AI Image Studio (Antigravity Pro / Gemini API / OpenAI GPT Image) ----------
  const GEMINI_IMAGE_MODELS = [
    { id: 'gemini-nano-banana-3', label: '나노 바나나 3 (gemini-nano-banana-3)' },
    { id: 'gemini-neon-banana-3', label: '네온 바나나 3 (gemini-neon-banana-3)' },
    { id: 'gemini-3.1-flash-image-preview', label: '나노 바나나 3 프리뷰 (3.1 Flash Preview)' },
    { id: 'gemini-3-pro-image', label: 'Gemini 3 Pro Image (정밀 고화질)' },
    { id: 'gemini-nano-banana-2.1', label: '나노 바나나 2.1 (경량 고효율)' },
    { id: 'gemini-2.5-flash-image', label: 'Gemini 2.5 Flash Image (고속 프리뷰)' },
  ];

  const OPENAI_IMAGE_MODELS = [
    { id: 'gpt-image-2.5-sunburst', label: 'GPT Image 2.5 Sunburst (감성·고화질)' },
    { id: 'gpt-image-2.5-flare', label: 'GPT Image 2.5 Flare (라이팅·화보)' },
    { id: 'gpt-image-1.5', label: 'GPT Image 1.5 (고정밀)' },
    { id: 'gpt-image-1', label: 'GPT Image 1 (표준 안정)' },
    { id: 'gpt-image-1-mini', label: 'GPT Image 1 Mini (빠름)' },
  ];

  function populateNbModelOptions(mode) {
    const sel = $('nbModel');
    const lbl = $('nbModelLabel');
    if (!sel) return;
    const isOpenAi = mode === 'openai';
    const list = isOpenAi ? OPENAI_IMAGE_MODELS : GEMINI_IMAGE_MODELS;
    const desired = isOpenAi ? state.selectedOpenaiModel : state.selectedGeminiModel;
    sel.innerHTML = list
      .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.label)}</option>`)
      .join('');
    if (desired && list.some((m) => m.id === desired)) {
      sel.value = desired;
    } else {
      sel.value = list[0].id;
    }
    // Always keep model selector enabled across Antigravity Google Login, Gemini API, and OpenAI modes
    sel.disabled = false;
    if (lbl) {
      lbl.textContent = '모델';
    }
  }

  function syncNbAuthModeUI() {
    const mode = state.nbAuthMode || 'antigravity';
    document.querySelectorAll('[data-nb-auth]').forEach((b) => {
      b.classList.toggle('active', b.dataset.nbAuth === mode);
    });
    if ($('nbAgyAuthCard')) $('nbAgyAuthCard').hidden = mode !== 'antigravity';
    if ($('nbApiKeyDrawer')) $('nbApiKeyDrawer').hidden = mode !== 'apikey';
    if ($('nbOpenaiKeyDrawer')) $('nbOpenaiKeyDrawer').hidden = mode !== 'openai';
    populateNbModelOptions(mode);
  }

  async function refreshAntigravityAuth() {
    try {
      const s = await apiJson('/api/auth/antigravity-status');
      state.agyInstalled = Boolean(s.installed);
      state.agyLoggedIn = Boolean(s.loggedIn);
      const dot = $('agyAuthDot');
      dot.className = `agent-dot ${s.loggedIn ? 'installed' : s.installed ? 'custom' : ''}`;
      const titleText = s.loggedIn
        ? 'Antigravity Google 계정 연결됨'
        : s.installed
          ? 'Antigravity Google 계정 로그인 필요'
          : 'Antigravity 미설치';
      $('agyAuthTitle').textContent = titleText;
      const cleanSub = String(s.statusText || '')
        .replace(/\s*CLI\s*\(agy\)/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      $('agyAuthSub').textContent = cleanSub && cleanSub !== titleText ? cleanSub : '';
    } catch {
      $('agyAuthTitle').textContent = 'Antigravity 상태 확인 실패';
    }
  }

  async function loadSettings() {
    try {
      const s = await apiJson('/api/settings');
      if (s.defaultModel) state.selectedGeminiModel = s.defaultModel;
      if (s.openaiImageModel) state.selectedOpenaiModel = s.openaiImageModel;
      if (s.nbAuthMode) state.nbAuthMode = s.nbAuthMode;
      syncNbAuthModeUI();
      if ($('chkAutoLoudnorm')) {
        $('chkAutoLoudnorm').checked = s.autoLoudnorm !== false;
      }
      state.helpOnboardingSeen = Boolean(s.helpOnboardingSeen);
      if ($('helpOnboardingCard')) {
        $('helpOnboardingCard').hidden = state.helpOnboardingSeen;
      }
      if ($('apiKeyStatusText')) {
        $('apiKeyStatusText').textContent = s.hasApiKey
          ? `저장된 Gemini 키: ${s.apiKeyMasked}`
          : '저장된 키 없음 (환경변수 GEMINI_API_KEY 또는 아래 입력)';
      }
      if ($('openaiKeyStatusText')) {
        $('openaiKeyStatusText').textContent = s.hasOpenaiKey
          ? `저장된 OpenAI 키: ${s.openaiKeyMasked}`
          : '저장된 키 없음 (환경변수 OPENAI_API_KEY 또는 아래 입력)';
      }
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
          .filter((f) => (f.name.startsWith('nb_') || f.name.startsWith('gpt_')) && f.kind === 'image')
          .map((f) => ({
            ...f,
            badge: f.name.startsWith('gpt_') ? 'GPT Image' : '나노/네온바나나3',
            isCutout: false,
          })),
      ];
      const host = $('nbGallery');
      if (!items.length) {
        host.innerHTML = '<div class="muted-note">생성된 이미지가 없어요.</div>';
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

    if ($('nbModel')) {
      $('nbModel').addEventListener('change', () => {
        const val = $('nbModel').value;
        if (state.nbAuthMode === 'openai') {
          state.selectedOpenaiModel = val;
          apiJson('/api/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ openaiImageModel: val }),
          }).catch(() => {});
        } else {
          state.selectedGeminiModel = val;
          apiJson('/api/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ defaultModel: val }),
          }).catch(() => {});
        }
      });
    }

    $('btnAgyLogin').addEventListener('click', async () => {
      try {
        const res = await apiJson('/api/auth/antigravity-login', { method: 'POST' });
        toast(res.message || '브라우저에서 로그인을 마친 뒤 새로고침을 눌러요');
      } catch (e) {
        toast(`로그인 실행 실패: ${e.message}`, 'err');
      }
    });
    $('btnAgyRefresh').addEventListener('click', refreshAntigravityAuth);
    $('btnAgyLogout').addEventListener('click', async () => {
      await apiJson('/api/auth/antigravity-logout', { method: 'POST' });
      toast('로그아웃했어요');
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
        toast('Gemini API 키를 입력해요', 'err');
        return;
      }
      await apiJson('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geminiApiKey: key, defaultModel: state.selectedGeminiModel || $('nbModel').value }),
      });
      $('geminiApiKeyInput').value = '';
      toast('Gemini API 키를 저장했어요');
      loadSettings();
    });

    $('btnClearApiKey').addEventListener('click', async () => {
      await apiJson('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearApiKey: true }),
      });
      toast('Gemini API 키를 삭제했어요');
      loadSettings();
    });

    if ($('btnSaveOpenaiKey')) {
      $('btnSaveOpenaiKey').addEventListener('click', async () => {
        const key = $('openaiApiKeyInput').value.trim();
        if (!key) {
          toast('OpenAI API 키를 입력해요', 'err');
          return;
        }
        await apiJson('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ openaiApiKey: key, openaiImageModel: state.selectedOpenaiModel || $('nbModel').value }),
        });
        $('openaiApiKeyInput').value = '';
        toast('OpenAI API 키를 저장했어요');
        loadSettings();
      });
    }

    if ($('btnClearOpenaiKey')) {
      $('btnClearOpenaiKey').addEventListener('click', async () => {
        await apiJson('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clearOpenaiApiKey: true }),
        });
        toast('OpenAI API 키를 삭제했어요');
        loadSettings();
      });
    }

    $('btnNbGenerate').addEventListener('click', async () => {
      const prompt = $('nbPrompt').value.trim();
      if (!prompt) {
        toast('이미지 설명을 입력해요', 'err');
        return;
      }
      const btn = $('btnNbGenerate');
      btn.disabled = true;
      setBtnLabel(btn, '생성 중...');
      try {
        const res = await apiJson('/api/nanobanana/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt,
            provider: state.nbAuthMode,
            authMode: state.nbAuthMode,
            model: $('nbModel').value,
            aspectRatio: $('nbAspect').value === 'project' ? (state.aspectRatio || '16:9') : $('nbAspect').value,
            imageSize: $('nbSize').value,
            transparent: $('chkNbTransparent').checked,
            target: $('nbTarget').value,
          }),
        });
        toast(`이미지를 만들었어요: ${res.filename}`);
        await Promise.all([loadNbGallery(), loadMedia(), loadStatus()]);
      } catch (e) {
        toast(`이미지 생성 실패: ${e.message}`, 'err');
      } finally {
        btn.disabled = false;
        setBtnLabel(btn, '이미지 생성');
      }
    });
  }

  // ---------- Jobs, Plain-Korean AI Options & Live Logs ----------
  function editorialReferences() {
    return [
      ...state.templatesCatalog.map(t => ({ id: t.id, name: t.name_ko, image: t.preview_image, description: t.description_ko })),
      ...state.customTemplates.map(t => ({ id: 'custom:' + t.slug, name: t.nameKo || t.slug,
        image: '/api/custom-templates/' + encodeURIComponent(t.slug) + '/preview.jpg',
        description: [t.descriptionKo, t.stylePrompt].filter(Boolean).join(' ') })),
    ];
  }

  function selectedTemplate() {
    return (state.editorialMode ? state.editorialReference : null) ?? state.templateId ?? 'auto';
  }

  function syncEditorialReference() {
    const refs = editorialReferences();
    const select = $('editorialReference');
    const id = selectedTemplate();
    select.replaceChildren(new Option('참고 없음 · 원본에 맞춤', 'auto'), ...refs.map(t => new Option(t.name, t.id)));
    const item = refs.find(t => t.id === id);
    if (id !== 'auto' && !item) select.add(new Option('참고할 템플릿을 다시 선택하세요', id));
    select.value = id;
    const thumbnail = $('openReference');
    thumbnail.innerHTML = icon('layout-grid');
    if (item?.image) {
      const img = new Image();
      img.alt = item.name;
      img.onerror = () => {
        if (thumbnail.contains(img)) {
          thumbnail.innerHTML = icon('layout-grid');
          $('editorialHint').textContent = '대표 이미지 미리보기를 읽지 못했어요. 편집 시에도 열리지 않으면 설명과 원본으로 진행합니다.';
        }
      };
      thumbnail.replaceChildren(img);
      img.src = item.image;
    }
    $('editorialHint').textContent = state.selectedAgentId !== 'codex'
      ? '이 모드는 Codex를 지원합니다. 위의 에이전트 메뉴에서 Codex를 선택하세요.'
      : item ? 'Codex가 이미지와 설명을 연출에 참고하고, 원본에서 장면과 이야기를 고릅니다.'
             : 'Codex가 원본에서 이야기를 찾아 편집본과 MP4를 저장합니다. 음악은 선택 사항입니다.';
    thumbnail.title = item?.description || '템플릿 갤러리 열기';
  }

  function setEditingMode(automatic) {
    state.editorialMode = automatic;
    $('modeEditorial').setAttribute('aria-pressed', String(automatic));
    $('modeClassic').setAttribute('aria-pressed', String(!automatic));
    $('editorialSetup').hidden = $('btnEditorialAuto').hidden = !automatic;
    $('classicOptions').hidden = $('classicPrompts').hidden = $('btnRunAgent').hidden = automatic;
    $('chkAutoApprove').closest('label').hidden = automatic;
    $('customAgentWrap').hidden = automatic || state.selectedAgentId !== 'custom';
    $('agentPromptInput').placeholder = automatic ? '원하는 장면이나 편집 방향 (선택 사항)' : '원하는 구성을 적어요 (Ctrl+Enter)';
    $('briefDurationMode').options[0].text = automatic ? '원본에 맞춰 AI가 결정' : '배경음악 길이에 자동 맞춤';
    syncEditorialReference();
    updateDurationWarnings();
    updateBriefTemplateCard();
    renderTemplatesTab();
    renderJobProgressUI(state.lastJob || { status: 'idle' });
  }

  function selectReference(id, ratio) {
    state.editorialReference = id;
    if (ratio) syncAspectUi(ratio);
    syncEditorialReference();
    updateBriefTemplateCard();
    renderTemplatesTab();
  }

  // Snapshot the request before showing consent. The local server checks the
  // project and file list again before starting analysis.
  async function prepareEditorialJob() {
    if (state.selectedAgentId !== 'codex') {
      $('btnAgentMenuToggle').click();
      throw Error('상단에서 Codex를 선택해 주세요. 설치나 로그인이 필요하면 AI 설정을 여세요.');
    }
    const opts = collectAiOptions();
    if (Number.isNaN(opts.targetDurationSec)) {
      $('pillDuration').click();
      throw Error($('durationError').textContent);
    }
    const locked = state.timeline?.scenes?.filter(s => s.locked).length || 0;
    if (locked && locked === state.timeline.scenes.length) throw Error('편집할 장면의 잠금을 먼저 해제하세요.');
    if (locked && state.timeline.aspectRatio !== opts.aspectRatio) throw Error('잠금 장면과 같은 화면 비율을 선택하세요.');
    const projectId = state.activeProjectId;
    const mediaNames = state.mediaFiles.map(f => f.name);
    if (!mediaNames.length) {
      $('pillMedia').click();
      throw Error('사진이나 영상을 먼저 추가하세요.');
    }
    if (mediaNames.length > 200) throw Error('한 번에 사진과 영상을 합쳐 200개까지 사용할 수 있어요.');
    const bgmNames = state.bgmPlaylist.slice(0, 1);
    const options = {
      templateId: selectedTemplate(), aspectRatio: opts.aspectRatio, audioMode: $('briefAudioMode').value,
      targetDurationSec: opts.targetDurationSec, bgmStartSec: opts.bgmStartSec,
    };
    const ref = editorialReferences().find(t => t.id === options.templateId);
    if (!ref && options.templateId !== 'auto') throw Error('선택한 템플릿을 찾지 못했어요. 연출 참고를 다시 선택하세요.');
    const brief = [
      ['briefTitle', '제목'], ['briefMainTitle', '영문 제목'], ['briefSubTitle', '부제목'],
      ['briefDateLocation', '날짜·장소'], ['briefTone', '분위기'], ['briefKeyScenes', '필수 장면'],
      ['briefOpening', '오프닝 문구'], ['briefEnding', '엔딩 문구'], ['agentPromptInput', '편집 요청'],
    ];
    const prompt = brief.filter(([id]) => $(id).value.trim()).map(([id, label]) => label + ' — ' + $(id).value.trim()).join('\n');
    if (prompt.length > 2700) throw Error('기본 정보와 요청을 합쳐 2,700자 이내로 줄여 주세요.');
    const dialog = $('editorialConsent');
    const videos = state.mediaFiles.filter(f => f.kind === 'video').length;
    $('consentSummary').textContent = [
      $('activeProjectName').textContent, '사진 ' + (mediaNames.length - videos) + '장', '영상 ' + videos + '개',
      options.aspectRatio, durationText(), $('briefAudioMode').selectedOptions[0].text,
      bgmNames.length ? '첫 곡 사용 · ' + bgmNames[0] : '배경음악 없음', locked ? '잠금 ' + locked + '개' : '',
    ].filter(Boolean).join(' · ');
    $('consentFiles').textContent = [...mediaNames, ...bgmNames].join('\n');
    $('consentTextBox').hidden = !prompt;
    $('consentText').textContent = prompt;
    $('consentReference').replaceChildren();
    if (ref) {
      const img = new Image();
      img.alt = '대표 이미지 없음 · 설명으로 진행';
      img.src = ref.image;
      const info = document.createElement('div');
      info.textContent = ref.name + ' · ' + ref.description;
      $('consentReference').append(img, info);
    }
    dialog.returnValue = 'cancel';
    dialog.showModal();
    await new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
    if (dialog.returnValue !== 'agree') return null;
    return { action: 'editorial-pipeline', agentId: 'codex', projectId, mediaNames, bgmNames, options, prompt, editorialConsent: true };
  }

  const isEditorialJob = job => job?.label === 'Codex 원본 기반 자동 편집';

  function updateEditorialJob(job, lines) {
    const active = isEditorialJob(job);
    const busy = active && job.status === 'running';
    for (const id of ['centerTab-storyboard', 'centerTab-templates', 'studioPlan', 'modeClassic', 'modeEditorial', 'editorialSetup']) {
      $(id).inert = busy;
    }
    document.querySelector('.pane-left').inert = busy;
    const panel = $('editorialNotices');
    if (active) {
      for (const line of lines) {
        if (line.text.includes('=== 작업 시작:')) state.editorialNotices.clear();
        if (line.text.startsWith('[안내]')) state.editorialNotices.add(line.text.slice(4).trim());
      }
      panel.textContent = [...state.editorialNotices].join('\n');
    }
    panel.hidden = !active || !state.editorialNotices.size;
  }

  function collectAiOptions() {
    return {
      beatSync: $('optBeatSync').checked,
      autoCaptions: $('optAutoCaptions').checked,
      decorations: $('optDecorations').checked,
      cutoutHighlight: $('optCutoutHighlight').checked,
      pace: $('optPaceSelect').value,
      targetDurationSec: getConfiguredDurationSec(),
      bgmStartSec: state.bgmStartSec ?? null,
      templateId: state.templateId || 'auto',
      aspectRatio: state.aspectRatio || '16:9',
    };
  }

  function appendLogLine(lineObj) {
    const logEl = $('consoleLog');
    if (!logEl) return;
    const nearBottom = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 60;
    const div = document.createElement('div');
    div.className = `log-line ${lineObj.level || ''}`;
    div.textContent = lineObj.text;
    logEl.appendChild(div);
    while (logEl.children.length > 600) logEl.removeChild(logEl.firstChild);
    state.totalLogLines = logEl.children.length;
    if ($('logCountBadge')) $('logCountBadge').textContent = `${state.totalLogLines}줄`;
    if (nearBottom) logEl.scrollTop = logEl.scrollHeight;
  }

  async function pollLogs() {
    const token = Symbol('log poll');
    state.logToken = token;
    try {
      const res = await apiJson(`/api/logs?since=${state.logSeq}`);
      if (state.logToken !== token) return;
      updateEditorialJob(res.job, res.lines || []);
      if (Array.isArray(res.lines) && res.lines.length) res.lines.forEach(appendLogLine);
      if (typeof res.nextSeq === 'number') state.logSeq = res.nextSeq;

      const wasRunning = state.isJobRunning;
      const job = res.job;
      if (job) {
        state.isJobRunning = job.status === 'running';
        renderJobProgressUI(job);
        $('btnStopJob').disabled = !state.isJobRunning;
        $('btnRunAgent').disabled = state.isJobRunning;
        $('btnEditorialAuto').disabled = state.isJobRunning;
      } else {
        state.isJobRunning = false;
        renderJobProgressUI({ status: 'idle', progressPct: 0 });
        $('btnStopJob').disabled = true;
        $('btnRunAgent').disabled = false;
        $('btnEditorialAuto').disabled = false;
      }

      if (wasRunning && !state.isJobRunning) {
        const editorial = isEditorialJob(job);
        const success = job?.status === 'succeeded';
        if (success && editorial) state.selectedSceneIdx = state.selectedPhotoIdx = 0;
        const completed = success ? state.requestedRender : null;
        state.requestedRender = null;
        await refreshWorkspace(success, completed);
        if (job?.status === 'succeeded') {
          const scCount = state.timeline?.scenes?.length || 0;
          if (editorial) {
            document.querySelector('[data-center-tab="preview"]').click();
            if (!scCount || !state.timeline?.editorial?.outputName || $('outputSelect').value !== state.timeline.editorial.outputName) {
              toast('새 편집본과 MP4를 화면에 불러오지 못했어요. 프로젝트를 다시 열고 복원 목록과 출력 폴더를 확인하세요.', 'err');
              return;
            }
            toast(`편집본과 MP4를 저장했어요. ${scCount}개 장면을 장면 편집에서 수정할 수 있습니다.`);
            return;
          }
          toast(
            scCount > 0
              ? `완료: ${job.label} (장면 ${scCount}개 반영)`
              : `완료: ${job.label}`
          );
        } else if (job?.status === 'failed') {
          toast('작업이 멈췄어요. 안내 내용을 확인해요', 'err');
        }
      }
    } catch {
      // ignore transient shutdown polling errors
    } finally {
      if (state.logToken === token) {
        clearTimeout(state.pollTimer);
        state.pollTimer = setTimeout(pollLogs, state.isJobRunning ? 400 : 1800);
      }
    }
  }

  async function startJob(payload) {
    try {
      if (state.isJobRunning) throw Error('현재 작업이 끝난 뒤 다시 시도하세요.');
      if (payload.action === 'editorial-pipeline') {
        if ($('editorialConsent').open) return;
        payload = await prepareEditorialJob();
        if (!payload) return;
      }
      if(state.selectedAgentId==='local'){
        if(payload.action==='full-pipeline')payload.action='local-create';
        if(['agent','create-custom-template'].includes(payload.action)){toast('AI 설정에서 로그인한 도구를 선택해 주세요','err');return;}
      }
      if(payload.action==='local-create'&&state.timeline&&!confirm('잠긴 장면은 유지하고 나머지 장면을 다시 구성할까요? 이전 저장본은 복원 메뉴에 남아요.'))return;
      if(['agent','full-pipeline','create-custom-template'].includes(payload.action)&&!confirm('선택한 에이전트가 프로젝트의 자료와 요청을 외부 서비스로 전송할 수 있습니다. 구독 또는 API 요금이 적용될 수 있습니다. 계속할까요?'))return;
      if(!(await window.studioV3.beforeJob(payload)))return;
      if (
        ['agent', 'local-create', 'full-pipeline', 'create-custom-template', 'render-draft', 'render-final'].includes(
          payload.action
        ) && !(payload.action.startsWith('render-') && state.timeline?.scenes?.some(s => s.editorial))
      ) {
        const offset = state.bgmStartSec == null ? '' : ' · 시작 ' + state.bgmStartSec + '초';
        appendLogLine({ level: 'info', text: '길이: ' + durationText() + offset });
        if (!(await saveBrief(true))) throw Error('기본 정보를 저장하지 못했어요. 길이와 장면 구성을 확인하세요.');
      }
      const fullPayload = payload.action === 'editorial-pipeline' ? payload : {
        agentId: state.selectedAgentId,
        customTemplate: $('customAgentInput').value.trim(),
        autoApprove: $('chkAutoApprove').checked,
        options: collectAiOptions(),
        ...payload,
      };
      const requestedRender = payload.action.startsWith('render-') ? {
        action: payload.action, project: state.activeProjectId,
        priorFiles: new Set(state.outputs.map(f => f.name)),
        draft: payload.action === 'render-draft' ? structuredClone(state.timeline) : null,
      } : null;
      const res = await apiJson('/api/jobs/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(payload.action === 'editorial-pipeline' ? { 'X-Recap-Editorial': '1' } : {}) },
        body: JSON.stringify(fullPayload),
      });
      state.requestedRender = requestedRender;
      state.isJobRunning = true;
      updateEditorialJob({status: 'running', label: res.label}, []);
      $('btnStopJob').disabled = false;
      $('btnRunAgent').disabled = true;
      $('btnEditorialAuto').disabled = true;
      renderJobProgressUI({
        status: 'running',
        label: res.label || '진행 중',
        stepName: res.label || '작업을 시작하고 있어요...',
        stepIndex: 1,
        stepTotal: 1,
        progressPct: 4,
        subDetail: '작업을 준비하고 있어요...',
        elapsedMs: 0,
      });
      toast(`시작: ${res.label}`);
      clearTimeout(state.pollTimer);
      pollLogs();
    } catch (e) {
      toast(`실행 불가: ${e.message}`, 'err');
    }
  }

  function initControls() {
    $('modeEditorial').onclick = () => setEditingMode(true);
    $('modeClassic').onclick = () => setEditingMode(false);
    $('editorialReference').onchange = e => selectReference(e.target.value);
    $('openReference').onclick = () => document.querySelector('[data-center-tab="templates"]').click();
    $('btnLoadDemo').addEventListener('click', () => startJob({ action: 'demo' }));
    $('btnHeroDemo').addEventListener('click', () => startJob({ action: 'demo' }));
    $('btnHeroFullAuto').addEventListener('click', () =>
      startJob({
        action: state.editorialMode ? 'editorial-pipeline' : 'full-pipeline',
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

    $('btnClearLogs').addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if ($('consoleLog')) $('consoleLog').innerHTML = '';
      state.totalLogLines = 0;
      if ($('logCountBadge')) $('logCountBadge').textContent = '0줄';
    });

    document.querySelectorAll('[data-quick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-quick]').forEach((b) => b.classList.toggle('active', b === btn));
        const key = btn.dataset.quick;
        if (key === 'full') {
          const typedPrompt = $('agentPromptInput').value.trim();
          startJob({
            action: 'full-pipeline',
            prompt:
              typedPrompt ||
              '올린 사진과 음악을 분석해서 기본 정보 분위기에 어울리는 감성 회고 영상을 완성해줘.',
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

    $('btnEditorialAuto').addEventListener('click', () => {
      startJob({ action: 'editorial-pipeline' });
    });
    $('btnRunAgent').addEventListener('click', () => {
      const prompt = $('agentPromptInput').value.trim();
      if (!prompt) {
        toast('요청할 내용을 입력해요', 'err');
        return;
      }
      startJob({ action: 'agent', prompt });
    });

    $('agentPromptInput').addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        $(state.editorialMode ? 'btnEditorialAuto' : 'btnRunAgent').click();
      }
    });

    $('btnStopJob').addEventListener('click', async () => {
      await apiJson('/api/jobs/stop', { method: 'POST' });
      toast('작업 중지를 요청했어요');
    });

    $('customAgentInput').addEventListener('change', () => {
      apiJson('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customAgentTemplate: $('customAgentInput').value.trim() }),
      }).catch(() => {});
    });

    if ($('chkAutoLoudnorm')) {
      $('chkAutoLoudnorm').addEventListener('change', async () => {
        const enabled = $('chkAutoLoudnorm').checked;
        try {
          await apiJson('/api/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ autoLoudnorm: enabled }),
          });
          toast(enabled ? '음량 자동 보정을 켰어요' : '음량 자동 보정을 껐어요');
        } catch (e) {
          toast(`설정 저장 실패: ${e.message}`, 'err');
        }
      });
    }

    $('btnShutdownApp').addEventListener('click', async () => {
      try {
        await apiJson('/api/shutdown', { method: 'POST' });
        toast('서버를 종료해요');
      } catch {
        toast('서버가 이미 종료됐어요');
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
      if (e.key === 'F1') {
        e.preventDefault();
        if (typeof window.__recapToggleHelp === 'function') window.__recapToggleHelp();
        return;
      }
      if (e.key === 'Escape') {
        if (state.helpInspectorActive && typeof window.__recapExitInspector === 'function') {
          window.__recapExitInspector();
          return;
        }
        if ($('helpGuideDrawer') && !$('helpGuideDrawer').hidden && typeof window.__recapCloseHelp === 'function') {
          window.__recapCloseHelp();
          return;
        }
        $('lightboxModal').hidden = true;
        $('projectModal').hidden = true;
        $('ytModal').hidden = true;
        $('inlineEditPopover').hidden = true;
        if ($('agentDropdownMenu')) $('agentDropdownMenu').hidden = true;
        if ($('btnAgentMenuToggle')) $('btnAgentMenuToggle').setAttribute('aria-expanded', 'false');
        if ($('topbarHelpMenu')) $('topbarHelpMenu').hidden = true;
        if ($('btnTopbarHelp')) $('btnTopbarHelp').setAttribute('aria-expanded', 'false');
        if ($('topbarMoreMenu')) $('topbarMoreMenu').hidden = true;
        if ($('btnTopbarMore')) $('btnTopbarMore').setAttribute('aria-expanded', 'false');
      }
    });
  }

  // ---------- Templates (12x) & Aspect Ratios (4x) ----------
  function syncAspectUi(aspect) {
    state.aspectRatio = aspect || state.aspectRatio || '16:9';
    document.querySelectorAll('#briefAspectGrid .aspect-card').forEach((c) => {
      c.classList.toggle('active', c.dataset.aspect === state.aspectRatio);
    });
    document.querySelectorAll('#tplAspectQuickBar .aspect-mini-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.aspectVal === state.aspectRatio);
    });
    document.querySelectorAll('#sbAspectQuickBar .aspect-mini-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.sbAspect === state.aspectRatio);
    });
    updateDurationWarnings();
  }

  function updateBriefTemplateCard() {
    const nameEl = $('briefTplName');
    const metaEl = $('briefTplMeta');
    const swatchEl = $('briefTplSwatch');
    if (!nameEl || !metaEl || !swatchEl) return;

    const chosen = selectedTemplate();
    const isAuto = !chosen || chosen === 'auto';
    const recId = state.templateAnalysis?.recommended_template_id;
    const effectiveId = isAuto ? (recId || 'blue-postcard') : chosen;
    const spec = state.templatesCatalog.find((t) => t.id === effectiveId);
    const customKey = effectiveId.startsWith('custom:') ? effectiveId.slice('custom:'.length) : effectiveId;
    const customSpec = (state.customTemplates || []).find((ct) => ct.slug === customKey || ct.id === effectiveId);

    if (isAuto) {
      nameEl.textContent = state.editorialMode ? '참고 없음 · 원본에 맞춤' : spec ? `자동 추천 · ${spec.name_ko}` : '자동 추천';
      metaEl.textContent = `비율 ${state.aspectRatio}`;
    } else if (customSpec) {
      nameEl.textContent = customSpec.nameKo || customSpec.slug;
      metaEl.textContent = `맞춤 스타일 · 비율 ${state.aspectRatio}`;
    } else if (spec) {
      nameEl.textContent = spec.name_ko;
      metaEl.textContent = `${spec.subtitle_ko} · 비율 ${state.aspectRatio}`;
    } else {
      nameEl.textContent = chosen;
      metaEl.textContent = `비율 ${state.aspectRatio}`;
    }

    const customThumb = customSpec?.previewImage || customSpec?.previewUrl;
    swatchEl.style.removeProperty('--tpl-bg');
    if (isAuto) {
      // 자동 추천 상태에서는 단색 강조 사각형 대신 중립 아이콘 표시
      swatchEl.innerHTML = icon('layout-grid');
    } else if (customThumb) {
      swatchEl.innerHTML = `<img src="${escapeHtml(customThumb)}" alt="${escapeHtml(customSpec.nameKo || '')}" class="brief-tpl-thumb" />`;
    } else if (spec?.preview_image) {
      swatchEl.innerHTML = `<img src="${escapeHtml(spec.preview_image)}" alt="${escapeHtml(spec.name_ko || '')}" class="brief-tpl-thumb" />`;
    } else {
      swatchEl.innerHTML = icon('layout-grid');
    }
  }

  function buildTemplateMiniPreviewHtml(t) {
    const bg = t.bg_hex || '#161b26';
    const imgUrl = t.preview_image || '';
    const zoomTitle = `${t.name_ko || ''} — ${t.subtitle_ko || t.name_en || ''}`;

    return `
      <div class="tpl-preview-box" style="--tpl-bg:${bg};">
        ${
          imgUrl
            ? `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(t.name_ko)}" class="tpl-preview-img" loading="lazy" />`
            : ''
        }
        <div class="tpl-preview-scrim"></div>
        ${
          imgUrl
            ? `<button type="button" class="tpl-zoom-btn" data-zoom-title="${escapeHtml(zoomTitle)}" data-zoom-url="${escapeHtml(imgUrl)}" title="크게 보기" aria-label="템플릿 미리보기 확대">${icon('maximize-2', 'ic-sm')}<span class="btn-label">크게</span></button>`
            : ''
        }
        <div class="tpl-preview-caption">${escapeHtml(t.subtitle_ko || t.name_en)}</div>
      </div>
    `;
  }

  function renderCustomTemplatesBlock(cat) {
    const customList = state.customTemplates || [];
    const badgeEl = $('customTplCountBadge');
    const secCountEl = $('customTplSectionCount');
    const secEl = $('customTemplatesSection');
    const cGrid = $('customTemplateGrid');
    if (badgeEl) badgeEl.textContent = String(customList.length);
    if (secCountEl) secCountEl.textContent = String(customList.length);
    if (!secEl || !cGrid) return;

    const showSection = cat === 'custom' || customList.length > 0;
    secEl.hidden = !showSection;
    if (!showSection) return;

    if (!customList.length) {
      cGrid.innerHTML =
        '<div class="muted-note tpl-empty-note">저장된 내 템플릿이 없어요. 위에서 새 템플릿을 만들거나 현재 구성을 보관해요.</div>';
      return;
    }

    const ratios = ['16:9', '9:16', '4:5', '1:1'];
    cGrid.innerHTML = customList
      .map((ct) => {
        const key = `custom:${ct.slug}`;
        const isSelected = selectedTemplate() === key || selectedTemplate() === ct.slug;
        const activeAspect = state.templateCardAspects[key] || state.aspectRatio || ct.recommendedAspect || ct.aspectRatio || '16:9';
        const previewSrc = ct.previewImage || `/api/custom-templates/${encodeURIComponent(ct.slug)}/preview.jpg?t=${encodeURIComponent(ct.createdAtMs || ct.updatedAtMs || '')}`;
        const ratioPillsHtml = ratios
          .map(
            (r) => `<button type="button" class="tpl-card-ratio-pill ${activeAspect === r ? 'active' : ''}" data-custom-slug="${escapeHtml(ct.slug)}" data-ratio="${r}">${r}</button>`
          )
          .join('');
        const compArr = ct.customComponents || ct.components || [];
        const compCount = Array.isArray(compArr) ? compArr.length : 0;
        return `
          <div class="tpl-card ${isSelected ? 'selected' : ''}">
            <div class="tpl-thumb-wrap">
              <div class="tpl-preview-box">
                <img src="${escapeHtml(previewSrc)}" alt="${escapeHtml(ct.nameKo || ct.slug)}" class="tpl-preview-img" loading="lazy" />
                <div class="tpl-preview-scrim"></div>
                <button type="button" class="tpl-zoom-btn" data-zoom-title="${escapeHtml(ct.nameKo || ct.slug)}" data-zoom-url="${escapeHtml(previewSrc)}" title="크게 보기" aria-label="템플릿 미리보기 확대">${icon('maximize-2', 'ic-sm')}<span class="btn-label">크게</span></button>
                <div class="tpl-preview-caption">${escapeHtml(ct.slug)}</div>
              </div>
              <span class="tpl-custom-badge">맞춤 스타일</span>
            </div>
            <div class="tpl-card-body">
              <div class="tpl-card-title-row">
                <span class="tpl-card-name">${escapeHtml(ct.nameKo || ct.slug)}</span>
                <span class="muted-note tpl-card-sub">${escapeHtml(ct.theme || 'custom')}</span>
              </div>
              <div class="tpl-card-desc">${escapeHtml(ct.stylePrompt || '맞춤 스타일 템플릿')}</div>
              <div class="tpl-card-aspect-row">
                <div class="tpl-card-aspect-pills">${ratioPillsHtml}</div>
                <span class="tpl-rec-aspect-note">4종 비율 가능</span>
              </div>
            </div>
            <div class="tpl-card-foot">
              <button type="button" class="btn btn-secondary btn-xs flex-1 custom-tpl-apply" data-custom-slug="${escapeHtml(ct.slug)}">${state.editorialMode ? '연출 참고' : '고정 적용'}</button>
              <button type="button" class="btn btn-ghost btn-xs btn-danger-subtle custom-tpl-del" data-custom-slug="${escapeHtml(ct.slug)}">삭제</button>
            </div>
          </div>
        `;
      })
      .join('');

    cGrid.querySelectorAll('.tpl-zoom-btn').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (b.dataset.zoomUrl) openLightbox(b.dataset.zoomTitle, b.dataset.zoomUrl);
      });
    });
    cGrid.querySelectorAll('.tpl-card-ratio-pill').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const slug = b.dataset.customSlug;
        const ratio = b.dataset.ratio;
        state.templateCardAspects[`custom:${slug}`] = ratio;
        if (state.editorialMode) return selectReference('custom:' + slug, ratio);
        renderTemplatesTab();
      });
    });
    cGrid.querySelectorAll('.custom-tpl-apply').forEach((b) => {
      b.addEventListener('click', () => {
        const slug = b.dataset.customSlug;
        const ratio = state.templateCardAspects[`custom:${slug}`] || state.aspectRatio;
        if (state.editorialMode) return selectReference('custom:' + slug, ratio);
        applyCustomTemplateBySlug(slug, ratio, true, true);
      });
    });
    cGrid.querySelectorAll('.custom-tpl-del').forEach((b) => {
      b.addEventListener('click', async () => {
        const slug = b.dataset.customSlug;
        try {
          await apiJson(`/api/custom-templates/${encodeURIComponent(slug)}`, { method: 'DELETE' });
          toast(`커스텀 템플릿 삭제됨: ${slug}`);
          await loadTemplates();
        } catch (e) {
          toast(`삭제 실패: ${e.message}`, 'err');
        }
      });
    });
  }

  function renderTemplatesTab() {
    const analysis = state.templateAnalysis;
    const ctxEl = $('tplDetectedContext');
    const sigEl = $('tplSignalsMeta');
    const topEl = $('tplTopRecommendations');
    const gridEl = $('templateGalleryGrid');
    const autoBtn = $('btnUseAutoTemplate');

    if (autoBtn) {
      const isAuto = selectedTemplate() === 'auto';
      autoBtn.classList.toggle('active-mode', isAuto);
      autoBtn.setAttribute('aria-checked', String(isAuto));
      const modeLabel = state.editorialMode ? '참고 없음' : '자동 선택';
      setBtnLabel(autoBtn, modeLabel);
      autoBtn.title = modeLabel;
      autoBtn.setAttribute('aria-label', modeLabel);
    }

    if (analysis && ctxEl && sigEl) {
      const sig = analysis.signals || {};
      ctxEl.textContent = `${sig.detected_context || '미디어 분석 완료'} (추천 비율: ${analysis.recommended_aspect || '16:9'})`;
      sigEl.textContent = `사진 ${sig.photo_count ?? 0}장 · 영상 ${sig.video_count ?? 0}개 · 세로 비율 ${Math.round((sig.portrait_ratio || 0) * 100)}% · BGM 속도 ${Math.round(sig.bpm || 108)} BPM`;
    }

    if (topEl && analysis?.top_recommendations) {
      topEl.innerHTML = analysis.top_recommendations
        .map((rec, i) => {
          const reason = (rec.reasons && rec.reasons[0]) || '';
          const isCurrent = selectedTemplate() === rec.template_id;
          const spec = (state.templatesCatalog || []).find((x) => x.id === rec.template_id);
          const thumbUrl = spec?.preview_image || '';
          return `
            <div class="tpl-rec-chip ${i === 0 ? 'top-1' : ''}">
              <div class="tpl-rec-top">
                ${thumbUrl ? `<img src="${escapeHtml(thumbUrl)}" alt="${escapeHtml(rec.name_ko)}" class="tpl-rec-thumb" loading="lazy" />` : ''}
                <div class="tpl-rec-info">
                  <div class="tpl-rec-head">
                    <span>${i === 0 ? '<span class="rec-badge">추천</span> ' : `#${i + 1} `}${escapeHtml(rec.name_ko)}</span>
                    <span class="tpl-score-pill">매칭 ${rec.score}점</span>
                  </div>
                  <div class="tpl-rec-reason">${escapeHtml(reason)}</div>
                </div>
              </div>
              <div class="tpl-rec-actions">
                <button type="button" class="btn btn-secondary btn-xs tpl-quick-apply" data-tpl-id="${escapeHtml(rec.template_id)}">
                  ${state.editorialMode ? isCurrent ? '참고 중' : '연출 참고' : isCurrent ? '선택됨 · 재생성' : '이 템플릿 적용'}
                </button>
              </div>
            </div>
          `;
        })
        .join('');

      topEl.querySelectorAll('.tpl-quick-apply').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tplId = btn.dataset.tplId;
          const ratio = state.templateCardAspects[tplId] || state.aspectRatio;
          if (state.editorialMode) return selectReference(tplId, ratio);
          applyTemplateOrAspect({ templateId: tplId, aspectRatio: ratio, regenerateTimeline: true, jumpToStoryboard: true });
        });
      });
    }

    const cat = state.templateCategoryFilter || 'all';
    renderCustomTemplatesBlock(cat);

    if (!gridEl) return;
    gridEl.hidden = cat === 'custom';
    if (cat === 'custom') return;

    const scoresMap = {};
    (analysis?.all_scores || []).forEach((s) => {
      scoresMap[s.template_id] = s;
    });
    const recId = analysis?.recommended_template_id;
    const items = (state.templatesCatalog || []).filter((t) => cat === 'all' || t.category === cat);
    const ratios = ['16:9', '9:16', '4:5', '1:1'];

    gridEl.innerHTML = items
      .map((t) => {
        const sc = scoresMap[t.id];
        const isSelected = selectedTemplate() === t.id || (!state.editorialMode && state.templateId === 'auto' && t.id === recId);
        const badgeText = t.id === recId ? `추천 · ${sc?.score ?? 90}점` : `${sc?.score ?? 65}점`;
        const tagsHtml = (t.reference_tags || []).map((tag) => `<span class="tpl-tag">${escapeHtml(tag)}</span>`).join('');
        const activeCardAspect = state.templateCardAspects[t.id] || state.aspectRatio || t.recommended_aspect || '16:9';
        const ratioPillsHtml = ratios
          .map(
            (r) => `<button type="button" class="tpl-card-ratio-pill ${activeCardAspect === r ? 'active' : ''}" data-tpl-id="${escapeHtml(t.id)}" data-ratio="${r}">${r}</button>`
          )
          .join('');
        return `
          <div class="tpl-card ${isSelected ? 'selected' : ''}" data-card-tpl="${escapeHtml(t.id)}">
            <div class="tpl-thumb-wrap">
              ${buildTemplateMiniPreviewHtml(t)}
              <span class="tpl-mini-badge">${escapeHtml(badgeText)}</span>
            </div>
            <div class="tpl-card-body">
              <div class="tpl-card-title-row">
                <span class="tpl-card-name">${escapeHtml(t.name_ko)}</span>
                <span class="muted-note tpl-card-sub">${escapeHtml(t.name_en)}</span>
              </div>
              <div class="tpl-card-desc">${escapeHtml(t.description_ko)}</div>
              <div class="tpl-tags">${tagsHtml}</div>
              <div class="tpl-card-aspect-row">
                <div class="tpl-card-aspect-pills">${ratioPillsHtml}</div>
                <span class="tpl-rec-aspect-note">추천 ${escapeHtml(t.recommended_aspect || '16:9')} · 4종 가능</span>
              </div>
            </div>
            <div class="tpl-card-foot">
              <button type="button" class="btn btn-ghost btn-xs flex-1 tpl-pick-btn" data-tpl-id="${escapeHtml(t.id)}">
                ${state.editorialMode ? isSelected ? '참고 중' : '연출 참고' : state.templateId === t.id ? '선택됨' : '선택'}
              </button>
              <button type="button" class="btn btn-secondary btn-xs flex-1 tpl-apply-btn" data-tpl-id="${escapeHtml(t.id)}" ${state.editorialMode ? 'hidden' : ''}>
                고정 적용
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    gridEl.querySelectorAll('.tpl-zoom-btn').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (b.dataset.zoomUrl) openLightbox(b.dataset.zoomTitle, b.dataset.zoomUrl);
      });
    });
    gridEl.querySelectorAll('.tpl-card-ratio-pill').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const tplId = b.dataset.tplId;
        const ratio = b.dataset.ratio;
        state.templateCardAspects[tplId] = ratio;
        applyTemplateOrAspect({ templateId: tplId, aspectRatio: ratio, regenerateTimeline: false });
      });
    });
    gridEl.querySelectorAll('.tpl-pick-btn').forEach((b) => {
      b.addEventListener('click', () => {
        const tplId = b.dataset.tplId;
        const ratio = state.templateCardAspects[tplId] || state.aspectRatio;
        applyTemplateOrAspect({ templateId: tplId, aspectRatio: ratio, regenerateTimeline: false });
      });
    });
    gridEl.querySelectorAll('.tpl-apply-btn').forEach((b) => {
      b.addEventListener('click', () => {
        const tplId = b.dataset.tplId;
        const ratio = state.templateCardAspects[tplId] || state.aspectRatio;
        applyTemplateOrAspect({ templateId: tplId, aspectRatio: ratio, regenerateTimeline: true, jumpToStoryboard: true });
      });
    });
  }

  async function loadTemplates(showToast = false) {
    try {
      const res = await apiJson('/api/templates');
      state.templatesCatalog = res.templates || [];
      state.customTemplates = res.customTemplates || [];
      state.templateAnalysis = res.analysis || null;
      if (res.activeTemplateId) state.templateId = res.activeTemplateId;
      if (res.activeAspectRatio) syncAspectUi(res.activeAspectRatio);
      syncEditorialReference();
      updateBriefTemplateCard();
      renderTemplatesTab();
      if (showToast) toast('추천 목록을 새로고침했어요');
    } catch (e) {
      console.error('loadTemplates err', e);
    }
  }

  async function applyCustomTemplateBySlug(slug, aspectRatio, regenerateTimeline = true, jumpToStoryboard = false) {
    try {
      if (state.editorialMode) return selectReference('custom:' + slug, aspectRatio);
      if (!canApplyClassicTemplate()) return;
      const res = await apiJson('/api/custom-templates/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, aspectRatio, regenerateTimeline }),
      });
      state.templateId = `custom:${slug}`;
      state.editorialReference = null;
      if (aspectRatio) syncAspectUi(aspectRatio);
      updateBriefTemplateCard();
      renderTemplatesTab();
      await Promise.all([loadTimeline(), loadStatus()]);
      toast(`템플릿을 적용했어요: ${res.template?.nameKo || slug} (${aspectRatio || state.aspectRatio})`);
      if (jumpToStoryboard) {
        const sbTab = document.querySelector('[data-center-tab="storyboard"]');
        if (sbTab) sbTab.click();
      }
    } catch (e) {
      toast(`커스텀 템플릿 적용 실패: ${e.message}`, 'err');
    }
  }

  function canApplyClassicTemplate() {
    if (state.isJobRunning) throw Error('진행 중인 작업이 끝난 뒤 적용하세요.');
    if (state.timeline?.scenes?.some(s => s.locked)) throw Error('잠긴 장면이 있어 고정 템플릿을 적용할 수 없어요. AI 자동 편집에서는 잠긴 장면을 유지합니다.');
    return !state.timeline?.scenes?.some(s => s.editorial) ||
      confirm('현재 AI 편집본에 고정 템플릿 설정을 적용할까요? 이전 편집본은 장면 편집의 복원 목록에서 열 수 있습니다.');
  }

  async function applyTemplateOrAspect({ templateId, aspectRatio, regenerateTimeline = false, jumpToStoryboard = false, clearCardOverrides = false }) {
    try {
      if (state.editorialMode) {
        if (clearCardOverrides) state.templateCardAspects = {};
        return selectReference(templateId ?? selectedTemplate(), aspectRatio);
      }
      if (!canApplyClassicTemplate()) return;
      const payload = { regenerateTimeline };
      if (templateId !== undefined) payload.templateId = templateId;
      if (aspectRatio !== undefined) payload.aspectRatio = aspectRatio;

      const res = await apiJson('/api/templates/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const prevAspect = state.aspectRatio;
      if (clearCardOverrides && aspectRatio !== undefined) {
        state.templateCardAspects = {};
      }
      if (res.templateId) state.templateId = res.templateId;
      if (templateId) state.editorialReference = null;
      if (res.aspectRatio) syncAspectUi(res.aspectRatio);
      if (isPortrait(res.aspectRatio) && !isPortrait(prevAspect)) {
        state.portraitSuggestion = getConfiguredDurationSec() === null;
      }
      updateDurationWarnings();
      if (res.resolvedTemplateId && res.aspectRatio && !clearCardOverrides) {
        state.templateCardAspects[res.resolvedTemplateId] = res.aspectRatio;
      }
      if (res.theme) selectThemeCard(res.theme);

      if (state.timeline && !res.timelineRegenerated) {
        await loadTimeline();
      } else if (res.timelineRegenerated) {
        await loadTimeline();
      }
      updateBriefTemplateCard();
      renderTemplatesTab();
      await loadStatus();

      const label = res.templateId === 'auto' ? `자동 추천 (${res.resolvedTemplateId})` : res.resolvedTemplateId;
      toast(res.timelineRegenerated ? `템플릿 적용 완료: ${label} · ${res.aspectRatio}` : `설정 저장됨: ${label} · ${res.aspectRatio}`);

      if (jumpToStoryboard) {
        const sbTab = document.querySelector('[data-center-tab="storyboard"]');
        if (sbTab) sbTab.click();
      }
    } catch (e) {
      toast(`적용 실패: ${e.message}`, 'err');
    }
  }

  function initTemplatesAndAspect() {
    document.querySelectorAll('#briefAspectGrid .aspect-card').forEach((card) => {
      card.addEventListener('click', () => {
        applyTemplateOrAspect({ aspectRatio: card.dataset.aspect, regenerateTimeline: false, clearCardOverrides: true });
      });
    });

    if ($('btnJumpTemplates')) {
      $('btnJumpTemplates').addEventListener('click', () => {
        const tab = document.querySelector('[data-center-tab="templates"]');
        if (tab) tab.click();
      });
    }

    if ($('btnReanalyzeTemplates')) {
      $('btnReanalyzeTemplates').addEventListener('click', () => loadTemplates(true));
    }

    if ($('btnUseAutoTemplate')) {
      $('btnUseAutoTemplate').addEventListener('click', () => {
        if (state.editorialMode) return selectReference('auto');
        const isAuto = !state.templateId || state.templateId === 'auto';
        const fallbackId = state.templateAnalysis?.recommended_template_id || state.templatesCatalog?.[0]?.id || 'warm-retreat';
        applyTemplateOrAspect({ templateId: isAuto ? fallbackId : 'auto', regenerateTimeline: !isAuto });
      });
    }

    if ($('btnCreateCustomTemplate')) {
      $('btnCreateCustomTemplate').addEventListener('click', () => {
        const prompt = $('customTplPrompt')?.value.trim() || '';
        const customName = $('customTplName')?.value.trim() || '';
        if (!prompt && !customName) {
          toast('템플릿 이름이나 분위기를 입력해요', 'err');
          $('customTplPrompt')?.focus();
          return;
        }
        const effectivePrompt = prompt || `${customName} 분위기의 맞춤 영상 템플릿을 만들어 주세요.`;
        startJob({
          action: 'create-custom-template',
          prompt: effectivePrompt,
          options: {
            ...collectAiOptions(),
            customName: customName || undefined,
            customAutonomous: $('chkCustomAutonomous')?.checked ?? true,
            customGenArt: $('chkCustomGenArt')?.checked ?? true,
            customAutoSave: $('chkCustomAutoSave')?.checked ?? true,
          },
        });
      });
    }

    if ($('btnSaveCurAsCustomTpl')) {
      $('btnSaveCurAsCustomTpl').addEventListener('click', async () => {
        try {
          const nameKo = $('customTplName')?.value.trim() || undefined;
          const stylePrompt = $('customTplPrompt')?.value.trim() || undefined;
          const res = await apiJson('/api/custom-templates/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nameKo, stylePrompt }),
          });
          toast(`템플릿을 보관했어요: ${res.template?.nameKo || res.template?.slug}`);
          await loadTemplates();
        } catch (e) {
          toast(`보관 실패: ${e.message}`, 'err');
        }
      });
    }

    document.querySelectorAll('#tplFilterBar [data-tpl-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.templateCategoryFilter = btn.dataset.tplCat || 'all';
        document.querySelectorAll('#tplFilterBar [data-tpl-cat]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        renderTemplatesTab();
      });
    });

    document.querySelectorAll('#tplAspectQuickBar [data-aspect-val]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyTemplateOrAspect({ aspectRatio: btn.dataset.aspectVal, regenerateTimeline: false, clearCardOverrides: true });
      });
    });

    document.querySelectorAll('#sbAspectQuickBar [data-sb-aspect]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyTemplateOrAspect({ aspectRatio: btn.dataset.sbAspect, regenerateTimeline: false, clearCardOverrides: true });
      });
    });
  }

  async function refreshWorkspace(forceReloadOutputs = false, completed = null) {
    await Promise.all([
      loadStatus(),
      loadPublicMedia(),
      loadCustomFonts(),
      loadMedia(),
      loadBgm(),
      loadAudioMap(),
      loadSheets(),
      loadTemplates(),
    ]);
    await loadTimeline();
    await loadOutputs(forceReloadOutputs, completed);
  }

  // ---------- Offline Help Drawer, Button Inspector Mode & Onboarding ----------
  function syncDynamicHelpAttrs(root = document) {
    const scope = root && typeof root.querySelectorAll === 'function' ? root : document;
    const ruleMap = [
      ['#customFontsWrap .custom-font-chip-apply, #customFontsWrap .custom-font-del-btn, #btnApplyFontAll, #inspTitleFont, #inspCapFont, #btnUploadCustomFont', 'sb.inspector-control'],
      ['#sceneInspector button, #sceneInspector input, #sceneInspector select, #sceneInspector textarea', 'sb.inspector-control'],
      ['#mediaList .btn-cutout, #mediaList .btn-del, #mediaList .media-select-chk', 'media.card-item'],
      ['#bgmList .bgm-chk, #bgmList .bgm-up, #bgmList .bgm-down, #bgmList .bgm-play, #bgmList .bgm-del', 'bgm.track-control'],
      ['#projectList .proj-switch', 'modal.proj-switch'],
      ['#projectList .proj-rename', 'modal.proj-rename'],
      ['#projectList .proj-del', 'modal.proj-del'],
      ['#ytResultsGrid button', 'modal.yt-select'],
      ['#nbGallery .nb-view-btn', 'nb.gallery-view'],
      ['#nbGallery .nb-cutout-btn', 'nb.gallery-cutout'],
      ['#templateGalleryGrid .tpl-zoom-btn, #customTemplateGrid .tpl-zoom-btn', 'templates.card-zoom'],
      ['#templateGalleryGrid .tpl-card-ratio-pill, #customTemplateGrid .tpl-card-ratio-pill', 'templates.card-ratio'],
      ['#templateGalleryGrid .tpl-apply-btn, #templateGalleryGrid .tpl-pick-btn, #customTemplateGrid .custom-tpl-apply, #tplTopRecommendations .tpl-quick-apply', 'templates.card-apply'],
      ['#customTemplateGrid .custom-tpl-del', 'templates.card-delete'],
      ['#sbFilmstrip .sb-film-item', 'sb.filmstrip-item'],
      ['#btnCloseFastVerify', 'sb.fast-verify'],
      ['#sceneStage1080 .ai-ov-del', 'sb.inspector-control'],
      ['#helpDrawerNav button, #helpDrawerBody .help-search-hit', 'help.drawer-nav'],
      ['#helpDrawerBody .help-code-copy-btn', 'help.code-copy'],
      ['.toast-action-btn, .help-solve-link', 'common.solve-link'],
    ];
    for (const [sel, hid] of ruleMap) {
      scope.querySelectorAll(sel).forEach((el) => {
        if (!el.dataset.helpId) el.dataset.helpId = hid;
      });
    }
    scope.querySelectorAll('button').forEach((btn) => {
      const txt = (btn.getAttribute('aria-label') || btn.getAttribute('title') || btn.textContent || '실행 버튼')
        .replace(/\s+/g, ' ')
        .trim();
      if (!btn.getAttribute('title')) btn.setAttribute('title', txt);
      if (!btn.getAttribute('aria-label')) btn.setAttribute('aria-label', txt);
    });
  }

  function initHelpSystem() {
    let helpCatalog = null;
    let helpCompiled = null;
    let loadPromise = null;
    let activeDocId = localStorage.getItem('recap_help_last_doc') || '01-start';
    let inspectorEntries = [];
    let activeInspectorEl = null;

    const cleanInlineText = (md) =>
      String(md || '')
        .replace(/\*\*\[([^\]]+)\]\*\*/g, '[$1]')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .trim();

    async function ensureHelpData() {
      if (helpCatalog && helpCompiled) return;
      if (!loadPromise) {
        loadPromise = Promise.all([
          apiJson('/help/catalog.json'),
          apiJson('/help/compiled.json'),
        ])
          .then(([cat, comp]) => {
            helpCatalog = cat || {};
            helpCompiled = comp || { docs: [] };
          })
          .catch(() => {
            helpCatalog = helpCatalog || {};
            helpCompiled = helpCompiled || { docs: [] };
          });
      }
      await loadPromise;
    }

    function renderDrawerNav(curId) {
      const nav = $('helpDrawerNav');
      if (!nav || !helpCompiled) return;
      nav.innerHTML = '';
      for (const doc of helpCompiled.docs || []) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `help-drawer-nav-item ${doc.id === curId ? 'active' : ''}`;
        b.dataset.helpId = 'help.drawer-nav';
        b.title = `${doc.title} 열기`;
        b.setAttribute('aria-label', doc.title);
        b.textContent = doc.title;
        b.addEventListener('click', () => openHelpDrawer(doc.id));
        nav.appendChild(b);
      }
    }

    function decorateDrawerBody(body) {
      if (!body) return;
      body.querySelectorAll('pre').forEach((pre) => {
        if (pre.parentElement?.classList.contains('help-code-wrap')) return;
        const wrap = document.createElement('div');
        wrap.className = 'help-code-wrap';
        pre.parentNode.insertBefore(wrap, pre);
        wrap.appendChild(pre);
        const cp = document.createElement('button');
        cp.type = 'button';
        cp.className = 'btn btn-ghost btn-xs help-code-copy-btn';
        cp.dataset.helpId = 'help.code-copy';
        cp.title = '명령 코드 복사';
        cp.setAttribute('aria-label', '명령 복사');
        cp.textContent = '복사';
        cp.addEventListener('click', async () => {
          const ok = await copyTextToClipboard(pre.textContent || '');
          toast(ok ? '명령을 클립보드에 복사했어요' : '명령을 복사할 수 없어요', ok ? 'ok' : 'err');
        });
        wrap.appendChild(cp);
      });
      body.querySelectorAll('[data-help-link]').forEach((a) => {
        a.addEventListener('click', (e) => {
          e.preventDefault();
          openHelpDrawer(a.dataset.helpLink || '01-start');
        });
      });
    }

    // 문서의 절마다 그림과 설명을 분리한다. 별도 검색용 DOM은 만들지 않는다.
    let chapters;
    let stepIndex = 0;
    let returnFocus;
    function guideChapters() {
      if (chapters) return chapters;
      chapters = helpCompiled.docs.map(doc => {
        const fragment = document.createElement('template');
        fragment.innerHTML = doc.html;
        const steps = [];
        const intro = [];
        for (const el of fragment.content.children) {
          if (el.tagName === 'H1') continue;
          if (el.tagName === 'H2') {
            steps.push({id: el.id, name: el.textContent, parts: [], anchors: [el.id]});
          } else if (!steps.length) intro.push(el.outerHTML);
          else {
            const step = steps.at(-1);
            if (el.id) step.anchors.push(el.id);
            if (el.tagName === 'FIGURE') step.figure = el.outerHTML;
            else step.parts.push(el.outerHTML);
          }
        }
        if (!steps.length) steps.push({id: doc.id, name: doc.title, parts: [], anchors: []});
        steps[0].parts.unshift(...intro);
        return {id: doc.id, title: doc.title, steps};
      });
      return chapters;
    }
    function toggleContents(open) {
      $('helpDrawerNav').hidden = !open;
      $('guideMenu').setAttribute('aria-expanded', String(open));
    }
    function showStep(chapter, index) {
      if (!chapter || !chapter.steps[index]) return;
      toggleContents(false);
      const step = chapter.steps[index];
      stepIndex = index;
      activeDocId = chapter.id;
      localStorage.setItem('recap_help_last_doc', activeDocId);
      localStorage.setItem('recap_help_last_step', step.id);
      $('guideTitle').textContent = ' · ' + chapter.title;
      $('helpDrawerSearch').value = '';
      $('guidePrev').disabled = index === 0 && chapter === chapters[0];
      $('guideNext').disabled = index === chapter.steps.length - 1 && chapter === chapters.at(-1);
      renderDrawerNav(activeDocId);
      const body = $('helpDrawerBody');
      body.dataset.step = chapter.id + '#' + step.id;
      body.innerHTML = (step.figure || '') + '<div class="guide-copy"><h2 id="' + escapeHtml(step.id) +
        '"><span class="guide-count">' + (index+1) + ' / ' + chapter.steps.length + '</span>' +
        escapeHtml(step.name.replace(/^\d+단계:\s*/, '')) + '</h2>' + step.parts.join('') + '</div>';
      body.scrollTop = 0;
      decorateDrawerBody(body);
      const image = body.querySelector('figure img');
      if (image) {
        image.loading = 'eager';
        image.tabIndex = 0;
        image.setAttribute('role', 'button');
        image.setAttribute('aria-label', image.alt + ' 원본 보기');
        image.title = '그림을 누르면 원본 크기로 열려요';
        image.dataset.helpId = 'help.guide-image';
        image.onclick = () => openOriginal(false);
        image.onkeydown = e => {
          if (['Enter', ' '].includes(e.key)) { e.preventDefault(); image.click(); }
        };
      }
      const dots = $('guideDots');
      dots.replaceChildren();
      chapter.steps.forEach((item, i) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'guide-dot';
        button.dataset.helpId = 'help.guide-steps';
        button.title = (i+1) + '. ' + item.name;
        button.setAttribute('aria-label', button.title);
        if (i === index) button.setAttribute('aria-current', 'step');
        button.onclick = () => showStep(chapter, i);
        dots.appendChild(button);
      });
      syncDynamicHelpAttrs(body);
    }
    function moveStep(delta) {
      const i = chapters.findIndex(c => c.id === activeDocId);
      const chapter = chapters[i];
      const next = stepIndex + delta;
      if (next < 0) showStep(chapters[i-1], (chapters[i-1]?.steps.length || 1)-1);
      else if (next >= chapter.steps.length) showStep(chapters[i+1], 0);
      else showStep(chapter, next);
    }
    async function openHelpDrawer(target = '') {
      if (state.helpInspectorActive) exitHelpInspector();
      await ensureHelpData();
      const docs = guideChapters();
      if (!docs.length) return toast('도움말을 열 수 없어요', 'err');
      const [key, anchor] = target ? String(target).split('#') : [activeDocId, localStorage.getItem('recap_help_last_step')];
      const chapter = docs.find(c => c.id === key.replace(/\.md$/i, '')) || docs[0];
      if ($('helpGuideDrawer').hidden) returnFocus = document.activeElement;
      $('helpGuideDrawer').hidden = false;
      showStep(chapter, Math.max(0, chapter.steps.findIndex(s => s.anchors.includes(anchor))));
      $('helpDrawerBody').focus();
    }
    function closeHelpDrawer() {
      if (!$('guideZoom').hidden) {
        $('guideZoom').hidden = true;
        $('helpDrawerBody').querySelector('img')?.focus();
        return;
      }
      $('helpGuideDrawer').hidden = true;
      returnFocus?.focus();
    }
    function toggleHelpDrawer() {
      if ($('helpGuideDrawer').hidden) openHelpDrawer();
      else closeHelpDrawer();
    }
    const pan = $('guidePan');
    const original = $('guideOriginal');
    let zoom = 1, panX = 0, panY = 0, drag;
    function paintZoom() {
      const maxX = Math.max(0, (original.naturalWidth * zoom - pan.clientWidth) / 2);
      const maxY = Math.max(0, (original.naturalHeight * zoom - pan.clientHeight) / 2);
      panX = Math.max(-maxX, Math.min(maxX, panX));
      panY = Math.max(-maxY, Math.min(maxY, panY));
      original.style.transform = 'translate(' + panX + 'px,' + panY + 'px) scale(' + zoom + ')';
    }
    function openOriginal(full) {
      const src = $('helpDrawerBody').querySelector('figure img')?.src;
      if (!src) return;
      $('guideZoom').hidden = false;
      $('guideZoomClose').focus();
      $('guideFull').setAttribute('aria-pressed', String(full));
      original.onload = () => {
        zoom = full ? Math.min(pan.clientWidth / original.naturalWidth, pan.clientHeight / original.naturalHeight, 1) : 1;
        panX = panY = 0;
        paintZoom();
      };
      original.src = full ? src.replace(/\.webp$/, '-full.webp') : src;
    }
    pan.addEventListener('wheel', e => {
      e.preventDefault();
      const prev = zoom;
      zoom = Math.max(0.25, Math.min(5, zoom * Math.exp(-e.deltaY * 0.0015)));
      panX += (e.clientX - pan.clientWidth / 2 - panX) * (1 - zoom/prev);
      panY += (e.clientY - pan.clientHeight / 2 - panY) * (1 - zoom/prev);
      paintZoom();
    }, {passive: false});
    pan.onpointerdown = e => { pan.setPointerCapture(e.pointerId); drag = [e.clientX-panX, e.clientY-panY]; };
    pan.onpointermove = e => { if (drag) { panX = e.clientX-drag[0]; panY = e.clientY-drag[1]; paintZoom(); } };
    pan.onlostpointercapture = () => { drag = null; };
    $('guideFull').onclick = () => openOriginal($('guideFull').getAttribute('aria-pressed') !== 'true');
    $('guideZoomClose').onclick = closeHelpDrawer;
    $('guideMenu').onclick = () => toggleContents($('helpDrawerNav').hidden);
    $('guidePrev').onclick = () => moveStep(-1);
    $('guideNext').onclick = () => moveStep(1);
    $('helpGuideDrawer').onclick = e => { if (e.target === $('helpGuideDrawer')) closeHelpDrawer(); };
    document.addEventListener('keydown', e => {
      if ($('helpGuideDrawer').hidden) return;
      if (e.key === 'Tab') {
        const host = $('guideZoom').hidden ? $('helpGuideDrawer') : $('guideZoom');
        const focusable = [...host.querySelectorAll('button:not(:disabled),input,[tabindex="0"]')].filter(el => el.getClientRects().length);
        if (document.activeElement === (e.shiftKey ? focusable[0] : focusable.at(-1))) {
          e.preventDefault();
          (e.shiftKey ? focusable.at(-1) : focusable[0]).focus();
        }
      }
      if (!$('guideZoom').hidden || e.target === $('helpDrawerSearch')) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        moveStep(e.key === 'ArrowRight' ? 1 : -1);
      }
    });


    function positionInspectorCard(rect) {
      const card = $('helpInspectorCard');
      if (!card || !rect) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const cw = Math.min(320, vw - 16);
      const ch = card.offsetHeight || 160;
      let left = rect.left;
      if (left + cw > vw - 10) left = Math.max(10, vw - cw - 10);
      let top = rect.bottom + 8;
      if (top + ch > vh - 10) top = Math.max(46, rect.top - ch - 8);
      card.style.left = `${Math.round(left)}px`;
      card.style.top = `${Math.round(top)}px`;
    }

    function showInspectorCardForElement(targetEl) {
      if (!state.helpInspectorActive || !targetEl) return;
      const hid = targetEl.dataset?.helpId;
      if (!hid) return;
      const entry = helpCatalog?.[hid];
      if (!entry) return;
      const found = inspectorEntries.find((it) => it.el === targetEl);
      const num = found ? found.num : '';

      if (activeInspectorEl && activeInspectorEl !== targetEl) {
        activeInspectorEl.classList.remove('help-inspector-active-target');
      }
      activeInspectorEl = targetEl;
      targetEl.classList.add('help-inspector-active-target');

      $('helpInspectorCardNum').textContent = String(num || '·');
      $('helpInspectorCardName').textContent = entry.name || hid;
      $('helpInspectorCardArea').textContent = entry.area || '';
      const scEl = $('helpInspectorCardSc');
      if (entry.shortcut) {
        scEl.hidden = false;
        scEl.textContent = entry.shortcut;
      } else {
        scEl.hidden = true;
        scEl.textContent = '';
      }
      $('helpInspectorCardWhat').textContent = cleanInlineText(entry.what || '');
      const howOl = $('helpInspectorCardHow');
      howOl.innerHTML = (entry.how || []).map((s) => `<li>${escapeHtml(cleanInlineText(s))}</li>`).join('');
      const linkBtn = $('helpInspectorCardLink');
      linkBtn.dataset.targetGuide = entry.guide || '01-start#areas';

      const card = $('helpInspectorCard');
      card.hidden = false;
      positionInspectorCard(targetEl.getBoundingClientRect());
    }

    function renderInspectorBadges() {
      const layer = $('helpInspectorLayer');
      if (!layer || !state.helpInspectorActive) return;
      layer.innerHTML = '';
      inspectorEntries = [];
      let n = 1;
      document.querySelectorAll('[data-help-id]').forEach((el) => {
        if (
          el.closest('#helpInspectorBanner') ||
          el.closest('#helpInspectorLayer') ||
          el.closest('#helpInspectorCard')
        ) {
          return;
        }
        const rect = el.getBoundingClientRect();
        const cs = window.getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || rect.width < 4 || rect.height < 4) return;
        const badge = document.createElement('div');
        badge.className = 'help-inspector-badge';
        badge.textContent = String(n);
        const bx = Math.max(2, Math.min(window.innerWidth - 24, rect.left - 6));
        const by = Math.max(38, Math.min(window.innerHeight - 24, rect.top - 6));
        badge.style.left = `${Math.round(bx)}px`;
        badge.style.top = `${Math.round(by)}px`;
        layer.appendChild(badge);
        inspectorEntries.push({ el, num: n });
        n += 1;
      });
    }

    async function enterHelpInspector() {
      await ensureHelpData();
      closeHelpDrawer();
      if ($('topbarHelpMenu')) $('topbarHelpMenu').hidden = true;
      if ($('btnTopbarHelp')) $('btnTopbarHelp').setAttribute('aria-expanded', 'false');
      if ($('topbarMoreMenu')) $('topbarMoreMenu').hidden = true;
      if ($('btnTopbarMore')) $('btnTopbarMore').setAttribute('aria-expanded', 'false');
      if ($('agentDropdownMenu')) $('agentDropdownMenu').hidden = true;
      if ($('btnAgentMenuToggle')) $('btnAgentMenuToggle').setAttribute('aria-expanded', 'false');

      state.helpInspectorActive = true;
      $('helpInspectorBanner').hidden = false;
      $('helpInspectorLayer').hidden = false;
      renderInspectorBadges();
    }

    function exitHelpInspector() {
      state.helpInspectorActive = false;
      if (activeInspectorEl) {
        activeInspectorEl.classList.remove('help-inspector-active-target');
        activeInspectorEl = null;
      }
      inspectorEntries = [];
      if ($('helpInspectorLayer')) {
        $('helpInspectorLayer').innerHTML = '';
        $('helpInspectorLayer').hidden = true;
      }
      if ($('helpInspectorCard')) $('helpInspectorCard').hidden = true;
      if ($('helpInspectorBanner')) $('helpInspectorBanner').hidden = true;
    }

    function markOnboardingSeen() {
      state.helpOnboardingSeen = true;
      if ($('helpOnboardingCard')) $('helpOnboardingCard').hidden = true;
      apiJson('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ helpOnboardingSeen: true }),
      }).catch(() => {});
    }

    $('btnCloseHelpDrawer')?.addEventListener('click', closeHelpDrawer);
    $('btnExitHelpInspector')?.addEventListener('click', exitHelpInspector);
    $('helpInspectorCardLink')?.addEventListener('click', () => {
      const target = $('helpInspectorCardLink')?.dataset.targetGuide || '01-start#areas';
      exitHelpInspector();
      openHelpDrawer(target);
    });

    $('btnHelpOpenGuide')?.addEventListener('click', () => openHelpDrawer());
    $('btnHelpToggleInspector')?.addEventListener('click', () => enterHelpInspector());
    $('btnHelpOpenAgents')?.addEventListener('click', () => openHelpDrawer('11-agents#claude'));
    $('btnHelpOpenShortcuts')?.addEventListener('click', () => openHelpDrawer('10-export#shortcuts'));
    $('btnHelpOpenTrouble')?.addEventListener('click', () => openHelpDrawer('12-trouble#folder-behind'));

    $('btnOnboardingOpenGuide')?.addEventListener('click', () => {
      markOnboardingSeen();
      openHelpDrawer('01-start#areas');
    });
    $('btnOnboardingInspector')?.addEventListener('click', () => {
      markOnboardingSeen();
      enterHelpInspector();
    });
    $('btnOnboardingDismiss')?.addEventListener('click', markOnboardingSeen);

    $('helpDrawerSearch')?.addEventListener('input', async () => {
      const q = ($('helpDrawerSearch')?.value || '').trim().toLowerCase();
      if (!q) {
        showStep(chapters.find(c => c.id === activeDocId), stepIndex);
        return;
      }
      await ensureHelpData();
      const body = $('helpDrawerBody');
      if (!body) return;
      toggleContents(false);
      const hits = [];
      for (const chapter of guideChapters()) {
        for (const step of chapter.steps) {
          const text = step.parts.join(' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
          if ((chapter.title + ' ' + step.name + ' ' + text).toLowerCase().includes(q)) {
            hits.push({ title: chapter.title + ' · ' + step.name, desc: text.slice(0, 96), target: chapter.id + '#' + step.id });
          }
        }
      }
      for (const [hid, entry] of Object.entries(helpCatalog || {})) {
        const hay = `${entry.name || ''} ${entry.area || ''} ${entry.what || ''} ${(entry.how || []).join(' ')}`.toLowerCase();
        if (hay.includes(q)) {
          hits.push({
            title: `${entry.name} (${entry.area})`,
            desc: cleanInlineText(entry.what || ''),
            target: entry.guide || '13-buttons',
          });
        }
      }
      body.scrollTop = 0;
      body.innerHTML = `<h1>검색 결과 (${hits.length}건)</h1>`;
      if (!hits.length) {
        const p = document.createElement('p');
        p.textContent = '일치하는 항목이 없어요. 다른 단어로 검색해 보세요.';
        body.appendChild(p);
      } else {
        for (const h of hits) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'help-search-hit';
          btn.dataset.helpId = 'help.drawer-nav';
          btn.title = `${h.title} 열기`;
          btn.setAttribute('aria-label', h.title);
          btn.innerHTML = `<strong>${escapeHtml(h.title)}</strong><span class="help-search-meta">${escapeHtml(h.desc)}</span>`;
          btn.addEventListener('click', () => {
            $('helpDrawerSearch').value = '';
            openHelpDrawer(h.target);
          });
          body.appendChild(btn);
        }
      }
      syncDynamicHelpAttrs(body);
    });

    // Inspector Mode 실행 잠금(capture-phase) 및 호버 설명 카드 표시
    document.addEventListener(
      'click',
      (e) => {
        if (!state.helpInspectorActive) return;
        if (e.target.closest('#btnExitHelpInspector') || e.target.closest('#helpInspectorCardLink')) return;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        const t = e.target.closest('[data-help-id]');
        if (t) showInspectorCardForElement(t);
      },
      true
    );
    document.addEventListener(
      'submit',
      (e) => {
        if (!state.helpInspectorActive) return;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      },
      true
    );
    document.addEventListener(
      'pointerover',
      (e) => {
        if (!state.helpInspectorActive) return;
        if (
          e.target.closest('#helpInspectorBanner') ||
          e.target.closest('#helpInspectorCard')
        ) {
          return;
        }
        const t = e.target.closest('[data-help-id]');
        if (t) showInspectorCardForElement(t);
      },
      true
    );
    document.addEventListener(
      'focusin',
      (e) => {
        if (!state.helpInspectorActive) return;
        if (
          e.target.closest('#helpInspectorBanner') ||
          e.target.closest('#helpInspectorCard')
        ) {
          return;
        }
        const t = e.target.closest('[data-help-id]');
        if (t) showInspectorCardForElement(t);
      },
      true
    );
    window.addEventListener('resize', () => {
      if (state.helpInspectorActive) renderInspectorBadges();
    });
    document.addEventListener(
      'scroll',
      () => {
        if (state.helpInspectorActive) renderInspectorBadges();
      },
      true
    );

    // 동적 렌더링 컨테이너 속성 자동 보정 Observer
    let syncQueued = false;
    const obs = new MutationObserver((muts) => {
      if (syncQueued) return;
      const needsSync = muts.some((m) => {
        const t = m.target;
        return t && !t.closest?.('#helpInspectorLayer') && !t.closest?.('#helpInspectorCard');
      });
      if (!needsSync) return;
      syncQueued = true;
      queueMicrotask(() => {
        syncQueued = false;
        syncDynamicHelpAttrs(document);
        if (state.helpInspectorActive) renderInspectorBadges();
      });
    });
    obs.observe(document.body, { childList: true, subtree: true });

    window.__recapOpenHelp = openHelpDrawer;
    window.__recapCloseHelp = closeHelpDrawer;
    window.__recapToggleHelp = toggleHelpDrawer;
    window.__recapExitInspector = exitHelpInspector;

    syncDynamicHelpAttrs(document);
  }

  async function bootstrap() {
    initTabs();
    initCanvasResizeObserver();
    initProjects();
    initBrief();
    initTemplatesAndAspect();
    initMediaBulkActions();
    initYouTubeAndBgm();
    initOutputStorageBar();
    initStoryboardControls();
    initNanoBanana();
    initControls();
    initLightbox();
    initHelpSystem();

    wireDropzone($('mediaDropzone'), $('mediaFileInput'), $('btnPickMedia'), '/api/upload/media', loadMedia);
    wireDropzone($('bgmDropzone'), $('bgmFileInput'), $('btnPickBgm'), '/api/upload/bgm', loadBgm);

    window.studioV3=window.createRecapStudio({state,apiJson,toast,goToScene,loadAgents,loadTimeline,restorePreview,startJob,renderAgents,renderSceneNavigator,escapeHtml});
    await loadAgents();
    await loadSettings();
    await loadBrief();
    await refreshWorkspace();
    syncDynamicHelpAttrs(document);
    pollLogs();
    window.studioV3.onboard();
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})();
