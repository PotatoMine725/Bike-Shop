import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { StoreSelect } from '@/components/StoreSelect'

import bannerAccessoriesImg from '@/assets/banner-accessories.jpg'
import bannerMtbImg from '@/assets/banner-mtb.jpg'
import { useHomeCatalog } from '@/features/catalog/useHomeCatalog'
import { formatVnd } from '@/lib/format'
import { messages } from '@/lib/messages'
import { formatProductImageUrl } from '@/lib/productImage'

const HERO_FALLBACK_IMAGES = [
  'https://images.unsplash.com/photo-1789145349184-bb9032f6caa9?auto=format&fit=crop&w=1600&q=85',
  bannerMtbImg,
  'https://images.unsplash.com/photo-1471506480208-91b3a4cc78be?auto=format&fit=crop&w=1600&q=85',
] as const

const HERO_DEFAULT_SLIDES = [
  {
    slug: null as string | null,
    tag: '01 · ROAD',
    name: messages.homeHeroHighlightName,
    price: null as string | null,
    spec: messages.homeHeroHighlightSpec,
    image: HERO_FALLBACK_IMAGES[0],
  },
  {
    slug: null as string | null,
    tag: '02 · MTB',
    name: messages.homeHeroSlide2Name,
    price: null as string | null,
    spec: messages.homeHeroSlide2Spec,
    image: HERO_FALLBACK_IMAGES[1],
  },
  {
    slug: null as string | null,
    tag: '03 · TOURING',
    name: messages.homeHeroSlide3Name,
    price: null as string | null,
    spec: messages.homeHeroSlide3Spec,
    image: HERO_FALLBACK_IMAGES[2],
  },
]

function recommendQuickFrameSize(heightCm: number): string {
  if (heightCm < 160) return 'XS'
  if (heightCm < 170) return 'S'
  if (heightCm < 180) return 'M'
  if (heightCm < 190) return 'L'
  return 'XL'
}

const WORKSHOP_BIKE_IMAGE =
  'https://images.pexels.com/photos/5807638/pexels-photo-5807638.jpeg?auto=compress&cs=tinysrgb&w=1400'

const CATEGORY_IMAGES: Record<string, string> = {
  road: 'https://images.pexels.com/photos/5807629/pexels-photo-5807629.jpeg?auto=compress&cs=tinysrgb&w=1200',
  mtb: bannerMtbImg,
  touring:
    'https://images.unsplash.com/photo-1471506480208-91b3a4cc78be?auto=format&fit=crop&w=1200&q=85',
  hybrid:
    'https://images.unsplash.com/photo-1657103454905-dc1853cf3746?auto=format&fit=crop&w=1200&q=85',
  'phu-kien': bannerAccessoriesImg,
}

