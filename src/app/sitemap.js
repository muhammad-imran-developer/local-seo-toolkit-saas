export default function sitemap(){const base=process.env.NEXT_PUBLIC_SITE_URL||'https://local-seo-toolkit.vercel.app';return ['','/login','/register'].map(p=>({url:base+p,lastModified:new Date()}));}
