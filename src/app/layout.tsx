import type { Metadata, Viewport } from 'next'
import { headers } from 'next/headers'
import { Toaster } from 'sonner'
import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/600.css'
import '@fontsource/ibm-plex-sans/700.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/600.css'
import './globals.css'

export const metadata: Metadata = {
  title: 'HYDRA, project hub',
  description:
    'HYDRA lists PRITHVI, OmniVault, the E-book Generator and Minecraft mods and modpacks with honest status, downloads and changelogs.',
  robots: { index: true, follow: true },
  icons: {
    icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpolygon points='16,2 28,11 23,28 9,28 4,11' fill='none' stroke='%23f0a832' stroke-width='2.5'/%3E%3Ccircle cx='16' cy='16' r='3.5' fill='%23f0a832'/%3E%3C/svg%3E",
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0a0a0c',
}

const themeScript = `(function(){try{var t=localStorage.getItem('hydra-theme')||localStorage.getItem('hub-theme');if(t==='light'||t==='dark'){document.documentElement.setAttribute('data-theme',t)}}catch(e){}})();`

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') || undefined
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        {children}
        <Toaster
          position="bottom-right"
          theme="dark"
          toastOptions={{
            style: {
              borderRadius: '6px',
              border: '1px solid #2e2e35',
              background: '#151518',
              color: '#f4f2ed',
              fontFamily: 'var(--font-display)',
              fontSize: '14px',
            },
          }}
        />
      </body>
    </html>
  )
}
