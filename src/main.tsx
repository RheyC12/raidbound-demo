import React, { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import type Phaser from "phaser";
import type { GameState } from "./server/domain";
import { acceptSnapshot } from "./client/snapshot";
import "./style.css";
import "./victory.css";

const empty: GameState = {
  revision: 0,
  stage: 1,
  boss: "Connecting…",
  hp: 0,
  maxHp: 1,
  victories: 0,
  plan: ["The Ashen Warden", "The Hollow Queen", "The Starved Colossus"],
  baseHp: 1200,
  players: [],
  history: [],
};
function useStateFeed() {
  const [state, setState] = useState(empty);
  const [connected, setConnected] = useState(false);
  const applySnapshot = useCallback((incoming: GameState) => {
    setState((current) =>
      acceptSnapshot(current.revision, incoming.revision) ? incoming : current,
    );
  }, []);
  useEffect(() => {
    fetch("/api/state")
      .then((r) => r.json())
      .then(applySnapshot)
      .catch(() => {});
    const socket = io({ transports: ["websocket", "polling"] });
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("connect_error", () => setConnected(false));
    socket.on("state", applySnapshot);
    return () => {
      socket.disconnect();
    };
  }, [applySnapshot]);
  return { state, connected };
}
function Scene({ state }: { state: GameState }) {
  const mount = React.useRef<HTMLDivElement>(null);
  const game = React.useRef<Phaser.Game | null>(null);
  useEffect(() => {
    let disposed = false;
    const createScene = async () => {
      if (!mount.current) return;
      const { default: PhaserRuntime } = await import("phaser");
      if (disposed || !mount.current) return;
      class Arena extends PhaserRuntime.Scene {
        boss!: Phaser.GameObjects.Container;
        constructor() {
          super("arena");
        }
        create() {
          const g = this.add.graphics();
          g.fillGradientStyle(0x17172b, 0x17172b, 0x080910, 0x080910, 1);
          g.fillRect(0, 0, 800, 460);
          for (let i = 0; i < 9; i++) {
            g.lineStyle(1, 0x9f7338, 0.16);
            g.strokeCircle(400, 255, 60 + i * 24);
          }
          this.add
            .polygon(
              400,
              330,
              [0, 100, 120, 0, 240, 100, 180, 120, 60, 120],
              0x241b32,
            )
            .setStrokeStyle(2, 0xad8046, 0.6);
          this.boss = this.add.container(400, 210);
          const body = this.add
            .ellipse(0, 12, 150, 135, 0x292332)
            .setStrokeStyle(3, 0xc39148);
          const head = this.add
            .circle(0, -55, 52, 0x322b3a)
            .setStrokeStyle(3, 0xc39148);
          const horns = this.add.graphics();
          horns
            .fillStyle(0xdda858)
            .fillTriangle(-27, -82, -58, -137, -17, -108)
            .fillTriangle(27, -82, 58, -137, 17, -108);
          const eye = this.add.graphics();
          eye
            .fillStyle(0xff6348)
            .fillEllipse(-20, -56, 13, 6)
            .fillEllipse(20, -56, 13, 6);
          this.boss.add([body, head, horns, eye]);
          this.tweens.add({
            targets: this.boss,
            y: 205,
            duration: 1400,
            yoyo: true,
            repeat: -1,
            ease: "Sine.inOut",
          });
        }
      }
      game.current = new PhaserRuntime.Game({
        type: PhaserRuntime.CANVAS,
        parent: mount.current,
        width: 800,
        height: 460,
        transparent: true,
        scene: Arena,
        scale: {
          mode: PhaserRuntime.Scale.FIT,
          autoCenter: PhaserRuntime.Scale.CENTER_BOTH,
        },
        render: { antialias: false },
      });
    };
    void createScene();
    return () => {
      disposed = true;
      game.current?.destroy(true);
      game.current = null;
    };
  }, []);
  useEffect(() => {
    if (!game.current) return;
    const scene = game.current.scene.getScene("arena");
    const boss = (scene as any).boss as
      | Phaser.GameObjects.Container
      | undefined;
    if (boss)
      scene.tweens.add({ targets: boss, alpha: 0.5, duration: 80, yoyo: true });
  }, [state.revision]);
  return <div className="scene" ref={mount} />;
}
function Overlay() {
  const { state: s, connected } = useStateFeed();
  const pct = Math.max(0, Math.min(100, (s.hp / s.maxHp) * 100));
  const victory = s.history[0]?.text.includes("defeated");
  return (
    <main className="overlay">
      <header className="top">
        <span className="sigil">✦</span>
        <div>
          <small>COOPERATIVE BOSS RAID</small>
          <h1>RAIDBOUND</h1>
        </div>
        <div className="live">
          <i className={connected ? "connected" : "disconnected"} />{" "}
          {connected ? "LIVE SYNC" : "RECONNECTING"}
        </div>
      </header>
      <section className="boss-panel">
        <div className="stage">
          ENCOUNTER {String(s.stage).padStart(2, "0")} <b>·</b> ASHEN WILDS
        </div>
        {victory && (
          <div className="victory-banner">
            ✦ RAID VICTORY · NEXT ENCOUNTER ✦
          </div>
        )}
        <h2>{s.boss}</h2>
        <Scene state={s} />
        <div className="health-label">
          <span>VITALITY</span>
          <strong>
            {s.hp.toLocaleString()} <small>/ {s.maxHp.toLocaleString()}</small>
          </strong>
        </div>
        <div className="health">
          <i style={{ width: `${pct}%` }} />
        </div>
        <div className="health-foot">
          <span>REVISION {s.revision}</span>
          <span>{s.victories} VICTORIES</span>
        </div>
      </section>
      <section className="columns">
        <div className="card">
          <div className="section-title">
            HEROES <span>{s.players.length} SUMMONED</span>
          </div>
          {s.players
            .slice()
            .sort((a, b) => b.damage - a.damage)
            .slice(0, 6)
            .map((p, i) => (
              <div className="hero-row" key={p.id}>
                <span className="rank">{String(i + 1).padStart(2, "0")}</span>
                <span className={`class-icon ${p.heroClass.toLowerCase()}`}>
                  {p.heroClass[0]}
                </span>
                <div className="hero-name">
                  <b>{p.name}</b>
                  <small>
                    {p.heroClass} · LVL {p.level}
                  </small>
                </div>
                <strong>
                  {p.damage.toLocaleString()}
                  <small> DMG · {p.victories} WINS</small>
                </strong>
              </div>
            ))}
          {!s.players.length && (
            <p className="muted">The raid awaits its first hero.</p>
          )}
        </div>
        <div className="card events">
          <div className="section-title">
            BATTLE LOG <span>LIVE</span>
          </div>
          {s.history.slice(0, 7).map((e) => (
            <div className="event-row" key={e.id}>
              <i className={e.type} />
              <span>{e.text}</span>
              <small>{new Date(e.at).toLocaleTimeString()}</small>
            </div>
          ))}
          {!s.history.length && (
            <p className="muted">Synthetic events will appear here.</p>
          )}
        </div>
      </section>
      <footer>
        ALL PLAYERS · ALL CLASSES · ONE RAID{" "}
        <span>FICTIONAL LOCAL DEMONSTRATION</span>
      </footer>
    </main>
  );
}
function Admin() {
  const { state: s, connected } = useStateFeed();
  const [token, setToken] = useState("");
  const [ok, setOk] = useState(false);
  const [name, setName] = useState("Ember");
  const [playerId, setPlayerId] = useState<string>(() => crypto.randomUUID());
  const [result, setResult] = useState("");
  const [diag, setDiag] = useState("");
  const [reuse, setReuse] = useState<unknown>(null);
  const submit = async (type: string, more: Record<string, unknown> = {}) => {
    const event: Record<string, unknown> = {
      id: crypto.randomUUID(),
      type,
      at: Date.now(),
      ...more,
    };
    if (
      type !== "progress" &&
      type !== "defeat" &&
      type !== "configure" &&
      !("playerId" in more)
    )
      event.playerId = playerId || "hero-ember";
    if (type === "join" || type === "attack" || type === "gift")
      event.name = name;
    const r = await fetch("/api/events", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(event),
    });
    const data = await r.json();
    setResult(
      `${r.status}: ${data.error ?? (data.duplicate ? "Duplicate safely ignored" : `Accepted · revision ${data.state?.revision}`)}`,
    );
    if (!data.error) {
      setReuse(event);
      if (typeof event.playerId === "string") setPlayerId(event.playerId);
    }
  };
  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await fetch("/api/auth", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
    });
    setOk(r.ok);
    setResult(r.ok ? "Authenticated for this session" : "Credential rejected");
    if (r.ok)
      fetch("/api/diagnostics", {
        headers: { authorization: `Bearer ${token}` },
      })
        .then((x) => x.json())
        .then((x) => setDiag(JSON.stringify(x, null, 2)));
  };
  return (
    <main className="admin">
      <header className="admin-head">
        <div>
          <small>RAIDBOUND · LOCAL CONTROL ROOM</small>
          <h1>Raid simulator</h1>
        </div>
        <a href="/">Open overlay ↗</a>
      </header>
      <div className="admin-grid">
        <section className="card auth">
          <h2>Administrator session</h2>
          {!ok ? (
            <form onSubmit={login}>
              <label>
                Local credential
                <input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </label>
              <button>Unlock controls</button>
              <p className="muted">
                Credential is generated on first server start and saved in the
                ignored .data folder.
              </p>
            </form>
          ) : (
            <>
              <p className="success">
                Authenticated: {" "}
                {connected
                  ? "live state synchronized"
                  : "reconnecting to state feed"}
              </p>
              <label>
                Hero name
                <input
                  value={name}
                  maxLength={24}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <button className="secondary" onClick={() => submit("join")}>
                Summon player
              </button>
              <label>Hero class</label>
              <div className="button-row">
                {["Knight", "Mage", "Assassin", "Paladin"].map((c) => (
                  <button
                    key={c}
                    className="secondary"
                    onClick={() => submit("class", { heroClass: c })}
                  >
                    {c}
                  </button>
                ))}
              </div>
              <label>Chat command simulator</label>
              <button
                className="secondary"
                onClick={() =>
                  submit("chat", {
                    playerId,
                    name,
                    command: "!stats",
                  })
                }
              >
                Send !stats command
              </button>
              <label>Attack power</label>
              <div className="button-row">
                {[10, 30, 100, 300].map((n) => (
                  <button
                    className="secondary"
                    key={n}
                    onClick={() => submit("attack", { amount: n })}
                  >
                    Attack {n}
                  </button>
                ))}
              </div>
              <button onClick={() => submit("gift", { amount: 150 })}>
                Simulate gift · 150
              </button>
              <div className="button-row">
                <button
                  className="secondary"
                  onClick={async () => {
                    if (reuse) {
                      const r = await fetch("/api/events", {
                        method: "POST",
                        headers: {
                          "content-type": "application/json",
                          authorization: `Bearer ${token}`,
                        },
                        body: JSON.stringify(reuse),
                      });
                      setResult(
                        `${r.status}: ${(await r.json()).duplicate ? "Duplicate safely ignored" : "Unexpected response"}`,
                      );
                    }
                  }}
                >
                  Replay same event
                </button>
                <button
                  className="secondary"
                  onClick={() => submit("progress")}
                >
                  Advance battle
                </button>
                <button
                  className="secondary"
                  onClick={() =>
                    submit("configure", {
                      plan: [
                        "The Hollow Queen",
                        "The Starved Colossus",
                        "The Ashen Warden",
                      ],
                      baseHp: 1500,
                    })
                  }
                >
                  Use alternate boss plan
                </button>
              </div>
              <button
                className="danger"
                onClick={() => submit("defeat", { stage: s.stage })}
              >
                Defeat boss
              </button>
              <button
                className="secondary"
                onClick={() => {
                  setOk(false);
                  setToken("");
                }}
              >
                Lock session
              </button>
            </>
          )}
        </section>
        <section className="card">
          <div className="section-title">
            AUTHORITATIVE STATUS <span>REV {s.revision}</span>
          </div>
          <h2>{s.boss}</h2>
          <div className="admin-stat">
            <span>HEALTH</span>
            <b>
              {s.hp.toLocaleString()} / {s.maxHp.toLocaleString()}
            </b>
          </div>
          <div className="admin-stat">
            <span>STAGE · WINS</span>
            <b>
              {s.stage} · {s.victories}
            </b>
          </div>
          <div className="admin-stat">
            <span>ACTIVE HEROES</span>
            <b>{s.players.length}</b>
          </div>
          <p className="result" aria-live="polite">
            {result || "Waiting for simulator events."}
          </p>
          <details>
            <summary>Event diagnostics</summary>
            <pre>
              {diag ||
                "Unlock the admin session to inspect server diagnostics."}
            </pre>
            <p>
              Every submitted event has a UUID. Identical retries are
              idempotent; changed content under an existing ID returns HTTP 409.
            </p>
          </details>
        </section>
      </div>
      <footer>
        LOOPBACK ONLY · SYNTHETIC DATA · NO LIVE PLATFORM CONNECTIONS
      </footer>
    </main>
  );
}
function App() {
  return location.pathname === "/admin" ? <Admin /> : <Overlay />;
}
createRoot(document.getElementById("root")!).render(<App />);
