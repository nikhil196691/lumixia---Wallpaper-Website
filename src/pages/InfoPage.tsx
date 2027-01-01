import { useEffect, useState } from 'react';
import { apiJson } from '../lib/api.ts';
import { updateDocumentSeo } from '../lib/seo.ts';

interface InfoPageProps {
  page: 'about' | 'contact' | 'privacy' | 'terms' | 'copyright';
  onNavigate: (path: string) => void;
}

export function InfoPage({ page, onNavigate }: InfoPageProps) {
  const [settings, setSettings] = useState<Record<string, string>>({});

  useEffect(() => {
    apiJson<{ settings: Record<string, string> }>('/api/settings/public')
      .then((res) => setSettings(res.settings))
      .catch(() => {});
  }, []);

  const contactEmail = settings['contactEmail'] || 'hello@lumixia.app';
  const dmcaEmail = settings['dmcaEmail'] || 'copyright@lumixia.app';

  const metaMap = {
    about: {
      title: 'About Lumixia — Wallpapers for Every Mood.',
      description: 'Learn about Lumixia, our curation philosophy, and free high-resolution wallpaper discovery.',
    },
    contact: {
      title: 'Contact Lumixia',
      description: 'Get in touch with the Lumixia editorial and moderation team.',
    },
    privacy: {
      title: 'Privacy Policy — Lumixia',
      description: 'How Lumixia minimizes data collection and protects visitor privacy.',
    },
    terms: {
      title: 'Terms & Conditions — Lumixia',
      description: 'Terms of use and personal wallpaper licensing for Lumixia visitors and contributors.',
    },
    copyright: {
      title: 'Copyright & Content Removal Policy — Lumixia',
      description: 'Lumixia DMCA compliance, image licensing standards, and content removal procedures.',
    },
  };

  useEffect(() => {
    const m = metaMap[page];
    updateDocumentSeo({
      title: m.title,
      description: m.description,
      canonicalPath: `/${page}`,
    });
  }, [page]);

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
      {page === 'about' && (
        <article className="space-y-6">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            About Lumixia
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            <strong>Lumixia — Wallpapers for Every Mood.</strong> is a curated wallpaper discovery and download platform built for calm, clarity, and effortless access. Every desktop, ultrawide, and mobile wallpaper is available to preview and download in original quality without accounts, paywalls, or cluttered redirects.
          </p>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-6 space-y-3">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Curated Quality Over Noise
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Every community upload passes through automated file integrity, resolution, and duplicate checks before entering our human moderation queue. Only verified, crisp wallpapers are published to the gallery.
            </p>
          </div>
        </article>
      )}

      {page === 'contact' && (
        <article className="space-y-6">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Contact Lumixia
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Questions about wallpaper curation, sponsorship placements, or technical support? Reach our team directly.
          </p>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-6 space-y-4 text-sm">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">General Inquiries &amp; Partnerships</p>
              <a href={`mailto:${contactEmail}`} className="mt-1 inline-block font-semibold text-blue-600 dark:text-blue-400 hover:underline break-all sm:break-words">
                {contactEmail}
              </a>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Copyright &amp; Removal Notices</p>
              <a href={`mailto:${dmcaEmail}`} className="mt-1 inline-block font-semibold text-blue-600 dark:text-blue-400 hover:underline break-all sm:break-words">
                {dmcaEmail}
              </a>
            </div>
          </div>
        </article>
      )}

      {page === 'privacy' && (
        <article className="space-y-5 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Privacy Policy
          </h1>
          <p>
            Lumixia is designed for anonymous discovery. Visitors can browse, search, and download wallpapers without registering or providing personal information.
          </p>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white pt-2">
            What We Collect
          </h2>
          <p>
            We record aggregate, non-personal view and download counts to highlight trending wallpapers, along with aggregate impression and click counts for clearly labeled sponsor placements. If you voluntarily submit an email address during a wallpaper upload or copyright report, it is used solely to communicate the status of that specific review.
          </p>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white pt-2">
            Security &amp; Retention
          </h2>
          <p>
            Uploaded images have EXIF camera/location metadata stripped during server-side processing to protect contributor privacy.
          </p>
        </article>
      )}

      {page === 'terms' && (
        <article className="space-y-5 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Terms &amp; Conditions
          </h1>
          <p>
            Wallpapers hosted on Lumixia are provided free of charge for personal desktop, laptop, tablet, and smartphone display use unless explicitly stated otherwise on the wallpaper details page.
          </p>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white pt-2">
            Permitted &amp; Prohibited Use
          </h2>
          <p>
            You may download and use wallpapers on your personal devices. You may not redistribute, resell, or bundle Lumixia wallpapers into competing stock/wallpaper platforms without written permission from the respective rights holder.
          </p>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white pt-2">
            Contributor Submissions
          </h2>
          <p>
            By uploading an image to Lumixia, you confirm that you own the copyright or hold valid distribution rights and grant Lumixia a non-exclusive license to host, thumbnail, and deliver the image to visitors.
          </p>
        </article>
      )}

      {page === 'copyright' && (
        <article id="report" className="space-y-6 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Copyright Policy &amp; Content Removal
          </h1>
          <p>
            Lumixia respects intellectual property rights and responds promptly to verified copyright or DMCA takedown requests. Every wallpaper tracks its source and license attribution in our database.
          </p>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-6 space-y-3 text-sm">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              How to Report a Wallpaper
            </h2>
            <p className="text-slate-600 dark:text-slate-400">
              1. Open the wallpaper&apos;s detail page and click <strong>Report Wallpaper</strong> to submit a structured copyright or content report directly into our moderation queue.
            </p>
            <p className="text-slate-600 dark:text-slate-400">
              2. Alternatively, email{' '}
              <a href={`mailto:${dmcaEmail}`} className="font-semibold text-blue-600 dark:text-blue-400 hover:underline break-all sm:break-words">
                {dmcaEmail}
              </a>{' '}
              with the wallpaper URL, proof of original ownership, and your contact information.
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={() => onNavigate('/explore')}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Browse Wallpapers
            </button>
          </div>
        </article>
      )}
    </div>
  );
}
