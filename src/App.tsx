import { Nav } from './components/Nav'
import { Hero } from './components/Hero'
import { Marquee } from './components/Marquee'
import { LibraryDemo } from './components/LibraryDemo'
import { FeatureTabs } from './components/FeatureTabs'
import { Trailer } from './components/Trailer'
import { Features } from './components/Features'
import { Download } from './components/Download'
import { OpenSource } from './components/OpenSource'
import { Footer } from './components/Footer'
import { CommandPalette } from './components/CommandPalette'
import { LegalPage } from './components/LegalPage'
import { SiteLangProvider } from './lang'
import { legalIdFromPath } from './legal'

export default function App() {
  const legalId = legalIdFromPath(window.location.pathname)

  return (
    <SiteLangProvider>
      {legalId ? (
        <LegalPage id={legalId} />
      ) : (
        <>
          <Nav />
          <main id="main">
            <Hero />
            <Marquee />
            <LibraryDemo />
            <FeatureTabs />
            <Trailer />
            <Features />
            <Download />
            <OpenSource />
          </main>
          <Footer />
          <CommandPalette />
        </>
      )}
    </SiteLangProvider>
  )
}
