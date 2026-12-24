// Position GPS de l'appareil (API de géolocalisation du navigateur).

export class Gps {
  constructor(onChange) {
    this.onChange = onChange;
    this.fix = null;
    this.recent = [];
    this.watchId = null;
    /** 'idle' | 'searching' | 'ok' | 'denied' | 'unavailable' | 'unsupported' */
    this.status = 'geolocation' in navigator ? 'idle' : 'unsupported';
  }

  get running() { return this.watchId != null; }

  start() {
    if (this.running || this.status === 'unsupported') return;
    if (this.status !== 'denied') this.status = 'searching';
    this.watchId = navigator.geolocation.watchPosition(
      (p) => {
        const f = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy ?? 99, time: Date.now() };
        this.recent.push(f);
        while (this.recent.length > 8) this.recent.shift();
        this.fix = f;
        this.status = 'ok';
        this.onChange();
      },
      (err) => {
        this.status = err.code === 1 ? 'denied' : 'unavailable';
        this.onChange();
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 },
    );
  }

  stop() {
    if (!this.running) return;
    navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null;
    this.recent = [];
    this.fix = null;
    if (this.status !== 'denied' && this.status !== 'unsupported') this.status = 'idle';
  }

  /**
   * Position lissée : moyenne des relevés des 6 dernières secondes, pondérée par leur précision.
   * Réduit le bruit quand on reste immobile près de la balle.
   */
  averaged() {
    const now = Date.now();
    const pts = this.recent.filter((f) => now - f.time <= 6000 && f.accuracy <= 30);
    if (pts.length === 0) return this.fix;
    const w = pts.map((f) => 1 / Math.max(f.accuracy, 1) ** 2);
    const total = w.reduce((a, b) => a + b, 0);
    return {
      lat: pts.reduce((s, f, i) => s + f.lat * w[i], 0) / total,
      lon: pts.reduce((s, f, i) => s + f.lon * w[i], 0) / total,
      accuracy: Math.min(...pts.map((f) => f.accuracy)),
      time: now,
    };
  }

  label() {
    switch (this.status) {
      case 'denied': return 'GPS : autorisation refusée (Réglages > Safari > Localisation)';
      case 'unsupported': return 'GPS non disponible sur cet appareil';
      case 'unavailable': return 'GPS : position introuvable pour l\'instant';
      default: return this.fix ? `GPS ±${Math.round(this.fix.accuracy)} m` : 'GPS : recherche de la position…';
    }
  }
}

/** Garde l'écran allumé pendant la partie quand le navigateur le permet. */
export class WakeLock {
  constructor() { this.lock = null; this.wanted = false; }

  async want(on) {
    this.wanted = on;
    if (!('wakeLock' in navigator)) return;
    try {
      if (on && !this.lock) {
        this.lock = await navigator.wakeLock.request('screen');
        this.lock.addEventListener('release', () => { this.lock = null; });
      } else if (!on && this.lock) {
        await this.lock.release();
        this.lock = null;
      }
    } catch { this.lock = null; }
  }

  /** À rappeler quand l'app revient au premier plan (le verrou est relâché en arrière-plan). */
  resume() { if (this.wanted && !this.lock) this.want(true); }
}
