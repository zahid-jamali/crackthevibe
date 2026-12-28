export const publicPages = {
  '/': {
    title: 'VibeBreak | Practise debugging AI-generated code',
    description: 'Practise debugging AI-generated Node.js projects. Read requirements, fix a complete codebase, and verify your solution with hidden tests.',
  },
  '/how-it-works': {
    title: 'How debugging challenges work | VibeBreak',
    description: 'Learn how to open a VibeBreak project, edit code, submit a fix, read sandbox test results, and earn points.',
  },
  '/challenges': {
    title: 'Node.js debugging challenges | VibeBreak',
    description: 'See what a VibeBreak Node.js challenge contains and preview Shipping Quotes, an exercise in checking checkout behavior against requirements.',
  },
  '/guides/writing-a-bug-report': {
    title: 'How to write a useful bug report | VibeBreak',
    description: 'Learn how to describe an observable bug, reproduce it, explain the fix, and propose a regression check with a concrete example.',
  },
};

/** @param {keyof typeof publicPages} path @returns {import('next').Metadata} */
export function pageMetadata(path) {
  const page = publicPages[path];
  return {
    ...page,
    ...(process.env.WEBSITE_URL && {
      alternates: { canonical: path },
      openGraph: { ...page, url: path, type: 'website', siteName: 'VibeBreak' },
    }),
  };
}
