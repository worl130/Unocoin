import { useEffect, useMemo, useState } from "react";
import { Activity, ArrowDownToLine, ArrowUpFromLine, Bell, ChevronDown, CircleHelp, Eye, EyeOff, Globe2, Menu, Search, ShieldCheck, Sparkles, Wallet, X } from "lucide-react";
import { isSupabaseConfigured, supabase } from "./lib/supabase";

const sampleMarkets = [
  ["BTC", "Bitcoin", "BTC/USDT", "67,420.50", "+2.41%", "up"],
  ["ETH", "Ethereum", "ETH/USDT", "3,521.80", "+1.82%", "up"],
  ["BNB", "BNB", "BNB/USDT", "602.14", "-0.62%", "down"],
  ["SOL", "Solana", "SOL/USDT", "182.36", "+4.18%", "up"],
  ["XRP", "XRP", "XRP/USDT", "0.6241", "-1.09%", "down"],
  ["ADA", "Cardano", "ADA/USDT", "0.4825", "+0.73%", "up"],
  ["BTS", "BitShares", "BTS/INR", "3.842", "+0.34%", "up"]
];

const brand = import.meta.env.VITE_BRAND_NAME || "Your Exchange";
const tagline = import.meta.env.VITE_BRAND_TAGLINE || "Digital assets, made clear";

