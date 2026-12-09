const MiB = 1024 * 1024;
export const BRAND = {
  name: 'Mudrak',
  slug: 'mudrak',
  tagline: "An online Typst editor that's easy to use. No installation.",
  siteUrl: 'https://ucorz.github.io/Mudrak/',
  sourceUrl: 'https://github.com/ucorz/Mudrak',
  hireUrl: 'https://u77w41.github.io/resume/',
  supportUrl: 'https://u77w41.github.io/support-my-work/',
  tools: [
    { id: 'gati-chitra', name: 'Gati-chitra', description: 'Draw, drag and animate Mermaid flowcharts, then save them as PNG, SVG, GIF or video.', url: 'https://u77w41.github.io/gati-chitra/' },
    { id: 'diff', name: 'Diff Checker', description: 'Fast, browser-based diff tool for text files, source code, and Jupyter notebooks.', url: 'https://u77w41.github.io/diff-checker/' },
    { id: 'anurup', name: 'ANURUP', description: 'Privacy-first photo & PDF tools for online forms', url: 'https://u77w41.github.io/anurup/' },
  ],
} as const;
export const ENGINE = { tsVersion: '0.8.0-rc4', typstVersion: '0.15.1', assetsTag: 'v0.15.1' } as const;
export const LIMITS = {
  maxFileBytes: 50 * MiB, maxEditableTextBytes: 5 * MiB, maxProjectBytes: 500 * MiB, maxFilesPerProject: 5000,
  maxPathChars: 240, maxPathDepth: 32, maxNameChars: 120,
  zipMaxEntries: 5000, zipMaxTotalBytes: 500 * MiB, zipMaxRatio: 200, zipRatioMinBytes: 1 * MiB,
  textSniffMaxBytes: 1 * MiB,
  packageMaxBytes: 30 * MiB, packagesPerProject: 50, packageBytesPerProject: 200 * MiB,
  shareMaxChars: 32000, shareMaxBytes: 1 * MiB,
} as const;
export const TIMING = { autosaveMs: 400, compileDebounceMs: 300, compileTimeoutMs: 20000, autoCompilePauseAfterKills: 3, navigationTimeoutMs: 3000, folderPollMs: 5000, safeModeResetMs: 10000, engineRestartMs: 30000, packageStallMs: 30000 } as const;
export const HISTORY = { minIntervalMs: 120000, maxPerFile: 50, maxAgeDays: 30 } as const;
export const TRASH = { maxAgeDays: 30 } as const;
export const SYNC = { autoSyncDelayMs: 5000, focusResyncMs: 60000, resumableThresholdBytes: 5 * MiB, retryAttempts: 6, retryBaseMs: 1000, retryMaxMs: 32000, tokenMarginS: 120 } as const;
export const BACKUP = { retention: 20 } as const;
export const TEXT_EXT = ['typ', 'bib', 'yml', 'yaml', 'csl', 'json', 'toml', 'csv', 'tsv', 'txt', 'md', 'xml', 'svg', 'tex', 'lua'] as const;
export const IGNORED_NAMES = ['.git', 'node_modules', '__MACOSX', '.DS_Store', 'Thumbs.db', 'desktop.ini'] as const;
export const IGNORED_PREFIX = '._';
export const THEME_KEY = 'StackColorScheme';
export const SETTINGS_KEYS = {
  layout: 'mudrak:v1:layout', dock: 'mudrak:v1:dock', wrap: 'mudrak:v1:wrap', zoom: 'mudrak:v1:zoom', invert: 'mudrak:v1:invert',
  spellcheck: 'mudrak:v1:spellcheck', fontSize: 'mudrak:v1:fontSize', currentProject: 'mudrak:v1:currentProject',
  autoPackages: 'mudrak:v1:autoPackages', autoSync: 'mudrak:v1:autoSync', googleClientId: 'mudrak:v1:googleClientId',
  driveOptIn: 'mudrak:v1:driveOptIn', bootCount: 'mudrak:v1:bootCount', safariNoticeAt: 'mudrak:v1:safariNoticeAt',
  backupRetentionConfirmed: 'mudrak:v1:backupRetentionConfirmed',
} as const;
export const DB = { name: 'mudrak', version: 1 } as const;
export const CACHE_PREFIX = 'mudrak-';
export const LOCKS = { projectPrefix: 'mudrak:project:', sync: 'mudrak:sync' } as const;
export const CHANNEL = 'mudrak';
export const LAYOUT = { explorerDefault: 248, explorerMin: 180, explorerMax: 420, splitDefault: 0.55, splitMin: 0.2, splitMax: 0.8, splitterStepPx: 16, phoneMaxWidth: 767 } as const;
export const PREVIEW = { maxRenderedPages: 12, zoomSteps: [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4], pxPerPt: 96 / 72 } as const;
export const PACKAGES = { registry: 'https://packages.typst.org/preview/', index: 'https://packages.typst.org/preview/index.json' } as const;
export const FONT_FILES = [
  'LibertinusSerif-Regular.otf', 'LibertinusSerif-Bold.otf', 'LibertinusSerif-Italic.otf', 'LibertinusSerif-BoldItalic.otf',
  'LibertinusSerif-Semibold.otf', 'LibertinusSerif-SemiboldItalic.otf',
  'NewCM10-Regular.otf', 'NewCM10-Bold.otf', 'NewCM10-Italic.otf', 'NewCM10-BoldItalic.otf',
  'NewCMMath-Regular.otf', 'NewCMMath-Book.otf', 'NewCMMath-Bold.otf',
  'DejaVuSansMono.ttf', 'DejaVuSansMono-Bold.ttf', 'DejaVuSansMono-Oblique.ttf', 'DejaVuSansMono-BoldOblique.ttf',
] as const;
