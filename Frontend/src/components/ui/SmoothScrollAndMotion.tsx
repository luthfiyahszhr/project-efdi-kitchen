/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

interface SmoothScrollContextValue {
  scrollToElement: (target: HTMLElement | null, offset?: number) => void;
}

const SmoothScrollContext = createContext<SmoothScrollContextValue>({
  scrollToElement: (target) => {
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
});

export function useSmoothScroll(): SmoothScrollContextValue {
  return useContext(SmoothScrollContext);
}

export const SmoothScrollProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const location = useLocation();
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    if (prefersReduced) return;

    const lenis = new Lenis({
      duration: 1.0,
      easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 0.96,
      touchMultiplier: 1.4,
    });
    lenisRef.current = lenis;

    lenis.on('scroll', ScrollTrigger.update);

    const update = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(update);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(update);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (lenisRef.current) {
      lenisRef.current.scrollTo(0, { immediate: true });
    } else {
      window.scrollTo(0, 0);
    }
    const timer = window.setTimeout(() => {
      ScrollTrigger.refresh();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [location.pathname]);

  const scrollToElement = useCallback((target: HTMLElement | null, offset = -72) => {
    if (!target) return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (lenisRef.current && !prefersReduced) {
      lenisRef.current.resize();
      lenisRef.current.scrollTo(target, { offset, duration: 0.9 });
    } else {
      target.scrollIntoView({
        behavior: prefersReduced ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  }, []);

  return (
    <SmoothScrollContext.Provider value={{ scrollToElement }}>
      {children}
    </SmoothScrollContext.Provider>
  );
};

interface SplitWordsHeadingProps {
  text: string;
  as?: 'h1' | 'h2' | 'h3';
  className?: string;
  accentWords?: string[];
  delay?: number;
  immediate?: boolean;
}

export const SplitWordsHeading: React.FC<SplitWordsHeadingProps> = ({
  text,
  as: Tag = 'h2',
  className = '',
  accentWords = [],
  delay = 0,
  immediate = false,
}) => {
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  useLayoutEffect(() => {
    const el = headingRef.current;
    if (!el) return;

    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    if (prefersReduced) return;

    const ctx = gsap.context(() => {
      const words = el.querySelectorAll<HTMLElement>('[data-gsap-word]');
      if (words.length === 0) return;

      gsap.fromTo(
        words,
        {
          yPercent: 105,
          opacity: 0,
        },
        {
          yPercent: 0,
          opacity: 1,
          duration: 0.68,
          stagger: 0.04,
          delay,
          ease: 'power3.out',
          scrollTrigger: immediate
            ? undefined
            : {
                trigger: el,
                start: 'top 88%',
                toggleActions: 'play none none none',
              },
        }
      );
    }, el);

    return () => ctx.revert();
  }, [text, delay, immediate]);

  const words = text.trim().split(/\s+/);
  const accentSet = new Set(accentWords.map((w) => w.toLowerCase()));

  return (
    <Tag ref={headingRef} className={className} aria-label={text}>
      {words.map((word, index) => {
        const cleanWord = word.replace(/[.,!?—]/g, '').toLowerCase();
        const isAccent = accentSet.has(cleanWord);
        return (
          <React.Fragment key={`${word}-${index}`}>
            <span
              aria-hidden="true"
              className="inline-block overflow-hidden align-bottom pb-[0.07em]"
            >
              <span
                data-gsap-word
                className={`inline-block will-change-transform ${
                  isAccent ? 'not-italic text-[#205236]' : ''
                }`}
              >
                {word}
              </span>
            </span>
            {index < words.length - 1 ? ' ' : ''}
          </React.Fragment>
        );
      })}
    </Tag>
  );
};