function App() {
  const [session, setSession] = useState(null);
  const [balanceVisible, setBalanceVisible] = useState(true);
  const [query, setQuery] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => listener.subscription.unsubscribe();
  }, []);

  const markets = useMemo(() => sampleMarkets.filter((row) =>
    row.join(" ").toLowerCase().includes(query.toLowerCase())
  ), [query]);

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#"><span className="brand-mark">◆</span><span>{brand}<small>{tagline}</small></span></a>
      <button className="mobile-toggle" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Toggle navigation">{mobileMenu ? <X/> : <Menu/>}</button>
      <nav className={mobileMenu ? "nav-links open" : "nav-links"}>
        <a className="active" href="#markets">Markets</a><a href="#features">Features</a><a href="#how">How it works</a><a href="#security">Security</a>
      </nav>
      <div className="top-actions"><button className="icon-button" aria-label="Notifications"><Bell size={18}/></button>
        {session ? <span className="signed-in">{session.user.email}</span> : <a className="button button-outline" href="#account">Sign in</a>}
        <a className="button button-primary" href="#account">Get started <span>↗</span></a>
      </div>
    </header>

    <main>
      <section className="hero">
        <div className="hero-copy"><div className="eyebrow"><span className="pulse"/> A clearer way to explore digital assets</div>
          <h1>Trade with clarity.<br/><em>Move with confidence.</em></h1>
          <p>Explore digital asset markets through a clean, responsive interface built around transparency and control.</p>
          <div className="hero-actions"><a className="button button-primary button-large" href="#markets">Explore markets <span>→</span></a><a className="text-link" href="#how">How it works <span>↗</span></a></div>
          <div className="hero-proof"><span><ShieldCheck size={16}/> Security-minded design</span><span><Activity size={16}/> Market overview</span></div>
        </div>
        <div className="hero-panel">
          <div className="panel-top"><span>Portfolio overview</span><span className="live-tag"><i/> DEMO</span></div>
          <div className="balance-label">Estimated balance <button className="eye-button" onClick={() => setBalanceVisible(!balanceVisible)}>{balanceVisible ? <Eye size={15}/> : <EyeOff size={15}/>}</button></div>
          <div className="balance-value">{balanceVisible ? "$12,840.50" : "••••••••" } <small>USD</small></div>
          <div className="balance-change">＋ 3.24% <span>sample performance</span></div>
          <div className="mini-chart"><svg viewBox="0 0 440 110" preserveAspectRatio="none" role="img" aria-label="Illustrative portfolio line chart"><defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#38d6b0" stopOpacity=".28"/><stop offset="1" stopColor="#38d6b0" stopOpacity="0"/></linearGradient></defs><path d="M0 83 C25 75 30 86 55 66 S95 72 120 52 S155 67 180 42 S215 54 240 33 S275 46 300 24 S340 44 365 19 S405 26 440 8 L440 110 L0 110Z" fill="url(#fill)"/><path d="M0 83 C25 75 30 86 55 66 S95 72 120 52 S155 67 180 42 S215 54 240 33 S275 46 300 24 S340 44 365 19 S405 26 440 8" fill="none" stroke="#38d6b0" strokeWidth="2.5"/></svg></div>
          <div className="panel-foot"><span>Illustrative data only</span><span>Last 30 days</span></div>
        </div>
      </section>

      <section className="stat-strip"><div><span>Market pairs</span><strong>26 <small>sample set</small></strong></div><div><span>Platform availability</span><strong>24/7 <small>interface</small></strong></div><div><span>Account protection</span><strong><ShieldCheck size={18}/> Security-first</strong></div><div><span>Built for</span><strong>Web + mobile</strong></div></section>

      <section className="section markets-section" id="markets">
        <div className="section-heading"><div><div className="eyebrow">MARKET OVERVIEW</div><h2>Explore the markets</h2><p>Illustrative prices for layout testing. Connect a market-data provider before displaying live prices.</p></div><a className="text-link" href="#how">View all markets ↗</a></div>
        <div className="market-toolbar"><div className="market-tabs"><button className="selected">All assets</button><button>Gainers</button><button>Losers</button></div><label className="search-box"><Search size={16}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search markets"/></label></div>
        <div className="market-table"><div className="market-row market-header"><span>Asset</span><span>Pair</span><span>Indicative price</span><span>24h change</span><span/></div>
          {markets.map((row) => <div className="market-row" key={row[0]}><span className="asset-cell"><b className={"coin coin-"+row[0].toLowerCase()}>{row[0].slice(0,1)}</b><span><strong>{row[1]}</strong><small>{row[0]}</small></span></span><span className="pair">{row[2]}</span><strong className="price">{row[3]}</strong><strong className={row[5] === "up" ? "positive" : "negative"}>{row[4]}</strong><a className="trade-link" href="#account">Explore</a></div>)}
          {markets.length === 0 && <div className="empty-state">No matching markets found.</div>}
        </div>
        <p className="data-note">Demo UI only — no real orders, deposits, withdrawals, balances, or settlement are processed.</p>
      </section>

      <section className="feature-grid section" id="features"><div className="section-heading"><div><div className="eyebrow">DESIGNED AROUND YOU</div><h2>A focused trading experience</h2></div></div>
        <article className="feature-card"><span className="feature-icon"><Activity/></span><h3>Market clarity</h3><p>Organized asset lists and market summaries make it easier to navigate information.</p></article>
        <article className="feature-card"><span className="feature-icon"><Wallet/></span><h3>Account overview</h3><p>A clear foundation for account balances and activity once secure backend services are configured.</p></article>
        <article className="feature-card"><span className="feature-icon"><ShieldCheck/></span><h3>Security-minded</h3><p>Built to add authentication, database access policies, and auditable administrative workflows.</p></article>
      </section>

      <section className="bottom-cta section" id="how"><div><div className="eyebrow">GETTING STARTED</div><h2>Your platform, built step by step.</h2><p>Connect the backend, configure branding, and add each feature in a reviewed development stage.</p></div><a className="button button-primary" href="#account">Configure your platform ↗</a></section>
      <section className="account-note section" id="account"><div><Sparkles size={18}/> <strong>Account services are not enabled yet.</strong></div><p>{isSupabaseConfigured ? "Supabase keys are present. Authentication screens and account policies will be added in the next build step." : "Add your Supabase URL and publishable key to your local environment and Cloudflare Pages settings to enable backend integration."}</p></section>
    </main>
    <footer><a className="brand" href="#"><span className="brand-mark">◆</span><span>{brand}<small>{tagline}</small></span></a><span>© {new Date().getFullYear()} {brand}. Interface foundation.</span><span className="footer-links"><a href="#security">Security</a><a href="#account">Support <CircleHelp size={13}/></a><a href="#markets"><Globe2 size={13}/> Global</a></span></footer>
  </div>;
}

export default App;