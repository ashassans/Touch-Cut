export type UiLocale = 'en' | 'bn';

export const UI_LOCALE_STORAGE_KEY = 'touchcut.uiLocale.v1';

export function loadUiLocale(): UiLocale {
  if (typeof window === 'undefined') return 'en';
  try {
    const raw = window.localStorage.getItem(UI_LOCALE_STORAGE_KEY);
    return raw === 'bn' ? 'bn' : 'en';
  } catch {
    return 'en';
  }
}

export function saveUiLocale(locale: UiLocale): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(UI_LOCALE_STORAGE_KEY, locale);
  } catch {
    // ignore storage errors
  }
}

export interface UiCopy {
  exportCta: string;
  shortcuts: string;
  quickSearch: string;
  renameProject: string;
  newProject: string;
  openProjects: string;
  styleTemplates: string;
  importMedia: string;
  undo: string;
  redo: string;
  savedLocallyAt: string;
  details: string;
  reset: string;
  compare: string;
  safeZone: string;
  guides: string;
  importToBegin: string;
  dropFilesHint: string;
  step1Upload: string;
  step2Split: string;
  step3Export: string;
  nav: {
    media: string;
    audio: string;
    text: string;
    stickers: string;
    effects: string;
    transitions: string;
    captions: string;
    filters: string;
    adjustment: string;
    doc: string;
  };
  drawerTitle: {
    media: string;
    audio: string;
    text: string;
    stickers: string;
    effects: string;
    transitions: string;
    captions: string;
    filters: string;
    adjustment: string;
    doc: string;
  };
  home: {
    backToHome: string;
    tagline: string;
    newProjectCta: string;
    quickStartTitle: string;
    toolsTitle: string;
    projectsTitle: string;
    recentTitle: string;
    searchPlaceholder: string;
    sortRecent: string;
    sortNameAsc: string;
    sortNameDesc: string;
    emptyTitle: string;
    emptyDesc: string;
    createFirstCta: string;
    importCta: string;
    openAction: string;
    renameAction: string;
    duplicateAction: string;
    deleteAction: string;
    templatesNav: string;
    shortcutsNav: string;
    localStorageLabel: string;
    tipsTitle: string;
    introHeadline: string;
    introSubline: string;
  };
}

