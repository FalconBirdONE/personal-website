import { useLayoutEffect, useRef, useState } from 'react'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import './App.css'

gsap.registerPlugin(useGSAP)

const name = 'SHARDUL SHINDE'
const latinNames = gsap.utils.shuffle([
  { font: 'syne', lang: 'en', text: name },
  { font: 'bodoni', lang: 'en', text: name },
  { font: 'germania', lang: 'en', text: name },
])
const otherNames = gsap.utils.shuffle([
  { font: 'japanese', lang: 'ja', text: 'シャルドゥル・シンデ' },
  { font: 'chinese', lang: 'zh-Hans', text: '沙尔杜尔·欣德' },
  { font: 'devanagari', lang: 'hi', text: 'शार्दुल शिंदे' },
])
const nameSequence = latinNames.flatMap((version, index) => [version, otherNames[index]])

const words = ['WORK', 'IN', 'PROGRESS']
const phraseGap = '   '
const phrase = words.join(' ') + phraseGap
const bloopers = [
  { text: 'HARSHAD CRYBABY', accent: 'CRYBABY' },
  { text: 'I LOVE ASH', accent: 'ASH' },
  { text: 'CSI GOAT', accent: 'GOAT' },
  { text: 'RONAK GIVE ME MORE MONEY', accent: 'MORE MONEY' },
]
const tickerSpeed = 22
const nameSpeed = 90

function tickerPhrase(row: number, copy: number, blooper?: (typeof bloopers)[number]) {
  const accentSlot = (row * 5 + Math.floor(copy / 6) * 3) % 6
  if (!blooper && (row % 3 === 1 || copy % 6 !== accentSlot)) return phrase

  const text = blooper ? blooper.text + phraseGap : phrase
  const word = blooper?.accent ?? words[(row + copy * 2) % words.length]
  const start = text.indexOf(word)
  return (
    <>
      {text.slice(0, start)}
      <span className="ticker-accent">{word}</span>
      {text.slice(start + word.length)}
    </>
  )
}

function App() {
  const hero = useRef<HTMLElement>(null)
  const measure = useRef<HTMLSpanElement>(null)
  const nameTrack = useRef<HTMLDivElement>(null)
  const nameCycle = useRef<HTMLSpanElement>(null)
  const [nameCycles, setNameCycles] = useState(2)
  const [{ rows, copies }, setLayout] = useState({ rows: 1, copies: 3 })

  useLayoutEffect(() => {
    const viewport = hero.current!
    const sample = measure.current!

    const fitTickers = () => {
      const { width, height } = viewport.getBoundingClientRect()
      const phraseSize = sample.getBoundingClientRect()
      const rows = Math.ceil(height / phraseSize.height)
      // Leave one extra phrase so the stagger stays covered at the wrap.
      const copies = Math.ceil(width / phraseSize.width) + 1
      setLayout((layout) => layout.rows === rows && layout.copies === copies
        ? layout
        : { rows, copies })
    }

    fitTickers()
    const observer = new ResizeObserver(fitTickers)
    observer.observe(viewport)
    observer.observe(sample)

    return () => observer.disconnect()
  }, [])

  useGSAP(() => {
    const motion = gsap.matchMedia()

    motion.add('(prefers-reduced-motion: no-preference)', () => {
      const tickerRows = gsap.utils.toArray<HTMLElement>('.ticker-row', hero.current)
      const tickerTweens = tickerRows.map((row, index) => {
        const moveRight = index % 2 === 1
        return gsap.fromTo(row, { xPercent: moveRight ? -50 : 0 }, {
          xPercent: moveRight ? 0 : -50,
          duration: 1,
          ease: 'none',
          repeat: -1,
        })
      })

      const updateSpeed = () => {
        tickerTweens.forEach((tween, index) => {
          const tickerWidth = tickerRows[index].getBoundingClientRect().width / 2
          tween.timeScale(tickerSpeed / tickerWidth)
        })
      }

      updateSpeed()
      const observer = new ResizeObserver(updateSpeed)
      tickerRows.forEach((row) => observer.observe(row))

      return () => observer.disconnect()
    })

    return () => motion.revert()
  }, { scope: hero, dependencies: [rows, copies], revertOnUpdate: true })

  useGSAP(() => {
    const viewport = hero.current!
    const track = nameTrack.current!
    const cycle = nameCycle.current!
    const motion = gsap.matchMedia()

    motion.add('(prefers-reduced-motion: no-preference)', () => {
      const tapePeriod = parseFloat(getComputedStyle(track).getPropertyValue('--tape-period'))
      let cycleWidth = 0
      let nameOffset = 0
      let tapeOffset = 0

      const fitNames = () => {
        cycleWidth = cycle.getBoundingClientRect().width
        setNameCycles(Math.ceil(viewport.clientWidth / cycleWidth) + 1)
      }

      const advance = (_time: number, deltaTime: number) => {
        const distance = nameSpeed * deltaTime / 1000
        nameOffset = (nameOffset - distance) % cycleWidth
        tapeOffset = (tapeOffset - distance) % tapePeriod
        track.style.setProperty('--name-offset', `${nameOffset}px`)
        track.style.setProperty('--tape-offset', `${tapeOffset}px`)
      }

      fitNames()
      const observer = new ResizeObserver(fitNames)
      observer.observe(viewport)
      observer.observe(cycle)
      gsap.ticker.add(advance)

      return () => {
        gsap.ticker.remove(advance)
        observer.disconnect()
        track.style.removeProperty('--name-offset')
        track.style.removeProperty('--tape-offset')
      }
    })

    return () => motion.revert()
  }, { scope: nameTrack })

  return (
    <main className="hero" ref={hero}>
      <div className="ticker-wall" aria-hidden="true">
        <span className="ticker-measure" ref={measure}>{phrase}</span>
        {Array.from({ length: rows }, (_, index) => {
          const blooperIndex = bloopers.findIndex((_, position) =>
            index === Math.floor(rows * (position + 1) / (bloopers.length + 1)))
          const blooper = bloopers[blooperIndex]
          const blooperSlot = Math.floor(copies * (blooperIndex + 1) / (bloopers.length + 1))
          // A shorter replacement must leave enough text for the row's stagger.
          const rowCopies = blooper && blooper.text.length < phrase.trimEnd().length ? copies + 1 : copies
          const sequence = Array.from({ length: rowCopies }, (_, copy) => (
            <span key={copy}>{tickerPhrase(index, copy, copy === blooperSlot ? blooper : undefined)}</span>
          ))
          return (
            <div className="ticker-row" key={index}
              style={{ marginLeft: `-${(index * 7) % phrase.length}ch` }}>
              <span>{sequence}</span>
              <span>{sequence}</span>
            </div>
          )
        })}
      </div>
      <div className="hero-track" ref={nameTrack}>
        <h1 className="hero-heading" aria-label={name}>
          {Array.from({ length: nameCycles }, (_, index) => (
            <span className="hero-cycle" ref={index === 0 ? nameCycle : undefined}
              aria-hidden="true" key={index}>
              {nameSequence.map((version) => (
                <span className={`hero-name hero-name--${version.font}`} lang={version.lang}
                  key={version.font}>{version.text}</span>
              ))}
            </span>
          ))}
        </h1>
      </div>
    </main>
  )
}

export default App
