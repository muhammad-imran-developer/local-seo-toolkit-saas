'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Globe, MapPin, Building2, KeyRound, Swords, Braces, Wrench, PenLine,
  FolderKanban, FileText, ArrowRight, BookMarked,
} from 'lucide-react';
import { getSettings, loadPlatformSettings, restoreSession, isSupabaseConfigured } from '@/lib/store';
import { ModeBadge } from '@/components/ui';

// ILMA.PK design language: gray-50 page, white cards, brand blue #2563eb,
// gray-900/600/500 text, Lucide icons. No navy hero.
const TOOLS = [
  { key: 'audit', Icon: Globe, title: 'Website SEO Audit', href: '/dashboard/audit', desc: 'Crawl up to 50 pages and get technical, on-page, content and local scores with prioritised fixes for every issue found.' },
  { key: 'local-audit', Icon: MapPin, title: 'Local SEO Audit', href: '/dashboard/local-audit', desc: 'Check NAP consistency signals, local landing pages, schema, maps embed and location keywords on the website.' },
  { key: 'gbp-audit', Icon: Building2, title: 'GBP Audit', href: '/dashboard/gbp-audit', desc: 'Check GBP evidence from the website link, then score the profile against a 24-factor checklist you verify yourself.' },
  { key: 'keywords', Icon: KeyRound, title: 'Keyword Research', href: '/dashboard/keywords', desc: 'Generate local keyword ideas by service and city, grouped by search intent, ready to plan pages and content around.' },
  { key: 'competitors', Icon: Swords, title: 'Competitor Analysis', href: '/dashboard/competitors', desc: 'Compare your site against local competitors on titles, content depth, schema and local signals, side by side.' },
  { key: 'schema', Icon: Braces, title: 'Schema Tools', href: '/dashboard/schema', desc: 'Build valid LocalBusiness, FAQ, Review and Service JSON-LD schema with a form — no code writing needed.' },
  { key: 'tools', Icon: Wrench, title: 'SEO Tools', href: '/dashboard/tools', desc: 'A toolbox of everyday utilities: meta tag checker, robots.txt and sitemap checks, word counter, slug and UTM builders.' },
  { key: 'content-tools', Icon: PenLine, title: 'Content Tools', href: '/dashboard/content-tools', desc: 'Draft GBP posts, review replies, service descriptions and local landing page outlines from structured templates.' },
  { key: 'projects', Icon: FolderKanban, title: 'Clients & Projects', href: '/dashboard/projects', desc: 'Organise clients, their websites and projects so every audit and report is attached to the right business.' },
  { key: 'citations', Icon: BookMarked, title: 'Citations & Off-Page', href: '/dashboard/citations', desc: 'Track citation submissions and off-page work per client: status, dates, live URLs and NAP consistency.' },
  { key: 'reports', Icon: FileText, title: 'PDF Reports', href: '/dashboard/reports', desc: 'Turn audit results into clean, client-ready PDF reports you can download and send.' },
];

const STEPS = [
  { n: '1', title: 'Create your free account', desc: 'Register as an SEO specialist or business owner in under a minute. No credit card, no paid APIs.' },
  { n: '2', title: 'Run an audit', desc: 'Enter a website URL or business details. The crawler checks real pages and returns scored, explained issues.' },
  { n: '3', title: 'Fix, track, report', desc: 'Work through critical issues first, mark them fixed, re-audit to compare progress, and export a PDF report.' },
];

const AUDIENCES = [
  { Icon: FolderKanban, title: 'Agencies', desc: 'Audit every client site from one dashboard, keep clients and projects organised, and send branded PDF reports that show exactly what was fixed.' },
  { Icon: KeyRound, title: 'Freelancers', desc: 'Win local SEO clients with a real audit instead of a sales pitch. Find the critical issues, show the score, then sell the fix.' },
  { Icon: MapPin, title: 'Business Owners', desc: 'See why competitors outrank you on Google Maps and search — in plain language, with a clear list of what to fix first.' },
];

