import { useState, type FormEvent } from "react";
import { Eye, EyeOff, House, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import { loginHaven, type HavenSession } from "../havenApi";

interface HavenLoginProps {
  session: HavenSession | null;
  onAuthenticated: (session: HavenSession) => void;
  onOpenHaven: () => void;
  onOpenLegacy: () => void;
  onLogout: () => void;
}

export default function HavenLogin({ session, onAuthenticated, onOpenHaven, onOpenLegacy, onLogout }: HavenLoginProps) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const nextSession = await loginHaven(username, password);
      setPassword("");
      onAuthenticated(nextSession);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Connexion Haven impossible.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="haven-auth-page" data-testid="haven-login">
      <section className="haven-auth-visual" aria-label="Haven Smart Home API">
        <div className="haven-auth-orbit haven-auth-orbit-one" aria-hidden="true" />
        <div className="haven-auth-orbit haven-auth-orbit-two" aria-hidden="true" />
        <div className="haven-auth-visual-top">
          <a className="haven-brand" href="#haven-login" aria-label="Haven home">
            <span className="haven-brand-mark"><House size={22} strokeWidth={1.6} /></span>
            <span>haven</span>
          </a>
          <span className="haven-auth-context"><i /> HAVEN · API</span>
        </div>
        <div className="haven-auth-visual-copy">
          <p className="haven-auth-kicker">VOTRE MAISON, EN MOUVEMENT</p>
          <h1>Un autre regard<br />sur votre maison.</h1>
          <p>13 devices. 8 sensors.<br />One Haven workspace.</p>
          <div className="haven-auth-visual-stats">
            <span><strong>13</strong> appareils</span>
            <span><strong>8</strong> capteurs</span>
            <span><Sparkles size={14} /> Assistant IA</span>
          </div>
        </div>
        <div className="haven-auth-visual-foot"><ShieldCheck size={15} /> Authentification Haven distincte du legacy</div>
      </section>

      <section className="haven-auth-card" aria-labelledby="haven-login-title">
        <div className="haven-auth-card-brand"><span className="haven-brand-mark"><House size={20} /></span><span>haven</span></div>
        <p className="haven-auth-eyebrow">MAISON CONNECTÉE · HAVEN</p>
        <h2 id="haven-login-title">Connexion Haven</h2>
        <p className="haven-auth-description">Retrouvez vos équipements, capteurs et commandes dans l’espace Haven.</p>

        {session ? (
          <div className="haven-auth-active" role="status">
            <span className="haven-auth-active-icon"><ShieldCheck size={22} /></span>
            <div><strong>Session Haven active</strong><p>{session.username} · administrateur</p></div>
            <button type="button" onClick={onLogout}>Se déconnecter</button>
            <button type="button" className="haven-auth-primary" onClick={onOpenHaven}>Ouvrir Haven <span>→</span></button>
          </div>
        ) : (
          <form className="haven-auth-form" onSubmit={submit}>
            <label htmlFor="haven-username">Identifiant</label>
            <div className="haven-auth-input"><UserRound size={16} /><input id="haven-username" name="username" autoComplete="username" placeholder="Identifiant admin" value={username} onChange={(event) => setUsername(event.target.value)} required /></div>
            <label htmlFor="haven-password">Mot de passe</label>
            <div className="haven-auth-input"><ShieldCheck size={16} /><input id="haven-password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Mot de passe Haven" value={password} onChange={(event) => setPassword(event.target.value)} required /><button type="button" className="haven-auth-password-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
            {error && <p className="haven-auth-error" role="alert">{error}</p>}
            <button className="haven-auth-primary haven-auth-submit" disabled={busy}>{busy ? "Connexion…" : <>Se connecter à Haven <span>→</span></>}</button>
          </form>
        )}

        <div className="haven-auth-divider"><span>ou</span></div>
        <button type="button" className="haven-auth-demo" onClick={onOpenHaven}><Sparkles size={16} /> Explorer la démo Haven locale <span>→</span></button>
        <p className="haven-auth-demo-caption">Démonstration simulée · aucune requête de commande sans session</p>
        <div className="haven-auth-demo-account"><strong>Compte de démo</strong><span>admin · haven1234</span><small>Configurable avec HAVEN_ADMIN_PASSWORD</small></div>
        <button type="button" className="haven-auth-legacy-link" onClick={onOpenLegacy}>Ouvrir l’ancien Smart Home <span>contexte legacy séparé →</span></button>
        <p className="haven-auth-foot"><ShieldCheck size={14} /> Jeton Bearer Haven · session API distincte</p>
      </section>
    </main>
  );
}
