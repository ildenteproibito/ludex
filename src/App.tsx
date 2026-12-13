import { Nav } from './components/Nav'
import { Hero } from './components/Hero'
import { Marquee } from './components/Marquee'
import { LibraryDemo } from './components/LibraryDemo'
import { FeatureTabs } from './components/FeatureTabs'
import { Features } from './components/Features'
import { OpenSource } from './components/OpenSource'
import { Footer } from './components/Footer'
import { CommandPalette } from './components/CommandPalette'
import { LegalSheet } from './components/LegalSheet'
import { SiteLangProvider } from './lang'

export default function App() {
  return (
    <SiteLangProvider>
      <Nav />
      <main id="main">
        <Hero />
        <Marquee />
        <LibraryDemo />
        <FeatureTabs />
        <Features />
        <OpenSource />
      </main>
      <Footer />
      <CommandPalette />
      <LegalSheet />
    </SiteLangProvider>
  )
}