const DEFAULT_CATEGORY_IMAGE =
  'https://images.unsplash.com/photo-1600672221069-552a7f041615?auto=format&fit=crop&w=1200&q=85'

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function ScrollReveal({
  children,
  direction = 'up',
  delayMs = 0,
  className = '',
}: {
  children: ReactNode
  direction?: 'up' | 'left' | 'right'
  delayMs?: number
  className?: string
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [visible, setVisible] = useState(
    () => typeof IntersectionObserver === 'undefined' || prefersReducedMotion(),
  )

  useEffect(() => {
    if (visible) return
    const node = ref.current
    if (!node || typeof IntersectionObserver === 'undefined') return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -30px 0px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [visible])

  const hiddenTransform =
    direction === 'left'
      ? 'translate-y-10 md:translate-y-0 md:-translate-x-14 opacity-0'
      : direction === 'right'
        ? 'translate-y-10 md:translate-y-0 md:translate-x-14 opacity-0'
        : 'translate-y-10 opacity-0'

  return (
    <div
      ref={ref}
      style={delayMs > 0 ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={`transition-[opacity,transform] duration-[600ms] ease-out ${
        visible ? 'translate-x-0 translate-y-0 opacity-100' : hiddenTransform
      } ${className}`}
    >
      {children}
    </div>
  )
}

const CYCLIST_OVERLAP_IMAGE =
  'https://images.pexels.com/photos/5807629/pexels-photo-5807629.jpeg?auto=compress&cs=tinysrgb&w=1000'

const testimonials = [
  { quote: messages.homeTestimonial1Quote, author: messages.homeTestimonial1Author },
  { quote: messages.homeTestimonial2Quote, author: messages.homeTestimonial2Author },
  { quote: messages.homeTestimonial3Quote, author: messages.homeTestimonial3Author },
] as const

function OverlappingCyclistBanner() {
  const sectionRef = useRef<HTMLElement | null>(null)
  const [offsetY, setOffsetY] = useState(0)
  const [activeSlide, setActiveSlide] = useState(0)

  useEffect(() => {
    if (prefersReducedMotion()) return

    let frameId = 0
    const update = () => {
      const node = sectionRef.current
      if (!node) return
      const rect = node.getBoundingClientRect()
      const vh = window.innerHeight || 800
      const progress = Math.max(0, Math.min(1, (vh - rect.top) / (vh + rect.height)))
      setOffsetY((progress - 0.5) * -36)
    }

    const onScroll = () => {
      if (frameId) return
      frameId = window.requestAnimationFrame(() => {
        frameId = 0
        update()
      })
    }

    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (frameId) window.cancelAnimationFrame(frameId)
    }
  }, [])

  const current = testimonials[activeSlide]

  function handlePrev() {
    setActiveSlide((prev) => (prev - 1 + testimonials.length) % testimonials.length)
  }

  function handleNext() {
    setActiveSlide((prev) => (prev + 1) % testimonials.length)
  }

  return (
    <section
      ref={sectionRef}
      aria-label={messages.homeCommunityEyebrow}
      className="relative left-1/2 w-screen -translate-x-1/2 pt-2 sm:pt-10"
    >
      {/* Top white editorial band with giant outline watermark */}
      <div className="relative overflow-hidden bg-white pt-4 pb-8 sm:pt-10 sm:pb-24">
        <p
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-[15vw] leading-none font-black tracking-tighter text-neutral-100 uppercase select-none lg:text-[180px]"
        >
          {messages.homeCommunityWatermark}
        </p>
        <div className="relative mx-auto max-w-7xl px-4 text-center sm:px-10 lg:pl-[380px] lg:text-left">
          <p className="text-xs font-bold tracking-[0.22em] text-orange-500 uppercase">
            {messages.homeCommunityEyebrow}
          </p>
          <h2 className="mt-2 max-w-2xl text-xl font-black tracking-tight text-neutral-950 sm:text-4xl">
            {messages.homeCommunityTitle}
          </h2>
        </div>
      </div>

      {/* Bottom full-bleed dark charcoal testimonial banner with overlapping cyclist photo */}
      <div className="relative bg-neutral-950 text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            background:
              'radial-gradient(500px circle at 55% 40%, rgba(255, 94, 20, 0.28), transparent 65%)',
          }}
        />
        <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-6 px-4 py-10 sm:gap-10 sm:px-10 sm:py-14 lg:grid-cols-12 lg:py-20">
          {/* Overlapping high-contrast monochrome cyclist breaking the white/dark seam */}
          <div className="relative flex justify-center lg:col-span-4 lg:-mt-44 lg:justify-start">
            <div
              className="w-full max-w-[220px] overflow-hidden rounded-2xl border-2 border-white/15 bg-neutral-900 shadow-[0_20px_45px_rgba(0,0,0,0.5)] will-change-transform sm:max-w-[320px] sm:shadow-[0_30px_60px_rgba(0,0,0,0.55)]"
              style={{ transform: `translate3d(0, ${offsetY}px, 0)` }}
            >
              <img
                src={CYCLIST_OVERLAP_IMAGE}
                alt={messages.homeCommunityTitle}
                loading="lazy"
                className="h-[200px] w-full object-cover grayscale contrast-125 transition-transform duration-700 ease-out hover:scale-105 sm:h-[360px] lg:h-[400px]"
              />
            </div>
          </div>

          {/* Editorial quote & prev/next controls */}
          <div className="flex flex-col items-center text-center lg:col-span-8 lg:px-8">
            <span
              aria-hidden="true"
              className="font-serif text-4xl leading-none font-black text-orange-500 select-none sm:text-6xl"
            >
              “
            </span>
            <blockquote className="mt-1.5 max-w-2xl text-base leading-relaxed font-semibold text-neutral-100 sm:mt-2 sm:text-xl">
              {current.quote}
            </blockquote>
            <p className="mt-4 text-xs font-bold tracking-[0.2em] text-orange-400 uppercase sm:mt-5">
              {current.author}
            </p>

            <div className="mt-5 flex items-center gap-3 sm:mt-7">
              <button
                type="button"
                onClick={handlePrev}
                aria-label={messages.homeTestimonialPrev}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 text-neutral-300 transition-colors hover:border-orange-500 hover:bg-orange-500 hover:text-white"
              >
                ←
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label={messages.homeTestimonialNext}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 text-neutral-300 transition-colors hover:border-orange-500 hover:bg-orange-500 hover:text-white"
              >
                →
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

function FallbackBikeIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 220 130"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="52" cy="92" r="30" />
      <circle cx="168" cy="92" r="30" />
      <path d="M52 92 94 42h56l-44 50H52Z" />
      <path d="M106 92 84 26m-14 0h28" />
      <path d="M168 92 142 20h22" />
    </svg>
  )
}

const spotlights = [
  {
    title: messages.homeSpotlightRoadTitle,
    description: messages.homeSpotlightRoadDesc,
    to: '/products?category=road',
    tag: 'ROAD',
    image:
      'https://images.pexels.com/photos/5807629/pexels-photo-5807629.jpeg?auto=compress&cs=tinysrgb&w=1200',
  },
  {
    title: messages.homeSpotlightMtbTitle,
    description: messages.homeSpotlightMtbDesc,
    to: '/products?category=mtb',
    tag: 'MTB',
    image: bannerMtbImg,
  },
  {
    title: messages.homeSpotlightTouringTitle,
    description: messages.homeSpotlightTouringDesc,
    to: '/products?category=touring',
    tag: 'TOURING',
    image:
      'https://images.unsplash.com/photo-1471506480208-91b3a4cc78be?auto=format&fit=crop&w=1200&q=85',
  },
] as const

