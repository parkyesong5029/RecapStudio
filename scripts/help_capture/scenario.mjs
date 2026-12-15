// Help Capture Scenarios (Recap Studio v2.8.1)
// 규칙: sleep() 금지, waitForSelector + document.fonts.ready + 이중 rAF만 사용

export const HELP_SCENARIOS = [
  {
    id: '01-start-01',
    stepNum: '1',
    highlightSelector: '.topbar-left',
    setup: async (page) => {
      await page.waitForSelector('.topbar');
      await page.click('[data-left-tab="brief"]');
      await page.click('[data-center-tab="preview"]');
      await page.waitForSelector('#leftTab-brief.active');
    },
  },
  {
    id: '01-start-02',
    stepNum: '1',
    highlightSelector: '#newProjAspect',
    setup: async (page) => {
      await page.click('#btnOpenProjectModal');
      await page.waitForSelector('#projectModal:not([hidden])');
    },
    cleanup: async (page) => {
      await page.click('#btnCloseProjectModal');
      await page.waitForSelector('#projectModal[hidden]', { state: 'attached' });
    },
  },
  {
    id: '02-first-video-01',
    stepNum: '1',
    highlightSelector: '#btnLoadDemo',
    setup: async (page) => {
      await page.click('[data-center-tab="preview"]');
      await page.click('#btnTopbarMore');
      await page.waitForSelector('#topbarMoreMenu:not([hidden]) #btnLoadDemo');
    },
    cleanup: async (page) => {
      await page.keyboard.press('Escape');
    },
  },
  {
    id: '02-first-video-02',
    stepNum: '2',
    highlightSelector: '#briefMainTitle',
    setup: async (page) => {
      await page.click('[data-left-tab="brief"]');
      await page.waitForSelector('#leftTab-brief.active #briefTitle');
    },
  },
  {
    id: '02-first-video-03',
    stepNum: '3',
    highlightSelector: '#templateGalleryGrid .tpl-card:first-child .tpl-apply-btn',
    setup: async (page) => {
      await page.click('[data-center-tab="templates"]');
      await page.waitForSelector('#centerTab-templates.active #templateGalleryGrid .tpl-card');
    },
  },
  {
    id: '02-first-video-04',
    stepNum: '4',
    highlightSelector: '#btnRenderDraft',
    setup: async (page) => {
      await page.click('[data-center-tab="preview"]');
      await page.waitForSelector('#centerTab-preview.active');
      await page.waitForSelector('#btnRenderDraft');
    },
  },
  {
    id: '03-brief-01',
    stepNum: '1',
    highlightSelector: '#briefTitle',
    setup: async (page) => {
      await page.click('[data-left-tab="brief"]');
      await page.waitForSelector('#leftTab-brief.active #briefTitle');
    },
  },
  {
    id: '04-media-01',
    stepNum: '1',
    highlightSelector: '#btnPickMedia',
    setup: async (page) => {
      await page.click('[data-left-tab="media"]');
      await page.waitForSelector('#leftTab-media.active #mediaList');
    },
  },
  {
    id: '05-bgm-01',
    stepNum: '2',
    highlightSelector: '#btnApplyBgmPlaylist',
    setup: async (page) => {
      await page.click('[data-left-tab="bgm"]');
      await page.waitForSelector('#leftTab-bgm.active #btnApplyBgmPlaylist');
    },
  },
  {
    id: '06-templates-01',
    stepNum: '1',
    highlightSelector: '#sbAspectQuickBar',
    setup: async (page) => {
      await page.click('[data-center-tab="templates"]');
      await page.waitForSelector('#centerTab-templates.active #templateGalleryGrid .tpl-card');
      await page.waitForSelector('#sbAspectQuickBar');
    },
  },
  {
    id: '07-auto-01',
    stepNum: '3',
    highlightSelector: '#btnRunAgent',
    setup: async (page) => {
      await page.click('[data-left-tab="brief"]');
      await page.click('[data-center-tab="preview"]');
      await page.waitForSelector('#agentPromptInput');
    },
  },
  {
    id: '08-scene-edit-01',
    stepNum: '1',
    highlightSelector: '#btnNextScene',
    setup: async (page) => {
      await page.click('[data-center-tab="storyboard"]');
      await page.waitForSelector('#centerTab-storyboard.active #sceneCanvasBox');
    },
  },
  {
    id: '09-image-gen-01',
    stepNum: '1',
    highlightSelector: '.nb-auth-mode-switch',
    setup: async (page) => {
      await page.click('[data-center-tab="nanobanana"]');
      await page.waitForSelector('#centerTab-nanobanana.active #btnNbGenerate');
    },
  },
  {
    id: '10-export-01',
    stepNum: '1',
    highlightSelector: '#btnPickOutputFolder',
    setup: async (page) => {
      await page.click('[data-center-tab="preview"]');
      await page.waitForSelector('#centerTab-preview.active #btnPickOutputFolder');
    },
  },
  {
    id: '11-agents-01',
    stepNum: '1',
    highlightSelector: '#agentDropdownMenu .agent-row',
    setup: async (page) => {
      await page.click('#btnAgentMenuToggle');
      await page.waitForSelector('#agentDropdownMenu:not([hidden]) .agent-row');
    },
    cleanup: async (page) => {
      await page.keyboard.press('Escape');
      await page.waitForSelector('#agentDropdownMenu[hidden]', { state: 'attached' });
    },
  },
  {
    id: 'help-drawer-preview',
    stepNum: '2',
    highlightSelector: '#guideMenu',
    setup: async (page) => {
      await page.click('[data-center-tab="preview"]');
      await page.keyboard.press('F1');
      await page.waitForSelector('#helpGuideDrawer:not([hidden]) #helpDrawerBody h2');
      await page.click('#guideMenu');
      await page.evaluate(async () => {
        const imgs = Array.from(document.querySelectorAll('#helpDrawerBody img'));
        await Promise.all(imgs.map((im) => {
          if (im.complete && im.naturalWidth > 0) return im.decode().catch(() => {});
          return new Promise((res) => {
            const done = () => im.decode().catch(() => {}).finally(res);
            im.addEventListener('load', done, { once: true });
            im.addEventListener('error', res, { once: true });
          });
        }));
      });
    },
    cleanup: async (page) => {
      await page.keyboard.press('Escape');
      await page.waitForSelector('#helpGuideDrawer[hidden]', { state: 'attached' });
    },
  },
  {
    id: 'help-inspector-preview',
    stepNum: '3',
    highlightSelector: '#helpInspectorCard',
    setup: async (page) => {
      await page.click('[data-center-tab="storyboard"]');
      await page.click('#btnTopbarHelp');
      await page.waitForSelector('#topbarHelpMenu:not([hidden]) #btnHelpToggleInspector');
      await page.click('#btnHelpToggleInspector');
      await page.waitForSelector('#helpInspectorBanner:not([hidden])');
      await page.waitForSelector('#helpInspectorLayer:not([hidden]) .help-inspector-badge');
      // 첫 번째 배지에 마우스를 올려 설명 카드 표시
      const firstTarget = await page.$('[data-help-id="topbar.render-final"]');
      if (firstTarget) {
        await firstTarget.dispatchEvent('pointerover', { bubbles: true });
        await page.waitForSelector('#helpInspectorCard:not([hidden])');
      }
    },
    cleanup: async (page) => {
      await page.keyboard.press('Escape');
      await page.waitForSelector('#helpInspectorBanner[hidden]', { state: 'attached' });
    },
  },
];
