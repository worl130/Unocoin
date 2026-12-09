import { useEffect, useMemo, useState } from "react";
import { Activity, Bell, CircleHelp, Eye, EyeOff, Globe2, Menu, Search, ShieldCheck, Sparkles, Wallet, X, LogOut, UserPlus, Users, Copy, RefreshCw } from "lucide-react";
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
const tagline = "Markets · Portfolio · Trading";

function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [query, setQuery] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [authMode, setAuthMode] = useState("signin");
  const [auth, setAuth] = useState({ name: "", email: "", password: "", invite: "" });
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [students, setStudents] = useState([]);
  const [inviteCode, setInviteCode] = useState("");
  const [studentForm, setStudentForm] = useState({ name: "", email: "", password: "", balance: "10000" });
  const [showPassword, setShowPassword] = useState(false);
  const [tradeMode, setTradeMode] = useState("spot");
  const [tradeSide, setTradeSide] = useState("buy");
  const [tradeAsset, setTradeAsset] = useState("BTC");
  const [tradeAmount, setTradeAmount] = useState("100");
  const [tradeDuration, setTradeDuration] = useState("60");
  const [tradeNotice, setTradeNotice] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);
  const [guideCommand, setGuideCommand] = useState("WAIT");
  const [guideAudience, setGuideAudience] = useState("all");
  const [guideNotice, setGuideNotice] = useState("");
  const [guideText, setGuideText] = useState("");
  const [guideTargets, setGuideTargets] = useState([]);
  const [guidanceMessages, setGuidanceMessages] = useState([]);
  const [orders, setOrders] = useState([]);
  const [marketQuotes, setMarketQuotes] = useState([]);
  const [assetBalances, setAssetBalances] = useState([]);
  const [spotOrderType, setSpotOrderType] = useState("market");
  const [spotLimitPrice, setSpotLimitPrice] = useState("67420.50");
  const [tradeBusy, setTradeBusy] = useState(false);
  const [clockNow, setClockNow] = useState(Date.now());
  const [sectionOrders, setSectionOrders] = useState([]);
  const [settlementAmount, setSettlementAmount] = useState("10");
  const [marketPair, setMarketPair] = useState("BTC/USDT");
  const [marketPrice, setMarketPrice] = useState("67420.50");
  const [marketNotice, setMarketNotice] = useState("");

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || !session?.user) { setProfile(null); return; }
    let active = true;
    supabase.from("profiles").select("id,display_name,role,account_status,virtual_balance,section_admin_id,is_main_admin").eq("id", session.user.id).single()
      .then(({ data, error }) => { if (active) { setProfile(data || null); if (error) setNotice(error.message); } });
    return () => { active = false; };
  }, [session]);

  const markets = useMemo(() => sampleMarkets.map((row) => {
    const quote = marketQuotes.find((item) => item.pair === row[2]);
    return quote ? [row[0], row[1], row[2], Number(quote.last_price).toLocaleString(undefined,{maximumFractionDigits:8}), row[4], row[5]] : row;
  }).filter((row) => row.join(" ").toLowerCase().includes(query.toLowerCase())), [query, marketQuotes]);
  useEffect(() => { if (session?.user) { loadOrders(); loadBalances(); } else { setOrders([]); setAssetBalances([]); } }, [session]);
  useEffect(() => { if (profile?.role === "admin") { loadSectionOrders(); loadStudents(); } else { setSectionOrders([]); setStudents([]); } }, [profile]);
  useEffect(() => {
    if (!profile?.section_admin_id) { setGuidanceMessages([]); return; }
    loadGuidance();
    const timer = window.setInterval(loadGuidance, 5000);
    return () => window.clearInterval(timer);
  }, [profile?.section_admin_id]);
  useEffect(() => {
    if (!profile?.section_admin_id) { setMarketQuotes([]); return; }
    loadMarketQuotes();
    const timer = window.setInterval(loadMarketQuotes, 5000);
    return () => window.clearInterval(timer);
  }, [profile?.section_admin_id]);
  useEffect(() => { const timer = window.setInterval(() => setClockNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);

  async function submitAuth(e) {
    e.preventDefault(); setBusy(true); setNotice("");
    try {
      if (!isSupabaseConfigured) throw new Error("Authentication is not configured yet. Add the Supabase project URL and publishable key.");
      if (new URLSearchParams(window.location.search).get("page") === "signup" || authMode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: auth.email.trim(), password: auth.password,
          options: { data: { display_name: auth.name.trim(), invite_code: auth.invite.trim() } }
        });
        if (error) throw error;
        setNotice(data.session ? "Account created successfully." : "Registration received. Check your email to confirm your account.");
        window.history.replaceState({}, "", "/?page=signin");
        setAuthMode("signin");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: auth.email.trim(), password: auth.password });
        if (error) throw error;
        setNotice("Signed in successfully.");
        window.history.replaceState({}, "", "/");
      }
    } catch (err) { setNotice(err.message || "Something went wrong."); }
    finally { setBusy(false); }
  }

  async function signOut() { await supabase.auth.signOut(); setSession(null); setProfile(null); setStudents([]); setNotice("You have signed out."); }

  async function loadMarketQuotes() {
    if (!supabase || !profile?.section_admin_id) return;
    const { data, error } = await supabase.from("market_quotes")
      .select("pair,base_asset,quote_asset,last_price,is_enabled")
      .eq("section_admin_id", profile.section_admin_id).eq("is_enabled", true);
    if (!error) setMarketQuotes(data || []);
  }

  async function loadGuidance() {
    if (!supabase || !profile?.section_admin_id) return;
    const { data, error } = await supabase.from("guidance_messages")
      .select("id,command,message,audience,created_at")
      .eq("section_admin_id", profile.section_admin_id)
      .order("created_at", { ascending: false }).limit(10);
    if (!error) setGuidanceMessages(data || []);
  }

  async function publishGuidance() {
    if (guideAudience === "selected" && guideTargets.length === 0) {
      setGuideNotice("Select at least one account.");
      return;
    }
    setBusy(true);
    setGuideNotice("");
    try {
      const { error } = await supabase.rpc("publish_guidance", {
        p_command: guideCommand,
        p_message: guideText,
        p_target_user_ids: guideAudience === "selected" ? guideTargets : []
      });
      if (error) throw error;
      setGuideNotice("Instruction sent.");
      setGuideText("");
      await loadGuidance();
    } catch (err) { setGuideNotice(err.message || "Could not send the instruction."); }
    finally { setBusy(false); }
  }

  async function loadSectionOrders() {
    if (!supabase || profile?.role !== "admin") return;
    const { data, error } = await supabase.from("trade_orders")
      .select("id,user_id,pair,side,product_type,amount,entry_price,duration_seconds,expires_at,status,outcome,pnl,created_at")
      .order("created_at", { ascending: false }).limit(50);
    if (!error) {
      const ids = [...new Set((data || []).map(order => order.user_id))];
      const { data: accounts } = ids.length ? await supabase.from("profiles").select("id,display_name").in("id", ids) : { data: [] };
      const names = new Map((accounts || []).map(account => [account.id, account.display_name || account.id.slice(0,8)]));
      setSectionOrders((data || []).map(order => ({ ...order, accountName: names.get(order.user_id) || order.user_id.slice(0,8) })));
    }
  }

  async function saveMarketQuote(e) {
    e.preventDefault();
    setBusy(true);
    setMarketNotice("");
    try {
      const { error } = await supabase.rpc("admin_update_market_quote", {
        p_section_admin_id: profile.section_admin_id,
        p_pair: marketPair,
        p_price: Number(marketPrice),
        p_enabled: true
      });
      if (error) throw error;
      await loadMarketQuotes();
      setMarketNotice("Market price updated.");
    } catch (err) { setMarketNotice(err.message || "Could not update market price."); }
    finally { setBusy(false); }
  }

  async function settleOrder(order, outcome) {
    const profitLoss = outcome === "win" ? Math.abs(Number(settlementAmount)) : outcome === "loss" ? -Math.abs(Number(settlementAmount)) : 0;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("admin_settle_duration_order", {
        p_order_id: order.id, p_outcome: outcome, p_pnl: profitLoss, p_result_price: null,
        p_note: "Administrator recorded the result"
      });
      if (error) throw error;
      setNotice("Position result saved.");
      await Promise.all([loadSectionOrders(), loadStudents()]);
    } catch (err) { setNotice(err.message || "Could not save the result."); }
    finally { setBusy(false); }
  }

  async function loadBalances() {
    if (!supabase || !session?.user) return;
    const { data, error } = await supabase.from("asset_balances").select("asset,quantity").eq("user_id", session.user.id).order("asset");
    if (!error) setAssetBalances(data || []);
  }

  async function refreshAccount() {
    if (!session?.user) return;
    await Promise.all([loadOrders(), loadBalances()]);
    const { data } = await supabase.from("profiles").select("id,display_name,role,account_status,virtual_balance,section_admin_id,is_main_admin").eq("id", session.user.id).single();
    if (data) setProfile(data);
  }

  async function loadOrders() {
    if (!supabase || !session?.user) return;
    const { data, error } = await supabase.from("trade_orders").select("*").eq("user_id", session.user.id).order("created_at", { ascending: false }).limit(30);
    if (!error) setOrders(data || []);
  }

  async function cancelOrder(order) {
    setTradeBusy(true);
    try {
      const { error } = await supabase.rpc("cancel_spot_limit_order", { p_order_id: order.id });
      if (error) throw error;
      setTradeNotice("Limit order cancelled.");
      await Promise.all([loadOrders(), loadBalances()]);
      const { data } = await supabase.from("profiles").select("id,display_name,role,account_status,virtual_balance,section_admin_id,is_main_admin").eq("id", session.user.id).single();
      if (data) setProfile(data);
    } catch (err) { setTradeNotice(err.message || "Could not cancel the order."); }
    finally { setTradeBusy(false); }
  }

  async function confirmOrder() {
    if (tradeMode === "spot") {
      setTradeBusy(true);
      setTradeNotice("");
      try {
        if (!supabase || !session?.user) throw new Error("Sign in to place an order.");
        const pair = `${tradeAsset}/${tradeAsset === "BTS" ? "INR" : "USDT"}`;
        const { error } = spotOrderType === "limit"
          ? await supabase.rpc("place_spot_limit_order", {
              p_pair: pair, p_side: tradeSide, p_amount: Number(tradeAmount), p_limit_price: Number(spotLimitPrice)
            })
          : await supabase.rpc("place_spot_market_order", {
              p_pair: pair, p_side: tradeSide, p_amount: Number(tradeAmount)
            });
        if (error) throw error;
        setShowConfirm(false);
        setTradeNotice(spotOrderType === "limit" ? "Limit order placed. It will fill when the market reaches your price." : "Spot order completed.");
        await Promise.all([
          loadOrders(), loadBalances(),
          supabase.from("profiles").select("id,display_name,role,account_status,virtual_balance,section_admin_id,is_main_admin").eq("id", session.user.id).single()
            .then(({ data: nextProfile }) => { if (nextProfile) setProfile(nextProfile); })
        ]);
      } catch (err) { setTradeNotice(err.message || "The order could not be placed."); }
      finally { setTradeBusy(false); }
      return;
    }
    setTradeBusy(true);
    setTradeNotice("");
    try {
      if (!supabase || !session?.user) throw new Error("Sign in to place an order.");
      const pair = `${tradeAsset}/${tradeAsset === "BTS" ? "INR" : "USDT"}`;
      const { error } = await supabase.rpc("place_duration_order", {
        p_pair: pair, p_side: tradeSide, p_amount: Number(tradeAmount), p_duration_seconds: Number(tradeDuration)
      });
      if (error) throw error;
      setShowConfirm(false);
      setTradeNotice("Order started. Your position is now active.");
      await Promise.all([
        loadOrders(),
        supabase.from("profiles").select("id,display_name,role,account_status,virtual_balance,section_admin_id,is_main_admin").eq("id", session.user.id).single()
          .then(({ data: nextProfile }) => { if (nextProfile) setProfile(nextProfile); })
      ]);
    } catch (err) {
      setTradeNotice(err.message || "The order could not be placed.");
    } finally {
      setTradeBusy(false);
    }
  }

  async function loadStudents() {
    if (!supabase) return;
    setBusy(true);
    const { data, error } = await supabase.from("profiles").select("id,display_name,role,account_status,virtual_balance,created_at").eq("role", "student").order("created_at", { ascending: false });
    if (error) setNotice(error.message); else setStudents(data || []);
    setBusy(false);
  }

  async function makeInvite() {
    setBusy(true); setNotice("");
    const { data, error } = await supabase.rpc("create_classroom_invite", { p_max_uses: 25, p_expires_in_days: 30 });
    if (error) setNotice(error.message); else { setInviteCode(data); setNotice("Invite code created. Share it only with authorized users."); }
    setBusy(false);
  }

  async function createStudent(e) {
    e.preventDefault(); setBusy(true); setNotice("");
    try {
      const { data, error } = await supabase.functions.invoke("admin-create-student", { body: {
        display_name: studentForm.name.trim(), email: studentForm.email.trim(),
        password: studentForm.password, initial_balance: Number(studentForm.balance)
      }});
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setNotice("Account created successfully.");
      setStudentForm({ name: "", email: "", password: "", balance: "10000" });
      await loadStudents();
    } catch (err) { setNotice(err.message || "Could not create the user account."); }
    finally { setBusy(false); }
  }

  const authPageMode = new URLSearchParams(window.location.search).get("page") === "signup" ? "signup" : "signin";
  if (new URLSearchParams(window.location.search).get("page") === "signin" || new URLSearchParams(window.location.search).get("page") === "signup") return <div className="auth-route-shell">
    <header className="auth-route-header"><a className="brand" href="/"><span className="brand-mark">◆</span><span>{brand}<small>{tagline}</small></span></a><a href="/">← Markets</a></header>
    <main className="auth-route-main"><div className="auth-route-aside"><div className="eyebrow">ACCOUNT ACCESS</div><h1>{authPageMode === "signin" ? "Welcome back." : "Create your account."}</h1><p>Access your markets, portfolio and trading workspace.</p></div>
      <div className="auth-card auth-route-card"><h3>{authPageMode === "signin" ? "Sign in" : "Create account"}</h3><div className="auth-switch"><a href="/?page=signin">Sign in</a><a href="/?page=signup">Create account</a></div>
        <form className="stack-form" onSubmit={submitAuth}>
          {authPageMode === "signup" && <label>Full name<input required value={auth.name} onChange={e=>setAuth({...auth,name:e.target.value})}/></label>}
          <label>Email address<input required type="email" value={auth.email} onChange={e=>setAuth({...auth,email:e.target.value})}/></label>
          <label>Password<input required minLength="8" type={showPassword?"text":"password"} value={auth.password} onChange={e=>setAuth({...auth,password:e.target.value})}/></label>
          {authPageMode === "signup" && <label>Access code<input required value={auth.invite} onChange={e=>setAuth({...auth,invite:e.target.value})}/></label>}
          <button className="button button-primary" disabled={busy}>{busy ? "Please wait..." : authPageMode === "signin" ? "Sign in" : "Create account"}</button>
        </form>{notice && <p className="notice">{notice}</p>}</div></main></div>;

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#"><span className="brand-mark">◆</span><span>{brand}<small>{tagline}</small></span></a>
      <button className="mobile-toggle" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Toggle navigation">{mobileMenu ? <X/> : <Menu/>}</button>
      <nav className={mobileMenu ? "nav-links open" : "nav-links"}>
        <a className="active" href="#markets">Markets</a><a href="#features">Platform</a><a href="#how">About</a>
        {profile?.role === "admin" && <a href="#admin">Admin</a>}
      </nav>
      <div className="top-actions"><span className="demo-pill">MARKET ACCESS</span>
        {session ? <><span className="signed-in">{profile?.display_name || session.user.email}</span><button className="button button-outline" onClick={signOut}>Sign out</button></> : <a className="button button-outline" href="/?page=signin">Sign in</a>}
      </div>
    </header>

    <main>
      <section className="hero">
        <div className="hero-copy"><div className="eyebrow"><span className="pulse"/> DIGITAL ASSET MARKETS</div>
          <h1>Trade the market.<br/><em>Own your strategy.</em></h1>
          <p>Explore digital asset markets, manage your portfolio and use a streamlined trading workspace with market interface feedback.</p>
          <div className="hero-actions"><a className="button button-primary button-large" href="#markets">Explore markets <span>→</span></a><a className="text-link" href="/?page=signin">Account sign in <span>↗</span></a></div>
          <div className="hero-proof"><span><ShieldCheck size={16}/> Secure account access</span><span><Activity size={16}/> Markets</span><span><Wallet size={16}/> Portfolio tools</span></div>
        </div>
        <div className="hero-panel">
          <div className="panel-top"><span>Account overview</span><span className="live-tag"><i/> MARKET DATA</span></div>
          <div className="balance-label">Available balance</div>
          <div className="balance-value">{profile ? Number(profile.virtual_balance || 0).toLocaleString(undefined,{maximumFractionDigits:2}) : "10,000.00"} <small>USDT</small></div>
          <div className="balance-change">Account balance <span>overview</span></div>
          <div className="mini-chart"><svg viewBox="0 0 440 110" preserveAspectRatio="none" role="img" aria-label="Illustrative portfolio chart"><defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#38d6b0" stopOpacity=".28"/><stop offset="1" stopColor="#38d6b0" stopOpacity="0"/></linearGradient></defs><path d="M0 83 C25 75 30 86 55 66 S95 72 120 52 S155 67 180 42 S215 54 240 33 S275 46 300 24 S340 44 365 19 S405 26 440 8 L440 110 L0 110Z" fill="url(#fill)"/><path d="M0 83 C25 75 30 86 55 66 S95 72 120 52 S155 67 180 42 S215 54 240 33 S275 46 300 24 S340 44 365 19 S405 26 440 8" fill="none" stroke="#38d6b0" strokeWidth="2.5"/></svg></div>
          <div className="panel-foot"><span>Illustrative chart</span><span>Account environment</span></div>
        </div>
      </section>

      <section className="stat-strip"><div><span>Trading mode</span><strong>Markets</strong></div><div><span>Market access</span><strong>Market hours</strong></div><div><span>Account type</span><strong>Personal account</strong></div><div><span>Devices</span><strong>Web + mobile</strong></div></section>

      {session && <section className="section student-panel" id="trade">
        <div className="section-heading"><div><div className="eyebrow">ACCOUNT OVERVIEW</div><h2>Welcome, {profile?.display_name || session.user.email}</h2><p>Your account summary and portfolio balance.</p></div><span className="role-tag">{profile?.role === "admin" ? "Administrator" : "Account"}</span></div>
        <div className="student-summary"><div><span>Available balance</span><strong>{Number(profile?.virtual_balance || 0).toLocaleString(undefined,{maximumFractionDigits:2})} USDT</strong></div><div><span>Account status</span><strong>{profile?.account_status || "active"}</strong></div><div><span>Account email</span><strong>{session.user.email}</strong></div></div>
        {guidanceMessages.length>0 && <div className="account-guidance-feed">{guidanceMessages.slice(0,3).map(message=><div className="account-guidance-item" key={message.id}><strong>{message.command}</strong>{message.message && <span>{message.message}</span>}<small>{new Date(message.created_at).toLocaleString()}</small></div>)}</div>}
        <div className="portfolio-block">
          <div className="portfolio-heading"><div><div className="eyebrow">MY PORTFOLIO</div><h3>Asset holdings</h3><p>Portfolio overview.</p></div><span className="portfolio-total">Portfolio value <strong>{(Number(profile?.virtual_balance||0)+assetBalances.reduce((sum,a)=>sum+Number(a.quantity)*Number(marketQuotes.find(q=>q.pair===`${a.asset}/USDT`)?.last_price||0),0)).toLocaleString(undefined,{style:"currency",currency:"USD",maximumFractionDigits:2})}</strong></span></div>
          <div className="holdings-grid">
            {assetBalances.map((a)=><div className="holding-card" key={a.asset}><span className={"coin coin-"+a.asset.toLowerCase()}>{a.asset.slice(0,1)}</span><div className="holding-name"><strong>{a.asset}</strong><small>{a.asset}</small></div><div className="holding-amount"><strong>{Number(a.quantity).toLocaleString(undefined,{maximumFractionDigits:8})} {a.asset}</strong><small>{(Number(a.quantity)*Number(marketQuotes.find(q=>q.pair===`${a.asset}/USDT`)?.last_price||0)).toLocaleString(undefined,{style:"currency",currency:"USD",maximumFractionDigits:2})}</small></div><b className="positive">Holding</b></div>)}
            {assetBalances.length===0 && <p className="muted">No asset holdings yet. Completed spot purchases will appear here.</p>}
          </div>
        </div>
        <div className="trading-workspace">
          <div className="portfolio-heading"><div><div className="eyebrow">TRADE WORKSPACE</div><h3>Place an order</h3><p>Choose your market, direction and trade settings.</p></div><span className="connection-tag"><i/> MARKET DATA</span></div>
          <div className="trade-mode-switch"><button className={tradeMode==="spot"?"active":""} onClick={()=>{setTradeMode("spot");setTradeNotice("");}}>Spot</button><button className={tradeMode==="duration"?"active":""} onClick={()=>{setTradeMode("duration");setTradeNotice("");}}>Fixed duration</button></div>
          <div className="trade-layout">
            <div className="trade-form">
              <label>Trading pair<select value={tradeAsset} onChange={e=>{setTradeAsset(e.target.value);const pair=`${e.target.value}/${e.target.value==="BTS"?"INR":"USDT"}`;const q=marketQuotes.find(item=>item.pair===pair);if(q)setSpotLimitPrice(String(q.last_price));}}><option value="BTC">BTC / USDT</option><option value="ETH">ETH / USDT</option><option value="BNB">BNB / USDT</option><option value="SOL">SOL / USDT</option><option value="XRP">XRP / USDT</option><option value="ADA">ADA / USDT</option><option value="BTS">BTS / INR</option></select></label>
              <div className="trade-direction"><button className={tradeSide==="buy"?"buy active":"buy"} onClick={()=>setTradeSide("buy")}>Buy</button><button className={tradeSide==="sell"?"sell active":"sell"} onClick={()=>setTradeSide("sell")}>Sell</button></div>
              {tradeMode==="spot" ? <><label>Order type<select value={spotOrderType} onChange={e=>setSpotOrderType(e.target.value)}><option value="market">Market order</option><option value="limit">Limit order</option></select></label>{spotOrderType==="limit" && <label>Limit price (USDT)<input type="number" min="0.00000001" step="any" value={spotLimitPrice} onChange={e=>setSpotLimitPrice(e.target.value)}/></label>}</> : <label>Duration<select value={tradeDuration} onChange={e=>setTradeDuration(e.target.value)}><option value="30">30 seconds</option><option value="60">60 seconds</option><option value="120">120 seconds</option><option value="180">3 minutes</option><option value="300">5 minutes</option><option value="600">10 minutes</option></select></label>}
              <label>Trade amount (USDT)<input type="number" min="1" step="0.01" value={tradeAmount} onChange={e=>setTradeAmount(e.target.value)}/></label>
              <div className="trade-estimate"><span>Estimated order value</span><strong>$ {Math.max(0,Number(tradeAmount)||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}</strong><small>Calculated from your selected market and amount.</small></div>
              <button className={"button trade-submit "+(tradeSide==="buy"?"trade-buy":"trade-sell")} onClick={()=>{setShowConfirm(true);setTradeNotice("");}}>Review {tradeSide} order</button>
              {showConfirm && <div className="order-confirm-panel">
                <div className="confirm-heading"><span className="eyebrow">ORDER REVIEW</span><strong>Confirm your {tradeSide.toUpperCase()} order</strong></div>
                <div className="confirm-row"><span>Market</span><b>{tradeAsset}/{tradeAsset==="BTS"?"INR":"USDT"}</b></div>
                <div className="confirm-row"><span>Trading mode</span><b>{tradeMode==="spot"?"Spot":"Fixed duration"}</b></div>
                {tradeMode==="duration" && <div className="confirm-row"><span>Duration</span><b>{Number(tradeDuration)>=60?(Number(tradeDuration)%60===0?Number(tradeDuration)/60+" min":tradeDuration+" sec"):tradeDuration+" sec"}</b></div>}
                {tradeMode==="spot" && spotOrderType==="limit" && <div className="confirm-row"><span>Limit price</span><b>${Number(spotLimitPrice).toLocaleString()}</b></div>}
                <div className="confirm-row"><span>Trade amount</span><b>${Math.max(0,Number(tradeAmount)||0).toFixed(2)}</b></div>
                <div className="confirm-actions"><button className="button button-outline" onClick={()=>setShowConfirm(false)}>Edit order</button><button className={"button "+(tradeSide==="buy"?"trade-buy":"trade-sell")} disabled={tradeBusy} onClick={confirmOrder}>{tradeBusy ? "Processing..." : "Confirm order"}</button></div>
              </div>}
              {tradeNotice && <p className="notice trade-notice" role="status">{tradeNotice}</p>}
            </div>
            <div className="trade-market-panel">
              <div className="market-panel-top"><span>{tradeAsset} / {tradeAsset==="BTS"?"INR":"USDT"}</span><span className="live-tag"><i/> MARKET WATCH</span></div>
              <strong className="market-panel-price">{Number(marketQuotes.find(q=>q.pair===`${tradeAsset}/USDT`)?.last_price ?? (tradeAsset==="BTC"?67420.5:tradeAsset==="ETH"?3521.8:tradeAsset==="BNB"?602.14:tradeAsset==="SOL"?182.36:tradeAsset==="XRP"?0.6241:tradeAsset==="ADA"?0.4825:3.842)).toLocaleString(undefined,{maximumFractionDigits:8})}</strong>
              <span className="positive">+2.41% <small>Indicative movement</small></span>
              <div className="market-spark"><svg viewBox="0 0 420 120" preserveAspectRatio="none"><path d="M0 96 C25 88 34 100 58 76 S94 86 120 61 S155 75 184 48 S215 64 245 39 S282 52 310 28 S345 42 372 19 S400 24 420 8" fill="none" stroke="#43d6ac" strokeWidth="3"/></svg></div>
              <div className="market-panel-stats"><span>24h high <b>68,190.00</b></span><span>24h low <b>65,820.00</b></span><span>24h volume <b>1,284.6 BTC</b></span></div>
            </div>
          </div>
        </div>
        <div className="positions-panel">
          <div className="portfolio-heading"><div><div className="eyebrow">ACCOUNT ACTIVITY</div><h3>Recent positions</h3></div><button className="button button-outline" onClick={refreshAccount}>Refresh</button></div>
          <div className="positions-list">
            {orders.map(order => <div className="position-row" key={order.id}>
              <span><strong>{order.pair}</strong><small>{order.side.toUpperCase()} · {order.product_type === "duration" ? `${order.duration_seconds}s` : order.product_type}</small></span>
              <span><strong>{Number(order.amount).toLocaleString(undefined,{maximumFractionDigits:2})} USDT</strong><small>Entry {Number(order.entry_price).toLocaleString(undefined,{maximumFractionDigits:6})}</small></span>
              <span className="position-status">{order.status === "open" && order.expires_at ? (() => { const left = Math.max(0, Math.ceil((new Date(order.expires_at).getTime() - clockNow) / 1000)); return left > 0 ? `ACTIVE · ${String(Math.floor(left/60)).padStart(2,"0")}:${String(left%60).padStart(2,"0")}` : "AWAITING RESULT"; })() : order.status === "completed" && order.outcome ? `${order.outcome.toUpperCase()} · ${Number(order.pnl||0).toFixed(2)} USDT` : order.status.toUpperCase()}</span>
              {order.status === "pending" && order.product_type === "spot_limit" && <button className="cancel-order" disabled={tradeBusy} onClick={()=>cancelOrder(order)}>Cancel</button>}
            </div>)}
            {orders.length === 0 && <p className="muted">Your positions will appear here.</p>}
          </div>
        </div>
      </section>}

      <section className="section markets-section" id="markets">
        <div className="section-heading"><div><div className="eyebrow">MARKET OVERVIEW</div><h2>Markets</h2><p>Market quotes are illustrative and managed within this platform.</p></div></div>
        <div className="market-toolbar"><div className="market-tabs"><button className="selected">All assets</button><button>Gainers</button><button>Losers</button></div><label className="search-box"><Search size={16}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search markets"/></label></div>
        <div className="market-table"><div className="market-row market-header"><span>Asset</span><span>Pair</span><span>Indicative price</span><span>24h change</span><span/></div>
          {markets.map((row) => <div className="market-row" key={row[0]}><span className="asset-cell"><b className={"coin coin-"+row[0].toLowerCase()}>{row[0].slice(0,1)}</b><span><strong>{row[1]}</strong><small>{row[0]}</small></span></span><span className="pair">{row[2]}</span><strong className="price">{row[3]}</strong><strong className={row[5] === "up" ? "positive" : "negative"}>{row[4]}</strong><a className="trade-link" href={session ? "#trade" : "/?page=signup"} onClick={()=>{if(session){setTradeAsset(row[0]);const q=marketQuotes.find(item=>item.pair===row[2]);if(q)setSpotLimitPrice(String(q.last_price));}}}>Trade</a></div>)}
          {markets.length === 0 && <div className="empty-state">No matching markets found.</div>}
        </div>
        <p className="data-note">Market quotes are illustrative, account balances are non-redeemable, and orders are not routed to an external exchange. No real-money deposits, withdrawals or asset transfers take place on this platform.</p>
      </section>

      {profile?.role === "admin" && <section className="section admin-section" id="admin">
        <div className="section-heading"><div><div className="eyebrow">ADMIN WORKSPACE</div><h2>Administration</h2><p>Manage accounts, access codes and account activity.</p></div><span className="role-tag admin-tag">ADMIN</span></div>
        <div className="admin-overview">
          <div className="admin-metric"><span>Accounts in section</span><strong>{students.length || "—"}</strong><small>Refresh roster for latest count</small></div>
          <div className="admin-metric"><span>Market environment</span><strong className="positive">Ready to configure</strong><small>Section-specific market settings</small></div>
          <div className="admin-metric"><span>Live guidance</span><strong>{guideCommand}</strong><small>{guideNotice ? "Latest instruction" : "No instruction sent"}</small></div>
        </div>
        <article className="guidance-card">
          <div><div className="eyebrow">ACCOUNT GUIDANCE</div><h3>Send an instruction</h3><p>Publish an instruction to the entire section or selected accounts. It appears in their account workspace.</p></div>
          <div className="guidance-controls">
            <label>Instruction<select value={guideCommand} onChange={e=>setGuideCommand(e.target.value)}>{["BUY","SELL","HOLD","WAIT","STOP TRADING","RESUME TRADING","MARKET UPDATE","PRICE ALERT","SESSION STARTED","SESSION ENDED"].map(v=><option key={v}>{v}</option>)}</select></label>
            <label>Audience<select value={guideAudience} onChange={e=>{setGuideAudience(e.target.value);setGuideTargets([]);}}><option value="all">Entire section</option><option value="selected">Selected accounts</option></select></label>
            {guideAudience==="selected" && <label>Accounts<select multiple value={guideTargets} onChange={e=>setGuideTargets(Array.from(e.target.selectedOptions).map(o=>o.value))}>{students.map(s=><option key={s.id} value={s.id}>{s.display_name || s.id.slice(0,8)}</option>)}</select></label>}
            <label>Message (optional)<textarea value={guideText} onChange={e=>setGuideText(e.target.value)} maxLength={1000} placeholder="Add details for this instruction"/></label>
            <button className="button button-primary" disabled={busy} onClick={publishGuidance}>Send instruction</button>
          </div>
          {guideNotice && <div className="guidance-preview"><span className="pulse"/><strong>{guideNotice}</strong></div>}
        </article>
        <div className="admin-grid">
          <article className="admin-card"><h3><Activity size={18}/> Market prices</h3><p>Update the prices displayed in your section.</p>
            <form className="stack-form" onSubmit={saveMarketQuote}>
              <label>Market pair<select value={marketPair} onChange={e=>{setMarketPair(e.target.value);const q=marketQuotes.find(item=>item.pair===e.target.value);if(q)setMarketPrice(String(q.last_price));}}>{["BTC/USDT","ETH/USDT","BNB/USDT","SOL/USDT","XRP/USDT","ADA/USDT"].map(pair=><option key={pair}>{pair}</option>)}</select></label>
              <label>Market price<input type="number" min="0.00000001" step="any" required value={marketPrice} onChange={e=>setMarketPrice(e.target.value)}/></label>
              <button className="button button-primary" disabled={busy}>Save market price</button>
            </form>
            {marketNotice && <p className="notice">{marketNotice}</p>}
          </article>
          <article className="admin-card"><h3><UserPlus size={18}/> Create account</h3><p>Create a new account and provide its login details securely.</p>
            <form className="stack-form" onSubmit={createStudent}>
              <label>Account name<input required value={studentForm.name} onChange={e=>setStudentForm({...studentForm,name:e.target.value})} placeholder="Full name"/></label>
              <label>Email address<input required type="email" value={studentForm.email} onChange={e=>setStudentForm({...studentForm,email:e.target.value})} placeholder="account@example.com"/></label>
              <label>Temporary password<input required minLength="8" value={studentForm.password} onChange={e=>setStudentForm({...studentForm,password:e.target.value})} placeholder="At least 8 characters"/></label>
              <label>Starting account balance (USDT)<input required type="number" min="0" step="0.01" value={studentForm.balance} onChange={e=>setStudentForm({...studentForm,balance:e.target.value})}/></label>
              <button className="button button-primary" disabled={busy}>Create account</button>
            </form>
          </article>
          <article className="admin-card"><h3><Users size={18}/> Access code</h3><p>Generate a code users can enter during registration.</p>
            <button className="button button-primary" onClick={makeInvite} disabled={busy}>Generate access code</button>
            {inviteCode && <div className="invite-result"><strong>{inviteCode}</strong><button className="icon-button" onClick={()=>navigator.clipboard?.writeText(inviteCode)} aria-label="Copy invite code"><Copy size={16}/></button></div>}
            <small className="muted">Each code allows up to 25 registrations and expires in 30 days.</small>
          </article>
        </div>
        <div className="roster-head"><h3>Account roster</h3><button className="button button-outline" onClick={loadStudents} disabled={busy}><RefreshCw size={14}/> Refresh list</button></div>
        <div className="roster-list">{students.map(s=><div className="roster-row" key={s.id}><span><strong>{s.display_name || "Account"}</strong><small>{s.id.slice(0,8)}…</small></span><strong>{Number(s.virtual_balance || 0).toLocaleString()} USDT</strong><span className="role-tag">{s.account_status}</span></div>)}{students.length===0 && <p className="muted">Select “Refresh list” to load accounts.</p>}</div>

        <div className="roster-head"><h3>Section orders</h3><button className="button button-outline" onClick={loadSectionOrders} disabled={busy}><RefreshCw size={14}/> Refresh orders</button></div>
        <div className="settlement-tools"><label>Result amount (USDT)<input type="number" min="0" step="0.01" value={settlementAmount} onChange={e=>setSettlementAmount(e.target.value)}/></label><small>Win adds this amount as profit. Loss deducts this amount from the stake. Draw returns the stake.</small></div>
        <div className="roster-list">
          {sectionOrders.map(order=><div className="section-order-row" key={order.id}>
            <span><strong>{order.pair} · {order.side.toUpperCase()}</strong><small>{order.accountName} · {order.id.slice(0,8)}… · {Number(order.amount).toFixed(2)} USDT · {order.status}</small></span>
            {order.status === "open" && order.expires_at && new Date(order.expires_at).getTime() <= clockNow
              ? <span className="settlement-actions"><button disabled={busy} onClick={()=>settleOrder(order,"win")}>Win</button><button disabled={busy} onClick={()=>settleOrder(order,"loss")}>Loss</button><button disabled={busy} onClick={()=>settleOrder(order,"draw")}>Draw</button></span>
              : <strong className="position-status">{order.status === "open" ? "ACTIVE" : (order.outcome || order.status).toUpperCase()}</strong>}
          </div>)}
          {sectionOrders.length===0 && <p className="muted">No orders in this section yet.</p>}
        </div>
      </section>}

      <section className="feature-grid section" id="features"><div className="section-heading"><div><div className="eyebrow">PLATFORM TOOLS</div><h2>Everything in one workspace</h2></div></div>
        <article className="feature-card"><span className="feature-icon"><Activity/></span><h3>Market understanding</h3><p>Explore asset pairs, price movements and market information.</p></article>
        <article className="feature-card"><span className="feature-icon"><Wallet/></span><h3>Portfolio management</h3><p>Review asset allocation, account balances and transaction history.</p></article>
        <article className="feature-card"><span className="feature-icon"><ShieldCheck/></span><h3>Account controls</h3><p>Manage access, review account activity and configure permissions.</p></article>
      </section>
      <section className="bottom-cta section" id="how"><div><div className="eyebrow">YOUR MARKETS. YOUR WORKSPACE.</div><h2>Make informed market decisions.</h2><p>Explore the interface, review available markets and manage your account.</p></div><a className="button button-primary" href="/?page=signup">Create account ↗</a></section>

      {session && <section className="account-note section" id="account"><div><Sparkles size={18}/> <strong>Account connected</strong></div><p className="muted">Manage your account from the dashboard.</p></section>}
/main>
    <footer><a className="brand" href="#"><span className="brand-mark">◆</span><span>{brand}<small>{tagline}</small></span></a><span>© {new Date().getFullYear()} {brand}. Digital asset platform.</span><span className="footer-links"><a href="#features">Platform</a><a href="/?page=signin">Account <CircleHelp size={13}/></a><a href="#markets"><Globe2 size={13}/> Markets</a></span></footer>
  </div>;
}
export default App;