const facilities = [
  {
    title: messages.homeFeatureShippingTitle,
    description: messages.homeFeatureShippingDesc,
    icon: (
      <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 18.75a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 0 1-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m3 0h1.125c.621 0 1.129-.504 1.09-1.124a17.902 17.902 0 0 0-3.213-9.193 2.056 2.056 0 0 0-1.58-.86H14.25M16.5 18.75h-2.25m0-11.177v-.958c0-.568-.422-1.048-.987-1.106a48.554 48.554 0 0 0-10.026 0 1.106 1.106 0 0 0-.987 1.106v7.635m12-6.677v6.677m0 4.5v-4.5m0 0h-12" />
      </svg>
    ),
  },
  {
    title: messages.homeFeatureWarrantyTitle,
    description: messages.homeFeatureWarrantyDesc,
    icon: (
      <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />
      </svg>
    ),
  },
  {
    title: messages.homeFeatureSizeTitle,
    description: messages.homeFeatureSizeDesc,
    icon: (
      <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path strokeLinecap="round" strokeLinejoin="round" d="M11.42 15.17 17.25 21A2.652 2.652 0 0 0 21 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 1 1-3.586-3.586l6.837-5.63m5.108-.233c.55-.164 1.163-.188 1.743-.14a4.5 4.5 0 0 0 4.486-6.336l-3.276 3.277a3.004 3.004 0 0 1-2.25-2.25l3.276-3.276a4.5 4.5 0 0 0-6.336 4.486c.091 1.076-.071 2.264-.904 2.95l-.102.085m-1.745 1.437L5.909 7.5H4.5L2.25 3.75l1.5-1.5L7.5 4.5v1.409l4.26 4.26m-1.745 1.437 1.745-1.437m6.615 8.206L15.75 15.75M4.867 19.125h.008v.008h-.008v-.008Z" />
      </svg>
    ),
  },
] as const

const workshopSteps = [
  { num: '01', title: messages.homeWorkshopStep1Title, desc: messages.homeWorkshopStep1Desc },
  { num: '02', title: messages.homeWorkshopStep2Title, desc: messages.homeWorkshopStep2Desc },
  { num: '03', title: messages.homeWorkshopStep3Title, desc: messages.homeWorkshopStep3Desc },
  { num: '04', title: messages.homeWorkshopStep4Title, desc: messages.homeWorkshopStep4Desc },
] as const