export default function HomePage() {
  const [platform, setPlatform] = useState('Local SEO Toolkit');
  const [user, setUser] = useState(null);

  useEffect(() => {
    const s = getSettings();
    if (s.platformName) setPlatform(s.platformName);
    loadPlatformSettings().then(cs => { if (cs.platformName) setPlatform(cs.platformName); });
    restoreSession().then(u => setUser(u)).catch(() => setUser(null));
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 dark:bg-gray-950 dark:text-gray-100">
      {/* Local mode banner */}
      {!isSupabaseConfigured && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-[13px] font-medium text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Currently running in Local Mode: accounts &amp; data stored in your browser; cloud sync coming when Supabase is connected.
        </div>
      )}

      {/* Nav */}
      <header className="border-b border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-3 px-4 py-3 md:px-6">
          <Link href="/" className="no-underline">
            <p className="text-lg font-bold leading-tight text-brand">{platform}</p>
            <p className="text-xs text-gray-400">Rank locally. Grow faster.</p>
          </Link>
          <nav className="ml-auto flex flex-wrap items-center gap-1">
            <a href="#tools" className="rounded-lg px-3 py-2 text-sm text-gray-600 no-underline hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800">Tools</a>
            <a href="#how" className="rounded-lg px-3 py-2 text-sm text-gray-600 no-underline hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800">How it works</a>
            <a href="#who" className="rounded-lg px-3 py-2 text-sm text-gray-600 no-underline hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800">Who it&apos;s for</a>
            {user ? (
              <Link href="/dashboard" className="btn ml-2 no-underline">Open Dashboard</Link>
            ) : (
              <>
                <Link href="/login" className="btn-ghost ml-2 no-underline">Log in</Link>
                <Link href="/register" className="btn no-underline">Get started free</Link>
              </>
            )}
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="fade mx-auto max-w-[1180px] px-4 pb-16 pt-16 text-center md:px-6">
        <div className="mb-5"><ModeBadge /></div>
        <h1 className="mx-auto max-w-3xl text-4xl font-bold leading-tight text-gray-900 dark:text-gray-50 md:text-5xl">
          Rank higher on <span className="text-brand">Google Maps</span> &amp; local search
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-gray-500 md:text-lg">
          {platform} is a free local SEO platform for specialists, agencies and business owners:
          website audits, local SEO checks, Google Business Profile scoring, keyword research,
          competitor analysis and client-ready PDF reports — no paid APIs, no invented metrics.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {user ? (
            <Link href="/dashboard" className="btn px-6 py-3 text-[15px] no-underline">Go to your dashboard <ArrowRight size={16} /></Link>
          ) : (
            <>
              <Link href="/register" className="btn px-6 py-3 text-[15px] no-underline">Create free account <ArrowRight size={16} /></Link>
              <Link href="/login" className="btn-ghost px-6 py-3 text-[15px] no-underline">Log in</Link>
            </>
          )}
        </div>
        <p className="mt-5 text-[13px] text-gray-400">
          Free to use · Real page crawling · Measured checks only · PDF reports
        </p>
      </section>

      {/* Tools */}
      <section id="tools" className="mx-auto max-w-[1180px] px-4 pb-4 pt-8 md:px-6">
        <h2 className="text-center text-2xl font-bold text-gray-900 dark:text-gray-50 md:text-3xl">Everything you need for local SEO</h2>
        <p className="mx-auto mb-9 mt-3 max-w-xl text-center leading-relaxed text-gray-500">
          Connected tools that share your clients, projects and audit history — run an audit once, reuse the data everywhere.
        </p>
        <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(250px,1fr))' }}>
          {TOOLS.map((t) => (
            <Link key={t.key} href={t.href} className="card fade block p-5 no-underline transition hover:border-brand">
              <div className="grid h-11 w-11 place-items-center rounded-lg bg-brand/10 text-brand"><t.Icon size={20} /></div>
              <h3 className="mb-1.5 mt-3.5 text-base font-semibold text-gray-900 dark:text-gray-50">{t.title}</h3>
              <p className="text-sm leading-relaxed text-gray-500">{t.desc}</p>
              <span className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-brand">Open tool <ArrowRight size={14} /></span>
            </Link>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto max-w-[1180px] px-4 pb-4 pt-16 md:px-6">
        <h2 className="text-center text-2xl font-bold text-gray-900 dark:text-gray-50 md:text-3xl">How it works</h2>
        <div className="mt-9 grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))' }}>
          {STEPS.map((s) => (
            <div key={s.n} className="card fade p-6">
              <div className="grid h-10 w-10 place-items-center rounded-full bg-brand/10 text-base font-bold text-brand">{s.n}</div>
              <h3 className="mb-1.5 mt-4 text-base font-semibold text-gray-900 dark:text-gray-50">{s.title}</h3>
              <p className="text-sm leading-relaxed text-gray-500">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Audiences */}
      <section id="who" className="mx-auto max-w-[1180px] px-4 pb-16 pt-16 md:px-6">
        <h2 className="text-center text-2xl font-bold text-gray-900 dark:text-gray-50 md:text-3xl">Built for the people who do local SEO</h2>
        <div className="mt-9 grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))' }}>
          {AUDIENCES.map((a) => (
            <div key={a.title} className="card fade p-6">
              <div className="grid h-11 w-11 place-items-center rounded-lg bg-brand/10 text-brand"><a.Icon size={20} /></div>
              <h3 className="mb-1.5 mt-3.5 text-base font-semibold text-gray-900 dark:text-gray-50">{a.title}</h3>
              <p className="text-sm leading-relaxed text-gray-500">{a.desc}</p>
            </div>
          ))}
        </div>

        <div className="card fade mt-12 p-8 text-center md:p-10">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-50">Run your first local SEO audit today</h2>
          <p className="mx-auto mb-6 mt-3 max-w-xl leading-relaxed text-gray-500">
            Create a free account, enter a website, and get a scored list of exactly what to fix to rank locally.
          </p>
          {user ? (
            <Link href="/dashboard/audit" className="btn px-6 py-3 no-underline">Run a website audit <ArrowRight size={16} /></Link>
          ) : (
            <Link href="/register" className="btn px-6 py-3 no-underline">Get started free <ArrowRight size={16} /></Link>
          )}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-start gap-8 px-4 py-10 md:px-6">
          <div className="min-w-[240px] flex-1">
            <p className="text-lg font-bold text-brand">{platform}</p>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-gray-500">
              Free local SEO audits, GBP checks, keyword research and PDF reports for agencies, freelancers and local businesses.
            </p>
            <div className="mt-4"><ModeBadge /></div>
          </div>
          <div className="min-w-[160px] flex-1">
            <div className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-gray-400">Tools</div>
            {TOOLS.slice(0, 5).map((t) => (
              <div key={t.key} className="mb-2">
                <Link href={t.href} className="text-sm text-gray-600 no-underline hover:text-brand dark:text-gray-300">{t.title}</Link>
              </div>
            ))}
          </div>
          <div className="min-w-[160px] flex-1">
            <div className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-gray-400">More</div>
            {TOOLS.slice(5).map((t) => (
              <div key={t.key} className="mb-2">
                <Link href={t.href} className="text-sm text-gray-600 no-underline hover:text-brand dark:text-gray-300">{t.title}</Link>
              </div>
            ))}
          </div>
          <div className="min-w-[160px] flex-1">
            <div className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-gray-400">Account</div>
            <div className="mb-2"><Link href="/register" className="text-sm text-gray-600 no-underline hover:text-brand dark:text-gray-300">Create account</Link></div>
            <div className="mb-2"><Link href="/login" className="text-sm text-gray-600 no-underline hover:text-brand dark:text-gray-300">Log in</Link></div>
            <div className="mb-2"><Link href="/forgot-password" className="text-sm text-gray-600 no-underline hover:text-brand dark:text-gray-300">Forgot password</Link></div>
            <div className="mb-2"><Link href="/dashboard" className="text-sm text-gray-600 no-underline hover:text-brand dark:text-gray-300">Dashboard</Link></div>
          </div>
        </div>
        <div className="border-t border-gray-100 px-4 py-4 text-center text-xs text-gray-400 dark:border-gray-700">
          © {new Date().getFullYear()} {platform}. {isSupabaseConfigured ? 'Cloud Mode · Supabase connected.' : 'Local Mode · accounts & data stored in your browser.'}
        </div>
      </footer>
    </div>
  );
}
