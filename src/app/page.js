'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getSettings, currentUser, isSupabaseConfigured } from '@/lib/store';
import { ModeBadge } from '@/components/ui';

const TOOLS = [
  { key: 'audit', icon: '◎', title: 'Website SEO Audit', href: '/dashboard/audit', desc: 'Crawl up to 50 pages and get technical, on-page, content and local scores with prioritised fixes for every issue found.' },
  { key: 'local-audit', icon: '⌖', title: 'Local SEO Audit', href: '/dashboard/local-audit', desc: 'Check NAP consistency signals, local landing pages, schema, reviews and location keywords — verified checks clearly separated from manual ones.' },
  { key: 'gbp-audit', icon: '⬢', title: 'GBP Audit', href: '/dashboard/gbp-audit', desc: 'Score a Google Business Profile against a best-practice checklist: categories, description, hours, photos, reviews, posts and Q&A.' },
  { key: 'keywords', icon: '⚿', title: 'Keyword Research', href: '/dashboard/keywords', desc: 'Generate local keyword ideas by service and city, grouped by search intent, ready to plan pages and content around.' },
  { key: 'competitors', icon: '⚔', title: 'Competitor Analysis', href: '/dashboard/competitors', desc: 'Compare your site against local competitors on titles, content depth, schema and local signals, side by side.' },
  { key: 'schema', icon: '{}', title: 'Schema Tools', href: '/dashboard/schema', desc: 'Build valid LocalBusiness, FAQ, Review and Service JSON-LD schema with a form — no code writing needed.' },
  { key: 'tools', icon: '⚒', title: 'SEO Tools', href: '/dashboard/tools', desc: 'A toolbox of everyday utilities: meta tag checker, robots.txt and sitemap checks, word counter, slug and UTM builders.' },
  { key: 'content-tools', icon: '✎', title: 'Content Tools', href: '/dashboard/content-tools', desc: 'Draft GBP posts, review replies, service descriptions and local landing page outlines from structured templates.' },
  { key: 'projects', icon: '▦', title: 'Clients & Projects', href: '/dashboard/projects', desc: 'Organise clients, their websites and projects so every audit and report is attached to the right business.' },
  { key: 'reports', icon: '▤', title: 'PDF Reports', href: '/dashboard/reports', desc: 'Turn audit results into clean, client-ready PDF reports you can download and send.' },
];

const STEPS = [
  { n: '1', title: 'Create your free account', desc: 'Register as an SEO specialist or business owner in under a minute. No credit card, no paid APIs.' },
  { n: '2', title: 'Run an audit', desc: 'Enter a website URL or business details. The crawler checks real pages and returns scored, explained issues.' },
  { n: '3', title: 'Fix, track, report', desc: 'Work through critical issues first, mark them fixed, re-audit to compare progress, and export a PDF report.' },
];

const AUDIENCES = [
  { icon: '▦', title: 'Agencies', desc: 'Audit every client site from one dashboard, keep clients and projects organised, and send branded PDF reports that show exactly what was fixed.' },
  { icon: '⚿', title: 'Freelancers', desc: 'Win local SEO clients with a real audit instead of a sales pitch. Find the critical issues, show the score, then sell the fix.' },
  { icon: '⌖', title: 'Business Owners', desc: 'See why competitors outrank you on Google Maps and search — in plain language, with a clear list of what to fix first.' },
];

