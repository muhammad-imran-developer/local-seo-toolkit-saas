'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { logoutUser, getSettings } from '@/lib/store';
import { ModeBadge } from './ui';

const NAV = [
  ['/dashboard','◧','Dashboard'], ['/dashboard/audit','◎','Website SEO Audit'],
  ['/dashboard/local-audit','⌖','Local SEO Audit'], ['/dashboard/gbp-audit','⬢','GBP Audit'],
  ['/dashboard/keywords','⚿','Keyword Research'], ['/dashboard/competitors','⚔','Competitors'],
  ['/dashboard/schema','{}','Schema Tools'], ['/dashboard/tools','⚒','SEO Tools'],
  ['/dashboard/content-tools','✎','Content Tools'], ['/dashboard/projects','▦','Clients & Projects'],
  ['/dashboard/reports','▤','PDF Reports'], ['/dashboard/profile','◉','Profile'],
  ['/dashboard/settings','⚙','Settings'],
];
export default function Shell({ user, children, title }) {
  const path = usePathname(); const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [platform, setPlatform] = useState('Local SEO Toolkit');
  useEffect(() => { setPlatform(getSettings().platformName || 'Local SEO Toolkit'); }, []);
  const nav = user && user.role === 'admin' ? [...NAV, ['/dashboard/admin','★','Admin Panel']] : NAV;
  const w = collapsed ? 72 : 248;
  const sidebar = (
    <aside style={{width:w,background:'linear-gradient(180deg,#07142e,#0a1f45)',color:'#dbeafe',display:'flex',flexDirection:'column',position:'fixed',top:0,bottom:0,left:0,zIndex:50,transition:'width .2s',overflowY:'auto'}}>
      <div style={{padding:'20px 18px',display:'flex',alignItems:'center',gap:10}}>
        <div style={{width:38,height:38,borderRadius:10,background:'#2563eb',display:'grid',placeItems:'center',fontWeight:900,color:'#fff',flexShrink:0}}>⌖</div>
        {!collapsed && <div><div style={{fontWeight:900,color:'#fff',fontSize:15,lineHeight:1.15}}>{platform}</div>
        <div style={{fontSize:11,color:'#93b4e8'}}>Rank locally. Grow faster.</div></div>}
      </div>
      <nav style={{flex:1,padding:'4px 10px'}}>
        {nav.map(([href,icon,label]) => {
          const active = href === '/dashboard' ? path === href : path.startsWith(href);
          return <Link key={href} href={href} onClick={()=>setMobileOpen(false)} title={label}
            style={{display:'flex',gap:12,alignItems:'center',padding:'10px 12px',borderRadius:10,marginBottom:3,
              background:active?'#2563eb':'transparent',color:active?'#fff':'#bcd2f5',fontSize:14,fontWeight:active?700:500,textDecoration:'none'}}>
            <span style={{width:20,textAlign:'center',flexShrink:0}}>{icon}</span>{!collapsed && label}</Link>;
        })}
      </nav>
      <div style={{padding:14,borderTop:'1px solid rgba(255,255,255,.12)'}}>
        {!collapsed && user && <div style={{fontSize:13,marginBottom:10}}>
          <div style={{fontWeight:800,color:'#fff'}}>{user.name}</div>
          <div style={{color:'#93b4e8',fontSize:12}}>{user.email}</div>
          <span className="badge b-info" style={{marginTop:6}}>{user.role==='admin'?'Admin':user.role==='seo'?'SEO Specialist':'Business Owner'}</span>
        </div>}
        <button onClick={async()=>{await logoutUser();router.replace('/login');}}
          style={{width:'100%',background:'rgba(255,255,255,.08)',color:'#fff',border:0,borderRadius:10,padding:'9px 12px',fontWeight:700,fontSize:14}}>
          {collapsed?'⎋':'Log out'}</button>
      </div>
    </aside>
  );
  return <div>
    <div className="hidden md:block">{sidebar}</div>
    {mobileOpen && <div className="md:hidden">
      <div onClick={()=>setMobileOpen(false)} style={{position:'fixed',inset:0,background:'rgba(7,20,46,.45)',zIndex:49}} />
      {sidebar}
    </div>}
    <div className="shell-main">
      <style>{`.shell-main{margin-left:0;transition:margin-left .2s ease}@media(min-width:768px){.shell-main{margin-left:${w}px}}`}</style>
      <header style={{position:'sticky',top:0,zIndex:40,background:'rgba(255,255,255,.92)',backdropFilter:'blur(8px)',borderBottom:'1px solid #e3eaf6',padding:'14px 22px',display:'flex',alignItems:'center',gap:14,flexWrap:'wrap'}}>
        <button className="btn-ghost" style={{padding:'7px 12px'}} onClick={()=>{ if(window.innerWidth<768) setMobileOpen(!mobileOpen); else setCollapsed(!collapsed); }}>☰</button>
        <h1 style={{fontSize:20,fontWeight:900,color:'#07142e',flex:1}}>{title}</h1>
        <ModeBadge/>
      </header>
      <main className="shell-content" style={{maxWidth:1280,margin:'0 auto'}}>{children}</main>
    </div>
  </div>;
}
