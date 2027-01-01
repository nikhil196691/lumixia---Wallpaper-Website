export function updateDocumentSeo(opts: {
  title: string;
  description: string;
  image?: string;
  canonicalPath?: string;
  jsonLd?: Record<string, unknown> | null;
}) {
  document.title = opts.title;

  const setMeta = (selector: string, attr: string, value: string) => {
    let el = document.querySelector(selector);
    if (!el) {
      el = document.createElement('meta');
      if (selector.includes('property=')) {
        const match = selector.match(/property="([^"]+)"/);
        if (match) el.setAttribute('property', match[1]);
      } else {
        const match = selector.match(/name="([^"]+)"/);
        if (match) el.setAttribute('name', match[1]);
      }
      document.head.appendChild(el);
    }
    el.setAttribute(attr, value);
  };

  setMeta('meta[name="description"]', 'content', opts.description);
  setMeta('meta[property="og:title"]', 'content', opts.title);
  setMeta('meta[property="og:description"]', 'content', opts.description);
  setMeta('meta[name="twitter:title"]', 'content', opts.title);
  setMeta('meta[name="twitter:description"]', 'content', opts.description);

  const origin = window.location.origin;
  const canonicalOrigin = 'https://lumixia.ai.studio';
  const rawCanonicalPath = opts.canonicalPath ?? window.location.pathname;
  const canonicalPath = rawCanonicalPath.startsWith('/') ? rawCanonicalPath : `/${rawCanonicalPath}`;
  const canonicalUrl = `${canonicalOrigin}${canonicalPath}`;
  setMeta('meta[property="og:url"]', 'content', canonicalUrl);

  let canonical = document.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.setAttribute('rel', 'canonical');
    document.head.appendChild(canonical);
  }
  canonical.setAttribute('href', canonicalUrl);

  if (opts.image) {
    const absImage = opts.image.startsWith('http') ? opts.image : `${origin}${opts.image}`;
    setMeta('meta[property="og:image"]', 'content', absImage);
    setMeta('meta[name="twitter:image"]', 'content', absImage);
  }

  // Dynamic JSON-LD structured data
  const scriptId = 'wallora-jsonld';
  let scriptEl = document.getElementById(scriptId) as HTMLScriptElement | null;
  if (opts.jsonLd) {
    if (!scriptEl) {
      scriptEl = document.createElement('script');
      scriptEl.id = scriptId;
      scriptEl.type = 'application/ld+json';
      document.head.appendChild(scriptEl);
    }
    scriptEl.textContent = JSON.stringify(opts.jsonLd);
  } else if (scriptEl) {
    scriptEl.remove();
  }
}