const COPY: Record<UiLocale, UiCopy> = {
  en: {
    exportCta: 'Export',
    shortcuts: 'Keyboard Shortcuts',
    quickSearch: 'Quick Search',
    renameProject: 'Rename Project',
    newProject: 'New Project',
    openProjects: 'Open Projects...',
    styleTemplates: 'Style Templates...',
    importMedia: 'Import Media...',
    undo: 'Undo',
    redo: 'Redo',
    savedLocallyAt: 'Auto-saved locally at',
    details: 'Details',
    reset: 'Reset',
    compare: 'Compare',
    safeZone: 'Safe Zone',
    guides: 'Guides',
    importToBegin: 'Import media to begin',
    dropFilesHint: 'Drop video, photo, or audio files anywhere here',
    step1Upload: '1. Upload or Stock',
    step2Split: '2. Split (S) & Edit',
    step3Export: '3. Export MP4/WebM',
    nav: {
      media: 'Media',
      audio: 'Audio',
      text: 'Text',
      stickers: 'Stickers',
      effects: 'Effects',
      transitions: 'Transitions',
      captions: 'Captions',
      filters: 'Filters',
      adjustment: 'Adjustment',
      doc: 'Doc',
    },
    drawerTitle: {
      media: 'Media',
      audio: 'Audio',
      text: 'Text',
      stickers: 'Stickers',
      effects: 'Effects',
      transitions: 'Transitions',
      captions: 'Captions',
      filters: 'Filters',
      adjustment: 'Adjustment',
      doc: 'Doc Studio',
    },
    home: {
      backToHome: 'Back to Homepage',
      tagline: 'Bangla documentary & short-form video studio — fast, private editing in your browser.',
      newProjectCta: 'New Project',
      quickStartTitle: 'Quick-Start Canvas',
      toolsTitle: 'Start with a Tool',
      projectsTitle: 'Saved Projects',
      recentTitle: 'Recent Projects',
      searchPlaceholder: 'Search projects by name...',
      sortRecent: 'Last modified',
      sortNameAsc: 'Name (A–Z)',
      sortNameDesc: 'Name (Z–A)',
      emptyTitle: 'No saved projects yet',
      emptyDesc: 'Create your first project or import clips from your device to open the studio.',
      createFirstCta: 'Create First Project',
      importCta: 'Import Media',
      openAction: 'Open',
      renameAction: 'Rename',
      duplicateAction: 'Duplicate',
      deleteAction: 'Delete',
      templatesNav: 'Style Templates',
      shortcutsNav: 'Shortcuts',
      localStorageLabel: 'Local Browser Storage',
      tipsTitle: 'Studio Workflow',
      introHeadline: 'Cut Bangla documentaries & shorts in your browser.',
      introSubline:
        'Multi-track timeline, Bangla captions, voiceover recording, and animated maps — processed privately on your device.',
    },
  },
  bn: {
    exportCta: 'এক্সপোর্ট',
    shortcuts: 'শর্টকাট কী',
    quickSearch: 'কুইক সার্চ',
    renameProject: 'প্রজেক্টের নাম বদলান',
    newProject: 'নতুন প্রজেক্ট',
    openProjects: 'সেভ করা প্রজেক্ট...',
    styleTemplates: 'স্টাইল টেমপ্লেট...',
    importMedia: 'মিডিয়া ইমপোর্ট...',
    undo: 'আগের ধাপ',
    redo: 'পরের ধাপ',
    savedLocallyAt: 'অটো-সেভ সময়',
    details: 'বিস্তারিত',
    reset: 'রিসেট',
    compare: 'তুলনা',
    safeZone: 'সেফ জোন',
    guides: 'গাইড',
    importToBegin: 'শুরু করতে মিডিয়া যোগ করুন',
    dropFilesHint: 'যেকোনো ভিডিও, ছবি বা অডিও ফাইল এখানে ছেড়ে দিন',
    step1Upload: '১. মিডিয়া বা স্টক নিন',
    step2Split: '২. S চেপে কাটুন',
    step3Export: '৩. ভিডিও এক্সপোর্ট',
    nav: {
      media: 'মিডিয়া',
      audio: 'অডিও',
      text: 'টেক্সট',
      stickers: 'স্টিকার',
      effects: 'ইফেক্ট',
      transitions: 'ট্রানজিশন',
      captions: 'ক্যাপশন',
      filters: 'ফিল্টার',
      adjustment: 'অ্যাডজাস্ট',
      doc: 'ডক',
    },
    drawerTitle: {
      media: 'মিডিয়া লাইব্রেরি',
      audio: 'অডিও ও সাউন্ড',
      text: 'টেক্সট স্টাইল',
      stickers: 'স্টিকার',
      effects: 'ভিডিও ইফেক্ট',
      transitions: 'ট্রানজিশন',
      captions: 'ক্যাপশন ও সাবটাইটেল',
      filters: 'কালার ফিল্টার',
      adjustment: 'কালার অ্যাডজাস্টমেন্ট',
      doc: 'ডকুমেন্টারি স্টুডিও',
    },
    home: {
      backToHome: 'হোমপেজে ফিরুন',
      tagline: 'বাংলা ডকুমেন্টারি ও শর্ট-ফর্ম ভিডিও স্টুডিও — সম্পূর্ণ আপনার ব্রাউজারেই প্রাইভেট এডিটিং।',
      newProjectCta: 'নতুন প্রজেক্ট',
      quickStartTitle: 'কুইক-স্টার্ট রেশিও',
      toolsTitle: 'সরাসরি টুল দিয়ে শুরু করুন',
      projectsTitle: 'সেভ করা প্রজেক্ট',
      recentTitle: 'সাম্প্রতিক প্রজেক্ট',
      searchPlaceholder: 'প্রজেক্টের নাম দিয়ে খুঁজুন...',
      sortRecent: 'সর্বশেষ পরিবর্তন',
      sortNameAsc: 'নাম (A–Z)',
      sortNameDesc: 'নাম (Z–A)',
      emptyTitle: 'এখনো কোনো সেভ করা প্রজেক্ট নেই',
      emptyDesc: 'প্রথম প্রজেক্ট তৈরি করুন অথবা আপনার ডিভাইস থেকে ভিডিও, ছবি বা অডিও ইমপোর্ট করুন।',
      createFirstCta: 'প্রথম প্রজেক্ট তৈরি করুন',
      importCta: 'মিডিয়া ইমপোর্ট',
      openAction: 'খুলুন',
      renameAction: 'নাম বদলান',
      duplicateAction: 'ডুপ্লিকেট',
      deleteAction: 'মুছে ফেলুন',
      templatesNav: 'স্টাইল টেমপ্লেট',
      shortcutsNav: 'শর্টকাট কী',
      localStorageLabel: 'ব্রাউজার স্টোরেজ',
      tipsTitle: 'দ্রুত এডিটিং গাইড',
      introHeadline: 'ব্রাউজারেই বাংলা ডকুমেন্টারি ও শর্টস এডিট করুন।',
      introSubline:
        'মাল্টি-ট্র্যাক টাইমলাইন, বাংলা ক্যাপশন, ভয়েসওভার এবং অ্যানিমেটেড ম্যাপ — সবকিছু আপনার ডিভাইসেই প্রাইভেট প্রসেসিং।',
    },
  },
};

export function getUiCopy(locale: UiLocale): UiCopy {
  return COPY[locale] || COPY.en;
}
