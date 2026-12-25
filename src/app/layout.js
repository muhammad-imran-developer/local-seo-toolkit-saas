import './globals.css';
import { ToastHost } from '@/components/ui';
export const metadata = {
  title: 'Local SEO Toolkit — Free Local SEO Audit Tools',
  description: 'Free local SEO toolkit: website SEO audit, local SEO audit, Google Business Profile checker, local keyword research, competitor analysis, schema generator and white-label PDF reports.',
};
export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}<ToastHost/></body></html>;
}
