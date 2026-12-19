// Sets the browser tab title, description, canonical link and robots tag for each page.
// Search engines read these. It does not change how any page looks.

const SITE_URL = 'https://zivofly.app';
const DEFAULT_TITLE = 'Zivofly — Launch an AI agent for WhatsApp, Instagram & calls';
const DEFAULT_DESCRIPTION =
  'Connect WhatsApp, Instagram, Messenger or your phone line in four steps and let a Zivofly AI agent answer your customers around the clock.';

type PageSeo = { title: string; description: string; canonical: string; index: boolean };

const PUBLIC_PAGES: Record<string, Omit<PageSeo, 'index'>> = {
  '/': { title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, canonical: '/' },
  '/auth': {
    title: 'Sign in or create your account — Zivofly',
    description: 'Sign in to Zivofly or create a free account to launch your AI customer agent.',
    canonical: '/auth',
  },
  '/support': {
    title: 'Support and contact — Zivofly',
    description: 'Get help with Zivofly. Contact the Zivofly team about your account, channels or AI agents.',
    canonical: '/support',
  },
  '/privacy': {
    title: 'Privacy policy — Zivofly',
    description: 'How Zivofly collects, uses, keeps and deletes data, including Meta and Google data.',
    canonical: '/privacy',
  },
  '/terms': {
    title: 'Terms of service — Zivofly',
    description: 'The terms for using the Zivofly AI agent platform.',
    canonical: '/terms',
  },
};

const ALIASES: Record<string, string> = {
  '/privacy-policy': '/privacy',
  '/terms-of-service': '/terms',
  '/contact': '/support',
};

function getPageSeo(path: string): PageSeo {
  const key = ALIASES[path] || path;
  const page = PUBLIC_PAGES[key];
  if (page) return { ...page, index: true };
  // App pages (dashboard, inbox, agents...) are private: keep them out of search results.
  return { title: 'Zivofly', description: DEFAULT_DESCRIPTION, canonical: '/', index: false };
}

function setMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function applyPageSeo(path: string): void {
  if (typeof document === 'undefined') return;
  const seo = getPageSeo(path);
  const url = `${SITE_URL}${seo.canonical}`;
  document.title = seo.title;
  setMeta('name', 'description', seo.description);
  setMeta('name', 'robots', seo.index ? 'index, follow' : 'noindex, nofollow');
  setMeta('property', 'og:title', seo.title);
  setMeta('property', 'og:description', seo.description);
  setMeta('property', 'og:url', url);
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.appendChild(link);
  }
  link.href = url;
}
