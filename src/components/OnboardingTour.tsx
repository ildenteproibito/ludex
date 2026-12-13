import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft, ArrowRight, Check, Gamepad2, Layers, Plus,
  ScanSearch, Search, Settings2, Sparkles, type LucideIcon,
} from "lucide-react";
import { languageOptions, useLanguage } from "../context/LanguageContext";
import { tourText } from "../lib/tourText";
import "./OnboardingTour.css";

export const TOUR_STORAGE_KEY = "ludex_onboarding_v1";

const CARD_WIDTH = 392;
const CARD_HEIGHT = 340;
const MARGIN = 16;

type StepTarget = { selector?: string; icon: LucideIcon };

const stepTargets: StepTarget[] = [
  { icon: Sparkles },
  { selector: '[data-tour="dock"]', icon: Gamepad2 },
  { selector: '[data-tour="search"]', icon: Search },
  { selector: '[data-tour="scan"]', icon: ScanSearch },
  { selector: '[data-tour="add"]', icon: Plus },
  { selector: '[data-tour="library"]', icon: Layers },
  { selector: '[data-tour="settings"]', icon: Settings2 },
  { icon: Check },
];

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export default function OnboardingTour({ onClose }: { onClose: () => void }) {
  const { lang, setLang } = useLanguage();
  const copy = tourText[lang];
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [viewport, setViewport] = useState(0);

  const last = index === copy.steps.length - 1;
  const step = copy.steps[index];
  const targetConfig = stepTargets[index] ?? { icon: Sparkles };
  const Icon = targetConfig.icon;

  const measure = useCallback(() => {
    const selector = targetConfig.selector;
    if (!selector) {
      setRect(null);
      return;
    }
    const element = document.querySelector<HTMLElement>(selector);
    const box = element?.getBoundingClientRect() ?? null;
    setRect(box && box.width > 0 ? box : null);
  }, [targetConfig]);

  useLayoutEffect(() => {
    measure();
    const timer = window.setTimeout(measure, 160);
    const onResize = () => {
      measure();
      setViewport(value => value + 1);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, [measure]);

  const finish = useCallback(() => {
    try { localStorage.setItem(TOUR_STORAGE_KEY, "done"); } catch { /* Storage can be unavailable. */ }
    onClose();
  }, [onClose]);

  const goNext = useCallback(() => {
    if (last) finish();
    else setIndex(current => Math.min(current + 1, copy.steps.length - 1));
  }, [copy.steps.length, finish, last]);

  const goBack = useCallback(() => setIndex(current => Math.max(0, current - 1)), []);

  useEffect(() => setIndex(0), [lang]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); finish(); }
      else if (event.key === "ArrowRight" || event.key === "Enter") { event.preventDefault(); goNext(); }
      else if (event.key === "ArrowLeft") { event.preventDefault(); goBack(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [finish, goBack, goNext]);



  const cardStyle = (() => {
    if (!rect) return undefined;
    const width = Math.min(CARD_WIDTH, window.innerWidth - MARGIN * 2);
    const below = rect.bottom + 20;
    const above = rect.top - 20;
    const top = below + CARD_HEIGHT > window.innerHeight - MARGIN
      ? Math.max(MARGIN, above - CARD_HEIGHT)
      : below;
    const left = clamp(rect.left + rect.width / 2 - width / 2, MARGIN, window.innerWidth - width - MARGIN);
    return { left, top, width };
  })();

  const radius = rect ? (Math.min(rect.width, rect.height) < 60 ? 999 : 16) : 0;

  return <>
    <div className="tour-block" />
    {!rect && <motion.div className="tour-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />}
    {rect && <motion.div
      className="tour-hole"
      key={`hole-${index}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: .18 }}
      style={{ left: rect.left - 7, top: rect.top - 7, width: rect.width + 14, height: rect.height + 14, borderRadius: radius }}
    />}
    <AnimatePresence mode="wait">
      <motion.section
        key={`${lang}-${index}-${viewport}`}
        className={`tour-card ${rect ? "" : "is-centered"}`}
        style={cardStyle}
        initial={{ opacity: 0, y: 14, scale: .97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -10, scale: .98 }}
        transition={{ duration: .22, ease: "easeOut" }}
        role="dialog"
        aria-modal="true"
        aria-label={step.title}
      >
        <div className="tour-top">
          <span className="tour-kicker"><i />{copy.welcomeKicker}</span>
          <span className="tour-counter">{copy.step} {index + 1} {copy.of} {copy.steps.length}</span>
        </div>

        {last
          ? <div className="tour-finish-mark"><Check size={24} /></div>
          : <div className="tour-icon"><Icon size={20} /></div>}

        <h2 className="tour-title">{step.title}</h2>
        <p className="tour-body">{step.body}</p>

        {index === 0 && <div className="tour-langs">
          <span className="tour-body" style={{ width: "100%", fontSize: 10, letterSpacing: ".4px", opacity: .8 }}>{copy.language}</span>
          {languageOptions.map(option => <button key={option.code} type="button" className={`tour-lang ${lang === option.code ? "is-active" : ""}`} onClick={() => setLang(option.code)}>
            {option.name}
          </button>)}
        </div>}

        <div className="tour-progress" aria-hidden="true">
          {copy.steps.map((_, dot) => <span key={dot} className={dot < index ? "done" : dot === index ? "active" : ""} />)}
        </div>

        <div className="tour-actions">
          {!last && <button type="button" className="tour-ghost" onClick={finish}>{copy.skip}</button>}
          <span className="tour-spacer" />
          {index > 0 && <button type="button" className="tour-back" onClick={goBack} aria-label={copy.back}><ArrowLeft size={15} /></button>}
          <button type="button" className="tour-primary" onClick={goNext}>
            {index === 0 ? copy.start : last ? copy.finish : copy.next}
            <ArrowRight size={14} />
          </button>
        </div>
        <p className="tour-hint">{copy.hint}</p>
      </motion.section>
    </AnimatePresence>
  </>;
}