export function HomePage() {
  const { status, categories, products, errorMessage, retry } = useHomeCatalog()
  const [heroTilt, setHeroTilt] = useState({ x: 0, y: 0 })
  const [heroPaused, setHeroPaused] = useState(false)
  const [activeHeroIndex, setActiveHeroIndex] = useState(0)
  const [activeProductTab, setActiveProductTab] = useState<string>('all')
  const [riderHeightCm, setRiderHeightCm] = useState(172)
  const touchStartXRef = useRef<number | null>(null)

  const heroSlides =
    products.length > 0
      ? products.slice(0, 3).map((product, index) => ({
          slug: product.slug as string | null,
          tag: `0${index + 1} · ${product.category.toUpperCase()}`,
          name: product.name,
          price: formatVnd(product.min_price) as string | null,
          spec: `${product.brand} · ${product.category}`,
          image: product.image_url ?? HERO_FALLBACK_IMAGES[index % HERO_FALLBACK_IMAGES.length],
        }))
      : HERO_DEFAULT_SLIDES

  const safeHeroIndex = activeHeroIndex % heroSlides.length

  useEffect(() => {
    if (heroPaused || heroSlides.length <= 1 || prefersReducedMotion()) return
    const timer = window.setInterval(() => {
      setActiveHeroIndex((prev) => (prev + 1) % heroSlides.length)
    }, 4500)
    return () => window.clearInterval(timer)
  }, [heroPaused, heroSlides.length])

  const activeHeroSlide = heroSlides[safeHeroIndex]
  const recommendedSize = recommendQuickFrameSize(riderHeightCm)

  const productTabs = Array.from(
    new Map(products.map((item) => [item.category_slug, item.category])).entries(),
  )
  const filteredProducts =
    activeProductTab === 'all'
      ? products
      : products.filter((item) => item.category_slug === activeProductTab)

  function handleHeroPointerMove(event: PointerEvent<HTMLElement>) {
    setHeroPaused(true)
    if (prefersReducedMotion()) return
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    const nx = (event.clientX - rect.left) / rect.width - 0.5
    const ny = (event.clientY - rect.top) / rect.height - 0.5
    setHeroTilt({ x: nx, y: ny })
  }

  function handleHeroPointerLeave() {
    setHeroPaused(false)
    setHeroTilt({ x: 0, y: 0 })
  }

  return (
    <div className="-my-10 space-y-12 sm:-my-16 sm:space-y-20">
      {/* 1. Full-Bleed RIDEZ Signature Hero + 3-Column Photo Action Strip */}
      <div>
        <section data-store-banner=""
          onPointerMove={handleHeroPointerMove}
          onPointerLeave={handleHeroPointerLeave}
          className="relative left-1/2 w-screen -translate-x-1/2 overflow-hidden bg-neutral-950 text-white lg:flex lg:min-h-[calc(100svh-4.5rem)] lg:items-center"
        >
          {/* Dynamic cursor-reactive ambient glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-transform duration-300 ease-out"
            style={{
              transform: `translate3d(${heroTilt.x * 28}px, ${heroTilt.y * 20}px, 0)`,
              background:
                'radial-gradient(600px circle at 68% 45%, rgba(255, 94, 20, 0.22), transparent 65%)',
            }}
          />

          {/* Signature RIDEZ vertical orange architectural column */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-[12%] hidden w-72 bg-orange-500 transition-transform duration-500 ease-out lg:block xl:w-88"
            style={{
              transform: `translate3d(${heroTilt.x * -16}px, 0, 0)`,
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 right-[8%] hidden h-96 w-96 rounded-full border-[32px] border-white/10 transition-transform duration-500 ease-out lg:block"
            style={{
              transform: `translate3d(${heroTilt.x * -24}px, ${heroTilt.y * -18}px, 0)`,
            }}
          />

          <div className="relative mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-8 px-4 py-10 sm:gap-10 sm:px-10 sm:py-20 lg:grid-cols-12 lg:py-16">
            <div className="space-y-5 sm:space-y-6 lg:col-span-5">
              <p className="inline-flex items-center gap-2 text-xs font-bold tracking-[0.22em] text-orange-400 uppercase">
                <span className="h-0.5 w-7 bg-orange-500" />
                {messages.homeHeroEyebrow}
              </p>

              <div className="space-y-2">
                <h1
                  aria-label={messages.appName}
                  className="text-4xl leading-[0.95] font-black tracking-tight text-white uppercase italic sm:text-6xl xl:text-7xl"
                >
                  <span aria-hidden="true" className="inline-flex flex-wrap">
                    {Array.from(messages.appName).map((char, index) => (
                      <span
                        key={`${char}-${index}`}
                        className="hero-letter-bounce inline-block"
                        style={{ animationDelay: `${index * 55}ms` }}
                      >
                        {char === ' ' ? '\u00A0' : char}
                      </span>
                    ))}
                  </span>
                </h1>
                <p className="text-base font-bold text-neutral-200 sm:text-xl">{messages.tagline}</p>
              </div>

              <p className="max-w-lg text-sm leading-relaxed text-neutral-300 sm:text-base">
                {messages.homeHeroSubtitle}
              </p>

              <div className="grid grid-cols-2 gap-2.5 pt-1 sm:flex sm:flex-wrap sm:gap-3 sm:pt-2">
                <Link
                  to="/products"
                  className="cta-light-sweep inline-flex min-h-11 items-center justify-center rounded-lg bg-orange-500 px-4 py-3 text-center text-xs font-black tracking-wider text-white uppercase shadow-lg shadow-orange-500/25 transition-all duration-200 hover:bg-orange-600 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400 sm:px-7 sm:py-3.5"
                >
                  {messages.homePrimaryCta}
                </Link>
                <Link
                  to="/products?category=mtb"
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-white/25 bg-white/5 px-4 py-3 text-center text-xs font-black tracking-wider text-white uppercase transition-all duration-200 hover:border-orange-400 hover:text-orange-400 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400 sm:px-7 sm:py-3.5"
                >
                  {messages.homeSecondaryCta}
                </Link>
              </div>

              <div className="grid max-w-md grid-cols-3 gap-4 border-t border-white/10 pt-6">
                <div>
                  <p className="text-sm font-black tracking-wide text-white">
                    {messages.homeHeroStatMaterialValue}
                  </p>
                  <p className="mt-0.5 text-xs text-neutral-400">
                    {messages.homeHeroStatMaterialLabel}
                  </p>
                </div>
                <div>
                  <p className="text-sm font-black tracking-wide text-orange-400">
                    {messages.homeHeroStatQualityValue}
                  </p>
                  <p className="mt-0.5 text-xs text-neutral-400">
                    {messages.homeHeroStatQualityLabel}
                  </p>
                </div>
                <div>
                  <p className="text-sm font-black tracking-wide text-white">
                    {messages.homeHeroStatSupportValue}
                  </p>
                  <p className="mt-0.5 text-xs text-neutral-400">
                    {messages.homeHeroStatSupportLabel}
                  </p>
                </div>
              </div>
            </div>

            <div className="relative space-y-3 sm:space-y-4 lg:col-span-7">
              <div className="relative">
                <div
                  onTouchStart={(event) => {
                    touchStartXRef.current = event.touches[0]?.clientX ?? null
                  }}
                  onTouchEnd={(event) => {
                    if (touchStartXRef.current === null || heroSlides.length <= 1) return
                    const endX = event.changedTouches[0]?.clientX ?? touchStartXRef.current
                    const delta = endX - touchStartXRef.current
                    touchStartXRef.current = null
                    if (Math.abs(delta) < 40) return
                    setActiveHeroIndex((prev) =>
                      delta < 0
                        ? (prev + 1) % heroSlides.length
                        : (prev - 1 + heroSlides.length) % heroSlides.length,
                    )
                  }}
                  className="relative h-[220px] overflow-hidden rounded-2xl border border-white/15 bg-neutral-900 shadow-2xl transition-transform duration-300 ease-out sm:h-[400px] lg:h-[460px] xl:h-[500px]"
                  style={{
                    transform: `perspective(1100px) rotateY(${heroTilt.x * 7}deg) rotateX(${heroTilt.y * -5}deg) translate3d(${heroTilt.x * 14}px, ${heroTilt.y * 10}px, 0)`,
                  }}
                >
                  {heroSlides.map((slide, index) => (
                    <img
                      key={`${slide.slug ?? slide.tag}-${index}`}
                      src={formatProductImageUrl(slide.image, { aspectRatio: '4:3', width: 960 })}
                      alt={slide.name}
                      aria-hidden={index !== safeHeroIndex}
                      className={`absolute inset-0 h-full w-full object-cover transition-[opacity,transform] duration-700 ease-out ${
                        index === safeHeroIndex
                          ? 'scale-100 opacity-100'
                          : 'pointer-events-none scale-105 opacity-0'
                      }`}
                    />
                  ))}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-neutral-950/70 via-neutral-950/15 to-transparent sm:from-neutral-950/90"
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-neutral-900/95 px-4 py-3.5 backdrop-blur-md sm:absolute sm:inset-x-4 sm:bottom-4 sm:mt-0 sm:bg-neutral-950/85 sm:px-5 sm:py-4">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold tracking-widest text-orange-400 uppercase">
                      {messages.homeHeroHighlightBadge}
                    </p>
                    <p className="mt-0.5 truncate text-base font-black text-white">
                      {activeHeroSlide.name}
                    </p>
                    <p className="truncate text-xs text-neutral-300">{activeHeroSlide.spec}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    {activeHeroSlide.price && (
                      <p className="text-base font-black text-orange-400 tabular-nums sm:text-lg">
                        {activeHeroSlide.price}
                      </p>
                    )}
                    <Link
                      to={activeHeroSlide.slug ? `/products/${activeHeroSlide.slug}` : '/products'}
                      className="rounded-lg bg-white/10 px-3 py-2 text-[11px] font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-500"
                    >
                      {messages.homeHeroViewBike}
                    </Link>
                  </div>
                </div>
              </div>

              {/* Interactive Flagship Bike Switcher: Dots on mobile, 3-card switcher on desktop */}
              {heroSlides.length > 1 && (
                <>
                  <div className="flex items-center justify-center gap-2 pt-1 sm:hidden">
                    {heroSlides.map((slide, index) => {
                      const isActive = index === safeHeroIndex
                      return (
                        <button
                          key={`dot-${slide.slug ?? slide.tag}-${index}`}
                          type="button"
                          onClick={() => setActiveHeroIndex(index)}
                          aria-label={slide.name}
                          aria-pressed={isActive}
                          className="flex h-8 items-center justify-center px-1"
                        >
                          <span
                            className={`block h-2 rounded-full transition-all duration-300 ${
                              isActive
                                ? 'w-7 bg-orange-500'
                                : 'w-2 bg-white/30 hover:bg-white/55'
                            }`}
                          />
                        </button>
                      )
                    })}
                  </div>

                  <div className="hidden sm:grid sm:grid-cols-3 sm:gap-2.5">
                    {heroSlides.map((slide, index) => {
                      const isActive = index === safeHeroIndex
                      return (
                        <button
                          key={`${slide.slug ?? slide.tag}-${index}`}
                          type="button"
                          onClick={() => setActiveHeroIndex(index)}
                          aria-pressed={isActive}
                          className={`rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                            isActive
                              ? 'border-orange-500 bg-neutral-900 text-white shadow-lg shadow-orange-500/15'
                              : 'border-white/10 bg-neutral-900/60 text-neutral-400 hover:border-white/30 hover:text-white'
                          }`}
                        >
                          <p
                            className={`truncate text-[10px] font-black tracking-widest uppercase ${
                              isActive ? 'text-orange-400' : 'text-neutral-500'
                            }`}
                          >
                            {slide.tag}
                          </p>
                          <p className="mt-0.5 truncate text-xs font-bold">{slide.name}</p>
                        </button>
                      )
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Full-Bleed 3-Column Photo Action Strip (RIDEZ Singletrack / Trail / Road) */}
        <section
          aria-label={messages.homeSpotlightSectionLabel}
          className="relative left-1/2 grid w-screen -translate-x-1/2 grid-cols-1 divide-y divide-white/10 bg-neutral-950 md:grid-cols-3 md:divide-x md:divide-y-0"
        >
          {spotlights.map((item, index) => (
            <ScrollReveal key={item.tag} direction="up" delayMs={index * 130} className="h-full">
              <Link
                to={item.to}
                className="group relative flex h-full min-h-[164px] flex-col justify-end overflow-hidden p-5 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 sm:min-h-[280px] sm:p-8"
              >
                <img
                  src={item.image}
                  alt={item.title}
                  loading="lazy"
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-110"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-neutral-950 via-neutral-950/65 to-neutral-950/25 transition-opacity duration-500 group-hover:opacity-90"
                />
                <div className="relative space-y-1.5 transition-transform duration-300 ease-out group-hover:-translate-y-1 sm:space-y-2">
                  <span className="inline-block h-1 w-7 bg-orange-500 transition-all duration-300 group-hover:w-16 sm:w-8" />
                  <h2 className="text-lg font-black tracking-tight uppercase sm:text-xl">
                    {item.title}
                  </h2>
                  <p className="max-w-sm text-xs leading-relaxed text-neutral-200">
                    {item.description}
                  </p>
                  <span className="mt-2 inline-flex w-fit items-center rounded bg-orange-500 px-3.5 py-1.5 text-[11px] font-black tracking-wider text-white uppercase transition-colors group-hover:bg-orange-600 sm:mt-3 sm:px-4 sm:py-2">
                    {messages.homeSpotlightAction}
                  </span>
                </div>
              </Link>
            </ScrollReveal>
          ))}
        </section>
      </div>

      {/* 2. Facilities & Features — Full-Bleed Contrast Surface with Elevated Cards */}
      <ScrollReveal>
        <section
          aria-label={messages.homeFacilitiesLabel}
          className="relative left-1/2 w-screen -translate-x-1/2 border-y border-neutral-200 bg-neutral-100 py-10 sm:py-16"
        >
          <div className="mx-auto max-w-6xl space-y-6 px-4 sm:space-y-10 sm:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <div className="mx-auto mb-2.5 h-1 w-10 bg-orange-500 sm:mb-3 sm:w-12" />
              <h2 className="text-xl font-black tracking-tight text-neutral-950 uppercase sm:text-3xl">
                {messages.homeFacilitiesHeading}
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-6">
              {facilities.map((item) => (
                <div
                  key={item.title}
                  className="group flex flex-row items-start gap-3.5 rounded-2xl border border-neutral-200/90 bg-white p-4 text-left shadow-sm transition-all duration-300 ease-out hover:-translate-y-1 hover:border-orange-500 hover:shadow-xl sm:flex-col sm:items-center sm:gap-0 sm:p-7 sm:text-center"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600 ring-1 ring-orange-200/80 transition-all duration-300 ease-out group-hover:bg-orange-500 group-hover:text-white group-hover:ring-orange-500 sm:h-14 sm:w-14 sm:rounded-2xl">
                    {item.icon}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-neutral-950 sm:mt-5 sm:text-base">
                      {item.title}
                    </h3>
                    <p className="mt-1 max-w-xs text-xs leading-relaxed text-neutral-600 sm:mt-2 sm:text-sm">
                      {item.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* 3. Featured Products — High-Res Studio Gallery */}
      <ScrollReveal>
        <section className="space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-neutral-200 pb-5">
            <div>
              <p className="text-xs font-bold tracking-[0.18em] text-orange-500 uppercase">
                {messages.homeFeaturedEyebrow}
              </p>
              <h2 className="mt-1 text-2xl font-black tracking-tight text-neutral-950 uppercase sm:text-3xl">
                {messages.homeFeaturedTitle}
              </h2>
            </div>
            <Link
              to="/products"
              className="text-xs font-black tracking-wider text-neutral-900 uppercase underline decoration-orange-500 decoration-2 underline-offset-4 transition-colors hover:text-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
            >
              {messages.homeViewAllProducts}
            </Link>
          </div>

          {status === 'loading' && (
            <div className="space-y-4">
              <p role="status" className="text-sm font-medium text-neutral-600">
                {messages.homeLoadingProducts}
              </p>
              <div
                className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
                aria-hidden="true"
              >
                {[1, 2, 3].map((item) => (
                  <div
                    key={item}
                    className="h-80 animate-pulse rounded-2xl border border-neutral-200 bg-neutral-100"
                  />
                ))}
              </div>
            </div>
          )}

          {status === 'error' && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800"
            >
              <p className="text-sm font-medium">{errorMessage ?? messages.homeLoadError}</p>
              <button
                type="button"
                onClick={retry}
                className="rounded-lg bg-red-700 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
              >
                {messages.retry}
              </button>
            </div>
          )}

          {status === 'success' && products.length === 0 && (
            <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 p-10 text-center">
              <p className="text-sm font-medium text-neutral-600">{messages.homeEmptyProducts}</p>
              <Link
                to="/products"
                className="mt-4 inline-flex rounded-lg bg-neutral-950 px-5 py-2.5 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
              >
                {messages.homeViewAllProducts}
              </Link>
            </div>
          )}

          {status === 'success' && products.length > 0 && (
            <div className="space-y-6">
              {productTabs.length > 1 && (
                <>
                  {/* Mobile: sleek custom RIDEZ dropdown */}
                  <div className="sm:hidden">
                    <label htmlFor="home-featured-category" className="sr-only">
                      {messages.filterCategory}
                    </label>
                    <StoreSelect
                      id="home-featured-category"
                      label={messages.filterCategory}
                      value={activeProductTab}
                      options={[
                        { value: 'all', label: messages.homeFeaturedFilterAll },
                        ...productTabs.map(([slug, label]) => ({ value: slug, label })),
                      ]}
                      onChange={setActiveProductTab}
                      buttonClassName="bg-white shadow-xs"
                    />
                  </div>

                  {/* Tablet / Desktop: pill tabs */}
                  <div className="hidden flex-wrap gap-2 sm:flex">
                    <button
                      type="button"
                      onClick={() => setActiveProductTab('all')}
                      aria-pressed={activeProductTab === 'all'}
                      className={`min-h-9 rounded-full px-4 py-1.5 text-xs font-bold tracking-wide transition-colors ${
                        activeProductTab === 'all'
                          ? 'bg-neutral-950 text-white'
                          : 'border border-neutral-200 bg-white text-neutral-700 hover:border-orange-500 hover:text-orange-600'
                      }`}
                    >
                      {messages.homeFeaturedFilterAll}
                    </button>
                    {productTabs.map(([slug, label]) => (
                      <button
                        key={slug}
                        type="button"
                        onClick={() => setActiveProductTab(slug)}
                        aria-pressed={activeProductTab === slug}
                        className={`min-h-9 rounded-full px-4 py-1.5 text-xs font-bold tracking-wide transition-colors ${
                          activeProductTab === slug
                            ? 'bg-neutral-950 text-white'
                            : 'border border-neutral-200 bg-white text-neutral-700 hover:border-orange-500 hover:text-orange-600'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              )}

              <div
                key={activeProductTab}
                className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3"
              >
                {filteredProducts.map((product, index) => (
                <Link
                  key={product.id}
                  to={`/products/${product.slug}`}
                  style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
                  className="card-stagger-enter group flex flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white transition-all duration-300 ease-out hover:-translate-y-1.5 hover:border-orange-500 hover:shadow-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 sm:rounded-2xl"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-neutral-100 bg-white">
                    {product.image_url ? (
                      <img
                        src={formatProductImageUrl(product.image_url, {
                          aspectRatio: '4:3',
                          width: 640,
                        })}
                        alt={product.name}
                        loading="lazy"
                        className="h-full w-full object-contain transition-transform duration-500 ease-out group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center p-4 sm:p-6">
                        <FallbackBikeIcon className="h-20 w-32 text-neutral-400 transition-colors group-hover:text-orange-500 sm:h-28 sm:w-44" />
                      </div>
                    )}
                    <span
                      className={`absolute top-2 left-2 rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase shadow-sm sm:top-3.5 sm:left-3.5 sm:px-2.5 sm:py-1 sm:text-[11px] ${
                        product.in_stock
                          ? 'bg-neutral-950/90 text-white'
                          : 'bg-neutral-300 text-neutral-700'
                      }`}
                    >
                      {product.in_stock ? messages.inStock : messages.outOfStock}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-3 sm:p-5">
                    <div>
                      <p className="truncate text-[11px] font-semibold text-neutral-500 sm:text-xs">
                        {product.brand} · {product.category}
                      </p>
                      <h3 className="mt-1 line-clamp-2 text-sm font-black text-neutral-950 transition-colors group-hover:text-orange-600 sm:text-base">
                        {product.name}
                      </h3>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-neutral-100 pt-2.5 sm:mt-4 sm:pt-3.5">
                      <p className="text-sm font-black text-orange-600 tabular-nums sm:text-lg">
                        {formatVnd(product.min_price)}
                      </p>
                      <span className="hidden text-xs font-bold text-neutral-500 transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-orange-600 sm:inline">
                        {messages.homeCategoriesAction}
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
              </div>
            </div>
          )}
        </section>
      </ScrollReveal>

      {/* 4. RIDEZ Overlapping Cyclist & Community Testimonial Banner */}
      <OverlappingCyclistBanner />

      {/* 5. Full-Bleed Dark Workshop & Repair Showcase */}
      <section data-store-banner="" className="relative left-1/2 w-screen -translate-x-1/2 overflow-hidden bg-neutral-950 text-white">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-7 px-4 py-10 sm:gap-12 sm:px-10 sm:py-16 lg:grid-cols-12 lg:py-20">
          <ScrollReveal direction="left" className="lg:col-span-6">
            <div className="group relative overflow-hidden rounded-2xl border border-white/10 shadow-2xl">
              <img
                src={WORKSHOP_BIKE_IMAGE}
                alt={messages.homeWorkshopTitle}
                loading="lazy"
                className="h-[200px] w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105 sm:h-[360px] lg:h-[400px]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-neutral-950/60 via-transparent to-orange-500/15"
              />
            </div>
          </ScrollReveal>

          <ScrollReveal direction="right" delayMs={100} className="space-y-6 lg:col-span-6">
            <div>
              <p className="text-xs font-bold tracking-[0.2em] text-orange-400 uppercase">
                {messages.homeWorkshopEyebrow}
              </p>
              <h2 className="mt-2 text-2xl font-black tracking-tight uppercase sm:text-3xl">
                {messages.homeWorkshopTitle}
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-neutral-300">
                {messages.homeWorkshopDesc}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              {workshopSteps.map((step) => (
                <div
                  key={step.num}
                  className="space-y-1 border-l-2 border-orange-500/70 pl-4 transition-colors hover:border-orange-400"
                >
                  <p className="text-xs font-black tracking-widest text-orange-400">{step.num}</p>
                  <h3 className="text-sm font-bold text-white">{step.title}</h3>
                  <p className="text-xs leading-relaxed text-neutral-400">{step.desc}</p>
                </div>
              ))}
            </div>

            {/* Interactive Height-to-Frame-Size Quick Finder */}
            <div className="rounded-2xl border border-white/10 bg-neutral-900/90 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="home-rider-height"
                  className="text-xs font-bold tracking-wider text-orange-400 uppercase"
                >
                  {messages.homeSizeFinderTitle}
                </label>
                <span className="font-mono text-sm font-black text-white">{riderHeightCm} cm</span>
              </div>
              <input
                id="home-rider-height"
                type="range"
                min={150}
                max={200}
                step={1}
                value={riderHeightCm}
                onChange={(event) => setRiderHeightCm(Number(event.target.value))}
                className="mt-3 w-full accent-orange-500"
              />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-neutral-300">
                  {messages.homeSizeFinderRecommendedLabel}:{' '}
                  <strong className="ml-1 inline-flex rounded bg-orange-500 px-2 py-0.5 font-mono text-sm font-black text-white">
                    {recommendedSize}
                  </strong>
                </p>
                <Link
                  to={`/products?frame_size=${encodeURIComponent(recommendedSize)}`}
                  className="inline-flex items-center justify-center rounded-lg bg-white px-4 py-2 text-xs font-black tracking-wider text-neutral-950 uppercase transition-colors hover:bg-orange-500 hover:text-white"
                >
                  {messages.homeSizeFinderCtaPrefix} {recommendedSize}
                </Link>
              </div>
            </div>

            <div className="pt-1">
              <Link
                to="/products"
                className="inline-flex items-center justify-center rounded-lg border border-white/25 px-6 py-3 text-xs font-black tracking-wider text-white uppercase transition-colors hover:border-orange-500 hover:text-orange-400 active:scale-[0.98]"
              >
                {messages.homeViewAllProducts}
              </Link>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* 5. Featured Categories — High-Res Photo Bento */}
      {categories.length > 0 && (
        <ScrollReveal>
          <section aria-label={messages.homeCategoriesTitle} className="space-y-6">
            <div>
              <p className="text-xs font-bold tracking-[0.18em] text-orange-500 uppercase">
                {messages.homeCategoriesEyebrow}
              </p>
              <h2 className="mt-1 text-2xl font-black tracking-tight text-neutral-950 uppercase sm:text-3xl">
                {messages.homeCategoriesTitle}
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              {categories.map((category) => {
                const imageUrl = CATEGORY_IMAGES[category.slug] ?? DEFAULT_CATEGORY_IMAGE
                return (
                  <Link
                    key={category.slug}
                    to={`/products?category=${encodeURIComponent(category.slug)}`}
                    className="group relative flex min-h-[240px] flex-col justify-end overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-950 p-7 text-white transition-all duration-300 hover:border-orange-500 hover:shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
                  >
                    <img
                      src={imageUrl}
                      alt={category.name}
                      loading="lazy"
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-110"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-neutral-950 via-neutral-950/55 to-neutral-950/15"
                    />
                    <div className="relative transition-transform duration-300 ease-out group-hover:-translate-y-1">
                      <span className="mb-3 inline-block h-1 w-10 bg-orange-500 transition-all duration-300 group-hover:w-16" />
                      <h3 className="text-xl font-black tracking-tight uppercase">
                        {category.name}
                      </h3>
                      <span className="mt-1.5 inline-flex items-center text-xs font-bold tracking-wider text-orange-400 uppercase group-hover:text-orange-300">
                        {messages.homeCategoriesAction}
                      </span>
                    </div>
                  </Link>
                )
              })}
            </div>
          </section>
        </ScrollReveal>
      )}

      {/* 6. Full-Bleed Vibrant Orange Brand Band CTA */}
      <ScrollReveal>
        <section className="relative left-1/2 w-screen -translate-x-1/2 bg-orange-500 text-white">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-6 py-14 sm:px-10">
            <div className="max-w-xl space-y-2">
              <h2 className="text-2xl font-black tracking-tight uppercase italic sm:text-4xl">
                {messages.homePromoTitle}
              </h2>
              <p className="text-sm text-orange-50 sm:text-base">{messages.homePromoSubtitle}</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/products"
                className="inline-flex items-center justify-center rounded-lg bg-neutral-950 px-7 py-3.5 text-xs font-black tracking-wider text-white uppercase transition-colors hover:bg-neutral-800 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                {messages.homePromoCta}
              </Link>
            </div>
          </div>
        </section>
      </ScrollReveal>
    </div>
  )
}
