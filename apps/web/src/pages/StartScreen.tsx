import { Clapperboard, Play } from 'lucide-react'
import './StartScreen.css'

export default function StartScreen() {
  return <main className="start-screen">
    <img className="start-screen-backdrop" src="/assets/pixel/office/2dpig/LargePixelOffice.png" alt="" />
    <div className="start-screen-shade" aria-hidden="true" />
    <div className="start-screen-brand"><Clapperboard size={20} aria-hidden="true" /><span>ANIME PRODUCTION COMMITTEE</span></div>
    <section className="start-screen-hero" aria-labelledby="start-screen-title">
      <p className="start-screen-kicker">从一间工作室，到一部作品</p>
      <h1 id="start-screen-title">动画制作委员会</h1>
      <p className="start-screen-tagline">经营你的动画工作室，做出下一部作品。</p>
      <a className="start-screen-cta" href="?view=prototype"><Play size={19} fill="currentColor" aria-hidden="true" />开始创作</a>
    </section>
    <footer className="start-screen-footer">V4 规则核心 · 单人经营</footer>
  </main>
}