export default function HomePage() {
  const [platform, setPlatform] = useState('Local SEO Toolkit');
  const [user, setUser] = useState(null);

  useEffect(() => {
    const s = getSettings();
    if (s.platformName) setPlatform(s.platformName);
    setUser(currentUser());
  }, []);

  return (
    <div style={{ background: '#f4f7fc', minHeight: '100vh' }}>
      {/* Local mode banner */}
      {!isSupabaseConfigured && (
        <div style={{ background: '#fef3c7', color: '#92400e', textAlign: 'center', padding: '9px 16px', fontSize: 13.5, fontWeight: 600 }}>
          Currently running in Local Mode: accounts &amp; data stored in your browser; cloud sync coming when Supabase is connected.
        </div>
      )}

      {/* Nav */}
      <header style={{ background: '#07142e', color: '#fff' }}>
        <div style={{ maxWidth: 1180, margin: '0 auto', padding: '16px 22px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#fff', textDecoration: 'none' }}>
            <span style={{ width: 38, height: 38, borderRadius: 10, background: '#2563eb', display: 'grid', placeItems: 'center', fontWeight: 900, fontSize: 18 }}>⌖</span>
            <span style={{ fontWeight: 900, fontSize: 17 }}>{platform}</span>
          </Link>
          <nav style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <a href="#tools" style={{ color: '#bcd2f5', textDecoration: 'none', fontSize: 14, fontWeight: 600, padding: '8px 10px' }}>Tools</a>
            <a href="#how" style={{ color: '#bcd2f5', textDecoration: 'none', fontSize: 14, fontWeight: 600, padding: '8px 10px' }}>How it works</a>
            <a href="#who" style={{ color: '#bcd2f5', textDecoration: 'none', fontSize: 14, fontWeight: 600, padding: '8px 10px' }}>Who it&apos;s for</a>
            {user ? (
              <Link href="/dashboard" className="btn" style={{ textDecoration: 'none' }}>Open Dashboard</Link>
            ) : (
              <>
                <Link href="/login" style={{ color: '#fff', textDecoration: 'none', fontSize: 14, fontWeight: 700, padding: '9px 14px', border: '1px solid rgba(255,255,255,.35)', borderRadius: 10 }}>Log in</Link>
                <Link href="/register" className="btn" style={{ textDecoration: 'none' }}>Get started free</Link>
              </>
            )}
          </nav>
        </div>

        {/* Hero */}
        <div className="fade" style={{ maxWidth: 1180, margin: '0 auto', padding: '64px 22px 76px', textAlign: 'center' }}>
          <div style={{ marginBottom: 18 }}><ModeBadge /></div>
          <h1 style={{ fontSize: 'clamp(32px,5.2vw,56px)', fontWeight: 900, lineHeight: 1.12, maxWidth: 860, margin: '0 auto' }}>
            Rank higher on Google Maps &amp; local search
          </h1>
          <p style={{ color: '#bcd2f5', fontSize: 'clamp(15px,2vw,18px)', lineHeight: 1.65, maxWidth: 720, margin: '20px auto 0' }}>
            {platform} is a free local SEO platform for specialists, agencies and business owners:
            website audits, local SEO checks, Google Business Profile scoring, keyword research,
            competitor analysis and client-ready PDF reports — no paid APIs, no invented metrics.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 32 }}>
            {user ? (
              <Link href="/dashboard" className="btn" style={{ textDecoration: 'none', padding: '14px 28px', fontSize: 15 }}>Go to your dashboard →</Link>
            ) : (
              <>
                <Link href="/register" className="btn" style={{ textDecoration: 'none', padding: '14px 28px', fontSize: 15 }}>Create free account →</Link>
                <Link href="/login" style={{ color: '#fff', textDecoration: 'none', fontWeight: 700, fontSize: 15, padding: '14px 28px', border: '1px solid rgba(255,255,255,.35)', borderRadius: 10 }}>Log in</Link>
              </>
            )}
          </div>
          <p style={{ color: '#7d9ccf', fontSize: 13, marginTop: 18 }}>
            Free to use · Real page crawling · Honest pass / fail / manual checks · PDF reports
          </p>
        </div>
      </header>

      {/* Tools */}
      <section id="tools" style={{ maxWidth: 1180, margin: '0 auto', padding: '64px 22px 10px' }}>
        <h2 style={{ fontSize: 30, fontWeight: 900, color: '#07142e', textAlign: 'center' }}>Everything you need for local SEO</h2>
        <p style={{ color: '#5b6f92', textAlign: 'center', maxWidth: 640, margin: '12px auto 36px', lineHeight: 1.6 }}>
          Ten connected tools that share your clients, projects and audit history — run an audit once, reuse the data everywhere.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(250px,1fr))', gap: 16 }}>
          {TOOLS.map((t) => (
            <Link key={t.key} href={t.href} className="card fade" style={{ padding: 22, textDecoration: 'none', color: 'inherit', display: 'block' }}>
              <div style={{ width: 44, height: 44, borderRadius: 12, background: '#eff6ff', color: '#2563eb', display: 'grid', placeItems: 'center', fontSize: 19, fontWeight: 900 }}>{t.icon}</div>
              <h3 style={{ fontWeight: 800, fontSize: 16.5, color: '#07142e', margin: '14px 0 6px' }}>{t.title}</h3>
              <p style={{ color: '#5b6f92', fontSize: 14, lineHeight: 1.6 }}>{t.desc}</p>
              <span style={{ color: '#2563eb', fontWeight: 700, fontSize: 13.5, display: 'inline-block', marginTop: 12 }}>Open tool →</span>
            </Link>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" style={{ maxWidth: 1180, margin: '0 auto', padding: '64px 22px 10px' }}>
        <h2 style={{ fontSize: 30, fontWeight: 900, color: '#07142e', textAlign: 'center' }}>How it works</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 16, marginTop: 36 }}>
          {STEPS.map((s) => (
            <div key={s.n} className="card fade" style={{ padding: 26 }}>
              <div style={{ width: 40, height: 40, borderRadius: '50%', background: '#2563eb', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 900, fontSize: 17 }}>{s.n}</div>
              <h3 style={{ fontWeight: 800, fontSize: 16.5, color: '#07142e', margin: '16px 0 6px' }}>{s.title}</h3>
              <p style={{ color: '#5b6f92', fontSize: 14, lineHeight: 1.65 }}>{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Audiences */}
      <section id="who" style={{ maxWidth: 1180, margin: '0 auto', padding: '64px 22px 70px' }}>
        <h2 style={{ fontSize: 30, fontWeight: 900, color: '#07142e', textAlign: 'center' }}>Built for the people who do local SEO</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 16, marginTop: 36 }}>
          {AUDIENCES.map((a) => (
            <div key={a.title} className="card fade" style={{ padding: 26, background: 'linear-gradient(180deg,#ffffff,#f7faff)' }}>
              <div style={{ fontSize: 26, color: '#2563eb', fontWeight: 900 }}>{a.icon}</div>
              <h3 style={{ fontWeight: 800, fontSize: 17, color: '#07142e', margin: '12px 0 6px' }}>{a.title}</h3>
              <p style={{ color: '#5b6f92', fontSize: 14, lineHeight: 1.65 }}>{a.desc}</p>
            </div>
          ))}
        </div>

        <div className="fade" style={{ background: 'linear-gradient(135deg,#07142e,#0a1f45)', borderRadius: 20, padding: '42px 30px', textAlign: 'center', color: '#fff', marginTop: 48 }}>
          <h2 style={{ fontSize: 26, fontWeight: 900 }}>Run your first local SEO audit today</h2>
          <p style={{ color: '#bcd2f5', margin: '12px auto 24px', maxWidth: 560, lineHeight: 1.65 }}>
            Create a free account, enter a website, and get a scored list of exactly what to fix to rank locally.
          </p>
          {user ? (
            <Link href="/dashboard/audit" className="btn" style={{ textDecoration: 'none', padding: '13px 26px' }}>Run a website audit →</Link>
          ) : (
            <Link href="/register" className="btn" style={{ textDecoration: 'none', padding: '13px 26px' }}>Get started free →</Link>
          )}
        </div>
      </section>

      {/* Footer */}
      <footer style={{ background: '#07142e', color: '#93b4e8' }}>
        <div style={{ maxWidth: 1180, margin: '0 auto', padding: '38px 22px', display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 260px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ width: 32, height: 32, borderRadius: 9, background: '#2563eb', display: 'grid', placeItems: 'center', fontWeight: 900, color: '#fff' }}>⌖</span>
              <span style={{ fontWeight: 900, color: '#fff' }}>{platform}</span>
            </div>
            <p style={{ fontSize: 13.5, lineHeight: 1.65, marginTop: 12, maxWidth: 340 }}>
              Free local SEO audits, GBP checks, keyword research and PDF reports for agencies, freelancers and local businesses.
            </p>
            <div style={{ marginTop: 14 }}><ModeBadge /></div>
          </div>
          <div style={{ flex: '1 1 170px' }}>
            <div style={{ color: '#fff', fontWeight: 800, fontSize: 14, marginBottom: 12 }}>Tools</div>
            {TOOLS.slice(0, 5).map((t) => (
              <div key={t.key} style={{ marginBottom: 8 }}>
                <Link href={t.href} style={{ color: '#93b4e8', textDecoration: 'none', fontSize: 13.5 }}>{t.title}</Link>
              </div>
            ))}
          </div>
          <div style={{ flex: '1 1 170px' }}>
            <div style={{ color: '#fff', fontWeight: 800, fontSize: 14, marginBottom: 12 }}>More</div>
            {TOOLS.slice(5).map((t) => (
              <div key={t.key} style={{ marginBottom: 8 }}>
                <Link href={t.href} style={{ color: '#93b4e8', textDecoration: 'none', fontSize: 13.5 }}>{t.title}</Link>
              </div>
            ))}
          </div>
          <div style={{ flex: '1 1 170px' }}>
            <div style={{ color: '#fff', fontWeight: 800, fontSize: 14, marginBottom: 12 }}>Account</div>
            <div style={{ marginBottom: 8 }}><Link href="/register" style={{ color: '#93b4e8', textDecoration: 'none', fontSize: 13.5 }}>Create account</Link></div>
            <div style={{ marginBottom: 8 }}><Link href="/login" style={{ color: '#93b4e8', textDecoration: 'none', fontSize: 13.5 }}>Log in</Link></div>
            <div style={{ marginBottom: 8 }}><Link href="/forgot-password" style={{ color: '#93b4e8', textDecoration: 'none', fontSize: 13.5 }}>Forgot password</Link></div>
            <div style={{ marginBottom: 8 }}><Link href="/dashboard" style={{ color: '#93b4e8', textDecoration: 'none', fontSize: 13.5 }}>Dashboard</Link></div>
          </div>
        </div>
        <div style={{ borderTop: '1px solid rgba(255,255,255,.12)', padding: '16px 22px', textAlign: 'center', fontSize: 12.5 }}>
          © {new Date().getFullYear()} {platform}. {isSupabaseConfigured ? 'Cloud Mode · Supabase connected.' : 'Local Mode · accounts & data stored in your browser.'}
        </div>
      </footer>
    </div>
  );
}
