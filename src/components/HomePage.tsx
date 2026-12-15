import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  Captions,
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Compass,
  Copy,
  FileUp,
  Film,
  Keyboard,
  LayoutGrid,
  List,
  Mic,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { WorkspaceStorageUsage } from '../services/storageDb';
import type { AspectRatio, MediaAsset, ProjectDocument, StyleTemplate } from '../types/editor';
import {
  ASPECT_RATIO_STARTERS,
  filterAndSortProjects,
  formatBytesCompact,
  formatProjectTimestamp,
  pickFallbackThumbnailForProject,
  type ProjectSortMode,
} from '../utils/projectHome';
import {
  isShowcaseProject,
  SHOWCASE_PROJECT_ID,
  SHOWCASE_SLIDE_SPECS,
} from '../utils/showcaseProject';
import {
  loadShowcaseSceneImages,
  renderShowcaseSlideScreenshots,
} from '../utils/showcaseScreenshots';
import { formatTimecode } from '../utils/timecode';
import { getTimelineDuration } from '../utils/timeline';
import { getUiCopy, type UiLocale } from '../utils/uiLocale';
import type { SidebarTab } from './ResourceSidebar';

interface HomePageProps {
  hydrated: boolean;
  projects: ProjectDocument[];
  activeProjectId: string | null;
  mediaMap: Map<string, MediaAsset>;
  templates: StyleTemplate[];
  storageUsage: WorkspaceStorageUsage;
  uiLocale: UiLocale;
  onChangeUiLocale: (locale: UiLocale) => void;
  onCreateNewProject: (aspectRatio?: AspectRatio, initialTab?: SidebarTab) => void;
  onOpenProject: (id: string) => void;
  onOpenShowcaseProject: (seekTime?: number, initialTab?: SidebarTab) => void;
  onRenameProject: (id: string, name: string) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onImportFilesStart: (files: FileList) => void;
  onOpenTemplates: () => void;
  onOpenShortcuts: () => void;
}

const SLIDE_ICONS = {
  hero: Film,
  captions: Captions,
  timeline: LayoutGrid,
  'doc-map': Compass,
  shorts: Sparkles,
} as const;

const RATIO_PREVIEW_BOX: Record<AspectRatio, string> = {
  '16:9': 'w-9 h-5',
  '9:16': 'w-4 h-7',
  '1:1': 'w-6 h-6',
  '4:5': 'w-5 h-6',
};

export const HomePage: React.FC<HomePageProps> = ({
  hydrated,
  projects,
  activeProjectId,
  mediaMap,
  templates,
  storageUsage,
  uiLocale,
  onChangeUiLocale,
  onCreateNewProject,
  onOpenProject,
  onOpenShowcaseProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onImportFilesStart,
  onOpenTemplates,
  onOpenShortcuts,
}) => {
  const copy = getUiCopy(uiLocale);
  const [activeSlide, setActiveSlide] = useState(0);
  const [autoSlide, setAutoSlide] = useState(true);
  const [sliderHovered, setSliderHovered] = useState(false);
  const [loadedSceneImages, setLoadedSceneImages] = useState<Map<string, HTMLImageElement>>(
    () => new Map()
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<ProjectSortMode>('updated-desc');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [openMenuProjectId, setOpenMenuProjectId] = useState<string | null>(null);
  const [renamingProjectId, setRenamingProjectId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteProject, setConfirmDeleteProject] = useState<ProjectDocument | null>(null);

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const heroSectionRef = useRef<HTMLElement | null>(null);
  const projectsSectionRef = useRef<HTMLElement | null>(null);
  const capabilitiesSectionRef = useRef<HTMLElement | null>(null);

  const showcaseProject = useMemo(
    () => projects.find((p) => p.id === SHOWCASE_PROJECT_ID) || null,
    [projects]
  );

  const showcaseSlides = useMemo(
    () =>
      renderShowcaseSlideScreenshots(
        showcaseProject,
        Array.from(mediaMap.values()),
        loadedSceneImages
      ),
    [showcaseProject, mediaMap, loadedSceneImages]
  );

  useEffect(() => {
    return loadShowcaseSceneImages((nextMap) => {
      setLoadedSceneImages(nextMap);
    });
  }, []);

  const filteredProjects = useMemo(
    () => filterAndSortProjects(projects, searchQuery, sortMode),
    [projects, searchQuery, sortMode]
  );

  const latestProject = projects[0] ?? null;

  useEffect(() => {
    if (!openMenuProjectId) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-project-menu]')) return;
      setOpenMenuProjectId(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenuProjectId(null);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenuProjectId]);

  useEffect(() => {
    if (!confirmDeleteProject) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConfirmDeleteProject(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmDeleteProject]);

  useEffect(() => {
    if (!autoSlide || sliderHovered) return;
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % SHOWCASE_SLIDE_SPECS.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [autoSlide, sliderHovered]);

  const startRename = (proj: ProjectDocument) => {
    setOpenMenuProjectId(null);
    setRenamingProjectId(proj.id);
    setRenameDraft(proj.name);
  };

  const commitRename = (proj: ProjectDocument) => {
    const clean = renameDraft.trim();
    if (clean && clean !== proj.name) {
      onRenameProject(proj.id, clean);
    }
    setRenamingProjectId(null);
  };

  const triggerImportPicker = () => {
    importInputRef.current?.click();
  };

  return (
    <div
      data-testid="homepage-root"
      className="h-dvh w-screen overflow-y-auto tc-scroll bg-[#0F1114] text-[#F4F5F7] select-none relative"
    >
      <input
        ref={importInputRef}
        type="file"
        multiple
        accept="video/*,audio/*,image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onImportFilesStart(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Sticky Minimal ElevenLabs-Style Top Header */}
      <header className="sticky top-0 z-30 h-14 border-b border-[#2E3138]/80 bg-[#0F1114]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          {/* Brand Wordmark (clean, zero extra subtitles) */}
          <button
            type="button"
            onClick={() => heroSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
            className="flex items-center gap-2.5 shrink-0 cursor-pointer"
          >
            <div className="w-7 h-7 rounded-lg overflow-hidden bg-[#17191D] ring-1 ring-white/15 shrink-0 flex items-center justify-center">
              <img
                src="/src/assets/images/touch_cut_logo_1796908904299.jpg"
                alt="Touch Cut"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover scale-[1.06]"
              />
            </div>
            <span className="font-semibold text-[15px] tracking-tight text-white">
              Touch Cut
            </span>
          </button>

          {/* Center Editorial Navigation */}
          <nav
            aria-label="Primary intro navigation"
            className="hidden md:flex items-center gap-6 text-xs font-medium text-zinc-400"
          >
            <button
              type="button"
              onClick={() => heroSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
              className="hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              Studio
            </button>
            <button
              type="button"
              onClick={() =>
                projectsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
              className="hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              {copy.home.projectsTitle} ({projects.length})
            </button>
            <button
              type="button"
              onClick={() =>
                capabilitiesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
              className="hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              Capabilities
            </button>
            <button
              type="button"
              onClick={onOpenTemplates}
              data-testid="home-templates-btn"
              className="hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              {copy.home.templatesNav}
            </button>
            <button
              type="button"
              onClick={onOpenShortcuts}
              data-testid="home-shortcuts-btn"
              className="hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              {copy.home.shortcutsNav}
            </button>
          </nav>

          {/* Right Controls: EN|BN + Single Primary CTA */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div
              role="group"
              aria-label="Interface language"
              className="flex items-center p-0.5 rounded-lg bg-[#17191D] border border-[#2E3138]"
            >
              <button
                type="button"
                onClick={() => onChangeUiLocale('en')}
                aria-pressed={uiLocale === 'en'}
                className={`h-6 px-2 rounded-md text-[10px] font-semibold cursor-pointer transition-colors ${
                  uiLocale === 'en'
                    ? 'bg-[#22252B] text-[#00E5D1]'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onChangeUiLocale('bn')}
                aria-pressed={uiLocale === 'bn'}
                className={`h-6 px-2 rounded-md text-[10px] font-semibold cursor-pointer transition-colors ${
                  uiLocale === 'bn'
                    ? 'bg-[#22252B] text-[#00E5D1]'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                বাং
              </button>
            </div>

            <button
              type="button"
              onClick={() => onCreateNewProject()}
              className="tc-smooth-btn h-8 px-3.5 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] text-[#090B0E] font-semibold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.4]" />
              <span>{copy.home.newProjectCta}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Editorial Intro Container */}
      <main className="relative">
        {/* Subtle Obsidian Radial Atmospheric Accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_65%_50%_at_50%_0%,rgba(0,229,209,0.09),transparent)]"
        />

        {/* Hero Proposition + Interactive Studio Console */}
        <section
          ref={heroSectionRef}
          className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-10 space-y-8"
        >
          <div className="max-w-3xl mx-auto text-center space-y-4">
            <h1
              className="font-semibold tracking-tight text-white leading-[1.08]"
              style={{ fontSize: 'clamp(2rem, 4.2vw, 3.4rem)' }}
            >
              {copy.home.introHeadline}
            </h1>
            <p className="text-sm sm:text-[15px] text-zinc-400 leading-relaxed max-w-2xl mx-auto">
              {copy.home.introSubline}
            </p>

            {/* Primary Action Row */}
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onCreateNewProject()}
                data-testid="home-new-project-btn"
                className="tc-smooth-btn h-10 px-6 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] text-[#090B0E] font-semibold text-[13px] flex items-center gap-2 cursor-pointer shadow-sm whitespace-nowrap"
              >
                <Plus className="w-4 h-4 stroke-[2.4]" />
                <span>{copy.home.newProjectCta}</span>
              </button>

              <button
                type="button"
                onClick={triggerImportPicker}
                data-testid="home-import-media-btn"
                className="tc-smooth-btn h-10 px-5 rounded-lg bg-[#17191D] hover:bg-[#22252B] border border-[#2E3138] text-zinc-100 font-medium text-[13px] flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <FileUp className="w-4 h-4 text-[#00E5D1]" />
                <span>{copy.home.importCta}</span>
              </button>

              {latestProject && (
                <button
                  type="button"
                  onClick={() => onOpenProject(latestProject.id)}
                  className="h-10 px-4 rounded-lg text-zinc-300 hover:text-white hover:bg-[#17191D] border border-transparent hover:border-[#2E3138] text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors max-w-[240px]"
                >
                  <span className="truncate">Resume: {latestProject.name}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#00E5D1] shrink-0" />
                </button>
              )}
            </div>
          </div>

          {/* Quick-Start Aspect Ratio Strip */}
          <div className="max-w-5xl mx-auto">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-2.5">
              <h2 className="text-xs font-semibold text-zinc-200 uppercase tracking-wider">
                {copy.home.quickStartTitle}
              </h2>
              <span className="text-[11px] text-zinc-400">
                Choose a canvas preset to jump straight into the editor
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {ASPECT_RATIO_STARTERS.map((preset) => (
                <button
                  key={preset.ratio}
                  type="button"
                  onClick={() => onCreateNewProject(preset.ratio)}
                  data-testid={`home-ratio-${preset.ratio.replace(':', 'x')}`}
                  className="tc-card-smooth group p-3 rounded-xl bg-[#17191D] hover:bg-[#22252B] border border-[#2E3138] hover:border-[#00E5D1]/60 flex items-center gap-3 text-left cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-lg bg-[#0F1114] border border-[#2E3138] flex items-center justify-center shrink-0">
                    <div
                      className={`${RATIO_PREVIEW_BOX[preset.ratio]} rounded-[3px] border border-[#00E5D1]/75 bg-[#00E5D1]/10 group-hover:bg-[#00E5D1]/20 transition-colors`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-white font-mono-num leading-snug">
                      {preset.label}
                    </p>
                    <p className="text-[11px] text-zinc-400 leading-snug whitespace-normal break-words mt-0.5">
                      {preset.platformHint}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Showcase Screenshot Carousel (Real Frames from Space Documentary) */}
          <div
            data-testid="home-feature-slider"
            onMouseEnter={() => setSliderHovered(true)}
            onMouseLeave={() => setSliderHovered(false)}
            className="max-w-4xl mx-auto rounded-2xl bg-[#17191D] border border-[#2E3138] overflow-hidden shadow-2xl"
          >
            {/* Top Slide Selector Tabs + Playback Controls */}
            <div className="px-3 sm:px-4 py-2.5 bg-[#0F1114]/90 border-b border-[#2E3138] flex flex-wrap items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Touch Cut showcase slides"
                className="flex items-center gap-1 overflow-x-auto no-scrollbar"
              >
                {showcaseSlides.map((slide, index) => {
                  const Icon = SLIDE_ICONS[slide.id];
                  const isActive = activeSlide === index;
                  return (
                    <button
                      key={slide.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      data-testid={`home-slide-tab-${slide.id}`}
                      onClick={() => setActiveSlide(index)}
                      className={`h-8 px-2.5 sm:px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[#22252B] text-white border border-[#2E3138]'
                          : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-[#00E5D1]' : 'text-zinc-500'}`} />
                      <span className="font-mono-num text-[10px] text-zinc-500">{slide.num}</span>
                      <span>{slide.shortLabel}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="hidden sm:inline font-mono-num tabular-nums text-[11px] text-zinc-400 mr-1">
                  0{activeSlide + 1} / 0{showcaseSlides.length}
                </span>
                <button
                  type="button"
                  onClick={() => setAutoSlide((v) => !v)}
                  aria-label={autoSlide ? 'Pause slide rotation' : 'Resume slide rotation'}
                  title={autoSlide ? 'Pause slides' : 'Auto-play slides'}
                  className="w-7 h-7 rounded-lg bg-[#17191D] hover:bg-[#22252B] border border-[#2E3138] flex items-center justify-center text-zinc-300 cursor-pointer"
                >
                  {autoSlide ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveSlide((prev) => (prev - 1 + showcaseSlides.length) % showcaseSlides.length)
                  }
                  aria-label="Previous showcase slide"
                  data-testid="home-slide-prev"
                  className="w-7 h-7 rounded-lg bg-[#17191D] hover:bg-[#22252B] border border-[#2E3138] flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSlide((prev) => (prev + 1) % showcaseSlides.length)}
                  aria-label="Next showcase slide"
                  data-testid="home-slide-next"
                  className="w-7 h-7 rounded-lg bg-[#17191D] hover:bg-[#22252B] border border-[#2E3138] flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Sliding Screenshot Viewport */}
            <div className="relative overflow-hidden bg-[#090B0E]">
              <button
                type="button"
                onClick={() =>
                  setActiveSlide((prev) => (prev - 1 + showcaseSlides.length) % showcaseSlides.length)
                }
                aria-label="Previous slide"
                className="hidden sm:flex absolute left-3 top-[38%] -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-[#0F1114]/80 hover:bg-[#17191D] border border-white/15 hover:border-[#00E5D1]/60 items-center justify-center text-zinc-200 hover:text-white cursor-pointer backdrop-blur-xs shadow-lg transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setActiveSlide((prev) => (prev + 1) % showcaseSlides.length)}
                aria-label="Next slide"
                className="hidden sm:flex absolute right-3 top-[38%] -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-[#0F1114]/80 hover:bg-[#17191D] border border-white/15 hover:border-[#00E5D1]/60 items-center justify-center text-zinc-200 hover:text-white cursor-pointer backdrop-blur-xs shadow-lg transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <div
                className="flex transition-transform duration-300 ease-out"
                style={{ transform: `translateX(-${activeSlide * 100}%)` }}
              >
                {showcaseSlides.map((slide) => (
                  <div
                    key={slide.id}
                    data-testid={`home-slide-${slide.id}`}
                    className="w-full shrink-0 flex flex-col"
                  >
                    {/* 16:9 Real Screenshot Image (click opens Showcase Project in Editor) */}
                    <button
                      type="button"
                      onClick={() => onOpenShowcaseProject(slide.seekTime, slide.toolTab)}
                      aria-label={`Open showcase project at ${slide.title}`}
                      className="group relative aspect-video w-full bg-[#090B0E] overflow-hidden cursor-pointer block focus-visible:outline-none"
                    >
                      <img
                        src={slide.imageUrl}
                        alt={slide.title}
                        className="w-full h-full object-cover block"
                      />
                      <div className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-[#0F1114]/85 border border-[#2E3138] backdrop-blur-xs text-[10px] font-mono-num text-[#00E5D1] pointer-events-none">
                        SHOWCASE · SPACE DOCUMENTARY
                      </div>
                      <div className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg bg-[#0F1114]/90 border border-[#00E5D1]/50 text-[11px] font-semibold text-white opacity-90 group-hover:opacity-100 group-hover:border-[#00E5D1] flex items-center gap-1.5 transition-all pointer-events-none shadow-lg">
                        <Play className="w-3 h-3 text-[#00E5D1] fill-current" />
                        <span>Open in Editor</span>
                      </div>
                    </button>

                    {/* Clean Non-Truncated Caption & Direct Launch Strip */}
                    <div className="px-4 py-3.5 bg-[#17191D] border-t border-[#2E3138] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2 text-[11px] font-mono-num text-[#00E5D1]">
                          <span>SLIDE {slide.num}</span>
                          <span className="text-zinc-600">·</span>
                          <span className="text-zinc-300">{slide.shortLabel}</span>
                        </div>
                        <h3 className="text-sm sm:text-[15px] font-semibold text-white whitespace-normal break-words">
                          {slide.title}
                        </h3>
                        <p className="text-xs text-zinc-400 leading-relaxed whitespace-normal break-words">
                          {slide.caption}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenShowcaseProject(slide.seekTime, slide.toolTab)}
                        data-testid={`home-slide-open-${slide.id}`}
                        className="tc-smooth-btn h-9 px-4 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] text-[#090B0E] font-semibold text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer self-start sm:self-center"
                      >
                        <Film className="w-3.5 h-3.5" />
                        <span>Open Showcase</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Bottom Dot Indicators */}
            <div className="px-4 py-2.5 bg-[#0F1114]/70 border-t border-[#2E3138] flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5" role="group" aria-label="Slide indicators">
                {showcaseSlides.map((slide, index) => (
                  <button
                    key={slide.id}
                    type="button"
                    aria-label={`Go to slide ${index + 1}: ${slide.shortLabel}`}
                    aria-pressed={activeSlide === index}
                    data-testid={`home-slide-dot-${index}`}
                    onClick={() => setActiveSlide(index)}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      activeSlide === index
                        ? 'w-7 bg-[#00E5D1]'
                        : 'w-2 bg-zinc-700 hover:bg-zinc-500'
                    }`}
                  />
                ))}
              </div>
              <span className="text-[11px] text-zinc-400">
                Click any screenshot to open the Space Documentary showcase in the editor
              </span>
            </div>
          </div>
        </section>

        {/* Saved Projects Library */}
        <section
          ref={projectsSectionRef}
          className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 border-t border-[#2E3138]/80 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-white">{copy.home.projectsTitle}</h2>
                <span className="text-xs font-mono-num tabular-nums text-zinc-400">
                  ({projects.length})
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 font-mono-num tabular-nums">
                {copy.home.localStorageLabel}: {formatBytesCompact(storageUsage.totalBytes)} ·{' '}
                {storageUsage.mediaCount} cached media file{storageUsage.mediaCount === 1 ? '' : 's'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={copy.home.searchPlaceholder}
                  aria-label={copy.home.searchPlaceholder}
                  data-testid="home-project-search"
                  className="w-full h-8 pl-8 pr-7 rounded-lg bg-[#17191D] border border-[#2E3138] focus:border-[#00E5D1] text-xs text-white placeholder:text-zinc-500 outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="relative flex items-center">
                <ArrowUpDown className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 pointer-events-none" />
                <select
                  aria-label="Sort projects"
                  data-testid="home-project-sort"
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as ProjectSortMode)}
                  className="h-8 pl-8 pr-3 rounded-lg bg-[#17191D] border border-[#2E3138] focus:border-[#00E5D1] text-xs text-zinc-200 outline-none cursor-pointer"
                >
                  <option value="updated-desc">{copy.home.sortRecent}</option>
                  <option value="name-asc">{copy.home.sortNameAsc}</option>
                  <option value="name-desc">{copy.home.sortNameDesc}</option>
                </select>
              </div>

              <div className="flex items-center p-0.5 rounded-lg bg-[#17191D] border border-[#2E3138]">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Grid view"
                  aria-pressed={viewMode === 'grid'}
                  className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-[#22252B] text-[#00E5D1]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-label="List view"
                  aria-pressed={viewMode === 'list'}
                  className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer transition-colors ${
                    viewMode === 'list'
                      ? 'bg-[#22252B] text-[#00E5D1]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {!hydrated ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {[0, 1, 2].map((n) => (
                <div
                  key={n}
                  className="rounded-lg bg-[#17191D] border border-[#2E3138] overflow-hidden"
                >
                  <div className="aspect-video tc-skeleton" />
                  <div className="p-3 space-y-2">
                    <div className="h-3.5 w-2/3 rounded tc-skeleton" />
                    <div className="h-3 w-1/2 rounded tc-skeleton" />
                  </div>
                </div>
              ))}
            </div>
          ) : projects.length === 0 ? (
            <div
              data-testid="home-empty-state"
              className="rounded-xl bg-[#17191D] border border-dashed border-[#2E3138] px-6 py-12 text-center flex flex-col items-center justify-center"
            >
              <div className="w-11 h-11 rounded-xl bg-[#22252B] border border-[#2E3138] flex items-center justify-center text-[#00E5D1] mb-3">
                <Clapperboard className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-semibold text-white">{copy.home.emptyTitle}</h3>
              <p className="text-xs text-zinc-400 max-w-md mt-1 leading-relaxed">
                {copy.home.emptyDesc}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onCreateNewProject()}
                  className="h-9 px-4 rounded-lg bg-[#00E5D1] hover:bg-[#00CBB9] text-[#090B0E] font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{copy.home.createFirstCta}</span>
                </button>
                <button
                  type="button"
                  onClick={triggerImportPicker}
                  className="h-9 px-4 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-xs font-medium text-zinc-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5 text-[#00E5D1]" />
                  <span>{copy.home.importCta}</span>
                </button>
              </div>
            </div>
          ) : filteredProjects.length === 0 ? (
            <div className="rounded-xl bg-[#17191D] border border-[#2E3138] px-6 py-10 text-center space-y-2">
              <p className="text-xs text-zinc-300">
                No projects match <span className="text-white font-semibold">"{searchQuery}"</span>
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="h-8 px-3 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-xs text-[#00E5D1] cursor-pointer"
              >
                Clear search
              </button>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredProjects.map((proj) => {
                const thumb = pickFallbackThumbnailForProject(proj, mediaMap);
                const dur = getTimelineDuration(proj.clips);
                const isRenaming = renamingProjectId === proj.id;
                const menuOpen = openMenuProjectId === proj.id;
                const isCurrent = proj.id === activeProjectId;
                const firstTextSnippet = proj.clips.find((c) => c.textStyle?.text)?.textStyle?.text;

                return (
                  <article
                    key={proj.id}
                    data-testid={`home-project-card-${proj.id}`}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setOpenMenuProjectId(proj.id);
                    }}
                    className="group relative rounded-xl bg-[#17191D] border border-[#2E3138] hover:border-[#00E5D1]/60 transition-colors flex flex-col overflow-visible"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj.id)}
                      className="relative aspect-video w-full rounded-t-xl overflow-hidden bg-[#0F1114] border-b border-[#2E3138] flex items-center justify-center cursor-pointer focus-visible:outline-none"
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={`${proj.name} preview`}
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center gap-1.5 px-4 text-center">
                          <div
                            className={`${RATIO_PREVIEW_BOX[proj.aspectRatio]} rounded border border-zinc-600/80 bg-[#17191D] flex items-center justify-center`}
                          />
                          {firstTextSnippet ? (
                            <span className="text-[11px] text-zinc-300 line-clamp-1 max-w-[180px]">
                              {firstTextSnippet}
                            </span>
                          ) : (
                            <span className="text-[11px] text-zinc-500">
                              {proj.clips.length === 0
                                ? 'Empty timeline'
                                : `${proj.clips.length} timeline clip${proj.clips.length === 1 ? '' : 's'}`}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-[#0F1114]/85 border border-white/10 font-mono-num text-[10px] text-zinc-200">
                        {proj.aspectRatio}
                      </div>
                      {isShowcaseProject(proj) && (
                        <div className="absolute top-2 right-2 px-2 py-0.5 rounded bg-[#0F1114]/90 border border-[#00E5D1]/60 text-[10px] font-semibold text-[#00E5D1]">
                          Showcase · Demo
                        </div>
                      )}
                      <div className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-[#0F1114]/85 border border-white/10 font-mono-num tabular-nums text-[10px] text-zinc-100">
                        {formatTimecode(dur, false)}
                      </div>

                      <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                        <span className="w-9 h-9 rounded-full bg-[#00E5D1] text-[#090B0E] flex items-center justify-center shadow-lg">
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </span>
                      </div>
                    </button>

                    <div className="p-3 flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {isRenaming ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              commitRename(proj);
                            }}
                            className="flex items-center gap-1"
                          >
                            <input
                              type="text"
                              aria-label={`Rename ${proj.name}`}
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onBlur={() => commitRename(proj)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  setRenamingProjectId(null);
                                }
                              }}
                              autoFocus
                              className="h-7 px-2 rounded bg-[#0F1114] border border-[#00E5D1] text-xs text-white outline-none flex-1 min-w-0"
                            />
                            <button
                              type="submit"
                              aria-label="Confirm rename"
                              className="w-7 h-7 rounded bg-[#00E5D1] text-[#090B0E] flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenProject(proj.id)}
                            className="text-left w-full cursor-pointer flex items-center gap-1.5 min-w-0"
                          >
                            <p className="text-xs font-semibold text-white truncate hover:text-[#00E5D1] transition-colors">
                              {proj.name}
                            </p>
                          </button>
                        )}
                        <p className="text-[11px] text-zinc-400 font-mono-num tabular-nums mt-0.5 truncate">
                          {formatProjectTimestamp(proj.updatedAt)} · {proj.clips.length} clip
                          {proj.clips.length === 1 ? '' : 's'}
                          {isShowcaseProject(proj) ? ' · Demo' : isCurrent ? ' · Last open' : ''}
                        </p>
                      </div>

                      <div className="relative shrink-0" data-project-menu>
                        <button
                          type="button"
                          onClick={() =>
                            setOpenMenuProjectId((cur) => (cur === proj.id ? null : proj.id))
                          }
                          aria-label={`Actions for ${proj.name}`}
                          aria-expanded={menuOpen}
                          data-testid={`project-menu-btn-${proj.id}`}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[#22252B] cursor-pointer transition-colors"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>

                        {menuOpen && (
                          <div
                            role="menu"
                            className="tc-pop-enter absolute right-0 bottom-8 w-40 rounded-lg bg-[#17191D] border border-[#2E3138] p-1 shadow-2xl z-40"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuProjectId(null);
                                onOpenProject(proj.id);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-md text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center gap-2 cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5 text-[#00E5D1]" />
                              <span>{copy.home.openAction}</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => startRename(proj)}
                              className="w-full px-2.5 py-1.5 rounded-md text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center gap-2 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5 text-zinc-400" />
                              <span>{copy.home.renameAction}</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuProjectId(null);
                                onDuplicateProject(proj.id);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-md text-left text-xs text-zinc-200 hover:bg-[#22252B] flex items-center gap-2 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5 text-zinc-400" />
                              <span>{copy.home.duplicateAction}</span>
                            </button>
                            <div className="my-1 border-t border-[#2E3138]" />
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuProjectId(null);
                                setConfirmDeleteProject(proj);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-md text-left text-xs text-red-400 hover:bg-red-500/10 flex items-center gap-2 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{copy.home.deleteAction}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl bg-[#17191D] border border-[#2E3138] divide-y divide-[#2E3138]">
              {filteredProjects.map((proj) => {
                const thumb = pickFallbackThumbnailForProject(proj, mediaMap);
                const dur = getTimelineDuration(proj.clips);
                const isRenaming = renamingProjectId === proj.id;

                return (
                  <div
                    key={proj.id}
                    data-testid={`home-project-row-${proj.id}`}
                    className="p-2.5 sm:px-3.5 flex items-center justify-between gap-3 hover:bg-[#22252B]/60 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj.id)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="w-16 h-10 rounded bg-[#0F1114] border border-[#2E3138] overflow-hidden shrink-0 flex items-center justify-center">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={`${proj.name} thumbnail`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="font-mono-num text-[10px] text-zinc-400">
                            {proj.aspectRatio}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        {isRenaming ? (
                          <input
                            type="text"
                            value={renameDraft}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => commitRename(proj)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitRename(proj);
                              } else if (e.key === 'Escape') {
                                setRenamingProjectId(null);
                              }
                            }}
                            autoFocus
                            className="h-7 px-2 rounded bg-[#0F1114] border border-[#00E5D1] text-xs text-white outline-none w-56"
                          />
                        ) : (
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-xs font-semibold text-white truncate">{proj.name}</p>
                            {isShowcaseProject(proj) && (
                              <span className="px-1.5 py-0.5 rounded bg-[#00E5D1]/15 border border-[#00E5D1]/50 text-[10px] font-semibold text-[#00E5D1] shrink-0">
                                Showcase · Demo
                              </span>
                            )}
                          </div>
                        )}
                        <p className="text-[11px] text-zinc-400 font-mono-num tabular-nums mt-0.5 truncate">
                          {proj.aspectRatio} · {formatTimecode(dur, false)} · {proj.clips.length}{' '}
                          clips · {formatProjectTimestamp(proj.updatedAt)}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj.id)}
                        className="h-7 px-2.5 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-[11px] font-medium text-white cursor-pointer"
                      >
                        {copy.home.openAction}
                      </button>
                      <button
                        type="button"
                        onClick={() => startRename(proj)}
                        aria-label={`Rename ${proj.name}`}
                        className="w-7 h-7 rounded-lg text-zinc-400 hover:text-white hover:bg-[#22252B] flex items-center justify-center cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateProject(proj.id)}
                        aria-label={`Duplicate ${proj.name}`}
                        className="w-7 h-7 rounded-lg text-zinc-400 hover:text-white hover:bg-[#22252B] flex items-center justify-center cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProject(proj)}
                        aria-label={`Delete ${proj.name}`}
                        className="w-7 h-7 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Asymmetric Bento Capabilities (ElevenLabs Editorial Grid) */}
        <section
          ref={capabilitiesSectionRef}
          className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 border-t border-[#2E3138]/80 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">Built for Bangla Documentary & Shorts</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Launch straight into any production module inside the workspace.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenTemplates}
              className="text-xs font-medium text-[#00E5D1] hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Browse Style Templates ({templates.length})</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <button
              type="button"
              onClick={() => onCreateNewProject('16:9', 'captions')}
              className="tc-card-smooth md:col-span-2 min-w-0 p-5 rounded-xl bg-[#17191D] border border-[#2E3138] hover:border-[#00E5D1]/60 text-left cursor-pointer flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <span className="font-mono-num text-[11px] text-[#00E5D1]">01</span>
                  <h3 className="text-sm font-semibold text-white">
                    Bangla Captions & Subtitles
                  </h3>
                  <p className="text-xs text-zinc-400 leading-relaxed whitespace-normal break-words">
                    Format timed subtitle clips, style keyword highlights in Bangla or English scripts, and import or export standard SRT tracks.
                  </p>
                </div>
                <Captions className="w-5 h-5 text-[#00E5D1] shrink-0 mt-0.5" />
              </div>
              <span className="text-[11px] font-medium text-zinc-300 inline-flex items-center gap-1">
                <span>Launch Captions Panel</span>
                <ArrowRight className="w-3 h-3 text-[#00E5D1]" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => onCreateNewProject('16:9', 'doc')}
              className="tc-card-smooth md:col-span-1 min-w-0 p-5 rounded-xl bg-[#17191D] border border-[#2E3138] hover:border-[#00E5D1]/60 text-left cursor-pointer flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <span className="font-mono-num text-[11px] text-[#00E5D1]">02</span>
                  <h3 className="text-sm font-semibold text-white">Voiceover & Silence Cut</h3>
                  <p className="text-xs text-zinc-400 leading-relaxed whitespace-normal break-words">
                    Record mic voiceover, auto-duck background music, and trim silent pauses cleanly.
                  </p>
                </div>
                <Mic className="w-5 h-5 text-[#00E5D1] shrink-0 mt-0.5" />
              </div>
              <span className="text-[11px] font-medium text-zinc-300 inline-flex items-center gap-1">
                <span>Open Voice Tools</span>
                <ArrowRight className="w-3 h-3 text-[#00E5D1]" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => onCreateNewProject('16:9', 'doc')}
              className="tc-card-smooth md:col-span-1 min-w-0 p-5 rounded-xl bg-[#17191D] border border-[#2E3138] hover:border-[#00E5D1]/60 text-left cursor-pointer flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <span className="font-mono-num text-[11px] text-[#00E5D1]">03</span>
                  <h3 className="text-sm font-semibold text-white">Maps, Charts & Ken Burns</h3>
                  <p className="text-xs text-zinc-400 leading-relaxed whitespace-normal break-words">
                    Animated route paths, counter & bar graphics, newspaper highlights, and privacy blur.
                  </p>
                </div>
                <Compass className="w-5 h-5 text-[#00E5D1] shrink-0 mt-0.5" />
              </div>
              <span className="text-[11px] font-medium text-zinc-300 inline-flex items-center gap-1">
                <span>Open Doc Studio</span>
                <ArrowRight className="w-3 h-3 text-[#00E5D1]" />
              </span>
            </button>

            <button
              type="button"
              onClick={triggerImportPicker}
              className="tc-card-smooth md:col-span-2 min-w-0 p-5 rounded-xl bg-[#17191D] border border-[#2E3138] hover:border-[#00E5D1]/60 text-left cursor-pointer flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <span className="font-mono-num text-[11px] text-[#00E5D1]">04</span>
                  <h3 className="text-sm font-semibold text-white">
                    Private Browser Timeline & Local 4K Export
                  </h3>
                  <p className="text-xs text-zinc-400 leading-relaxed whitespace-normal break-words">
                    Import video, photos, and audio straight onto multi-track layers, apply speed ramps, LUT grading, and transitions, and export to MP4 or WebM locally without uploading footage.
                  </p>
                </div>
                <FileUp className="w-5 h-5 text-[#00E5D1] shrink-0 mt-0.5" />
              </div>
              <span className="text-[11px] font-medium text-zinc-300 inline-flex items-center gap-1">
                <span>Import Media to Timeline</span>
                <ArrowRight className="w-3 h-3 text-[#00E5D1]" />
              </span>
            </button>
          </div>
        </section>

        {/* Quiet Editorial Footer */}
        <footer className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-10 border-t border-[#2E3138]/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-zinc-400">
          <div className="flex items-center gap-2.5">
            <span className="font-semibold text-white">Touch Cut</span>
            <span className="text-zinc-600">·</span>
            <span>Private in-browser editing · IndexedDB storage</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onCreateNewProject()}
              className="hover:text-white cursor-pointer"
            >
              {copy.home.newProjectCta}
            </button>
            <button
              type="button"
              onClick={onOpenTemplates}
              className="hover:text-white cursor-pointer"
            >
              {copy.home.templatesNav}
            </button>
            <button
              type="button"
              onClick={onOpenShortcuts}
              className="hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span>{copy.home.shortcutsNav}</span>
            </button>
          </div>
        </footer>
      </main>

      {/* Delete Confirmation Modal */}
      {confirmDeleteProject && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-project-confirm-title"
          onClick={() => setConfirmDeleteProject(null)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-lg bg-[#17191D] border border-[#2E3138] shadow-2xl overflow-hidden"
          >
            <div className="p-4 space-y-2">
              <h2
                id="delete-project-confirm-title"
                className="text-sm font-semibold text-white"
              >
                Delete project?
              </h2>
              <p className="text-xs text-zinc-300 leading-relaxed">
                This will permanently remove{' '}
                <span className="font-semibold text-white">"{confirmDeleteProject.name}"</span> from
                your saved projects in this browser.
              </p>
            </div>
            <div className="px-4 py-3 bg-[#0F1114]/60 border-t border-[#2E3138] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteProject(null)}
                className="h-8 px-3 rounded-lg bg-[#22252B] hover:bg-[#2A2E36] border border-[#2E3138] text-xs font-medium text-zinc-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-delete-project-btn"
                onClick={() => {
                  const targetId = confirmDeleteProject.id;
                  setConfirmDeleteProject(null);
                  onDeleteProject(targetId);
                }}
                className="h-8 px-3.5 rounded-lg bg-[#EF4444] hover:bg-red-600 text-white text-xs font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
