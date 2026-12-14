const STATUS_COPY = {
  idle: { label: 'Ready to scout', tone: 'idle' },
  running: { label: 'Exploring live postings', tone: 'running' },
  needs_input: { label: 'Paused — your input needed', tone: 'paused' },
  done: { label: 'Market brief ready', tone: 'done' },
  error: { label: 'Run interrupted', tone: 'error' },
}

export default function ScoutCharacter({ status }) {
  const copy = STATUS_COPY[status] || STATUS_COPY.idle

  return (
    <div className={`scout-stage tone-${copy.tone}`}>
      <div className="scout-halo" aria-hidden="true" />
      <svg
        className="scout-svg"
        viewBox="0 0 380 360"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Animated Talent Scout agent"
      >
        <defs>
          <linearGradient id="scout-lime" x1="120" y1="190" x2="260" y2="290" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ccf77c" />
            <stop offset="1" stopColor="#9be62f" />
          </linearGradient>
          <radialGradient id="scout-orb" cx="50%" cy="45%" r="55%">
            <stop stopColor="#0f604e" />
            <stop offset="1" stopColor="#063227" />
          </radialGradient>
        </defs>

        {/* Organic clover backdrop */}
        <g opacity="0.92">
          <circle cx="140" cy="140" r="84" fill="#0b4b3d" />
          <circle cx="240" cy="140" r="84" fill="#0b4b3d" />
          <circle cx="140" cy="232" r="84" fill="#0b4b3d" />
          <circle cx="240" cy="232" r="84" fill="#0b4b3d" />
          <circle cx="190" cy="186" r="112" fill="url(#scout-orb)" />
        </g>

        {/* Orbit guides */}
        <circle cx="190" cy="182" r="138" stroke="#b7f34d" strokeOpacity="0.2" strokeWidth="1.5" />
        <circle cx="190" cy="182" r="116" stroke="#ffffff" strokeOpacity="0.1" strokeWidth="1.5" />

        <g className="scout-orbit">
          <circle
            cx="190"
            cy="182"
            r="138"
            stroke="#b7f34d"
            strokeOpacity="0.5"
            strokeWidth="1.5"
            strokeDasharray="4 12"
          />
          <circle cx="190" cy="44" r="5" fill="#b7f34d" />
          <circle cx="315" cy="258" r="4" fill="#ccf77c" fillOpacity="0.8" />
          <circle cx="68" cy="246" r="3" fill="#b7f34d" fillOpacity="0.65" />
        </g>

        {/* Radar sweep while running */}
        <g className="scout-scan" style={{ transformOrigin: '190px 182px' }}>
          <path d="M190 182 L190 48 A134 134 0 0 1 286 87 Z" fill="#b7f34d" fillOpacity="0.07" />
          <path d="M190 182 L190 48" stroke="#b7f34d" strokeOpacity="0.45" strokeWidth="1.5" />
        </g>

        <g className="scout-float">
          {/* Waving arm */}
          <g className="scout-wave">
            <path
              d="M244 214C268 204 282 188 288 170"
              stroke="url(#scout-lime)"
              strokeWidth="17"
              strokeLinecap="round"
            />
            <circle cx="290" cy="164" r="11" fill="#fde68a" />
            <path d="M283 162c4 4 10 4 14 0" stroke="#b45309" strokeOpacity="0.35" strokeWidth="2" strokeLinecap="round" />
          </g>

          {/* Body */}
          <path
            d="M118 288C118 246 146 224 190 224C234 224 262 246 262 288V302H118V288Z"
            fill="url(#scout-lime)"
          />
          <path
            d="M170 226L190 258L210 226"
            stroke="#062e26"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Head + headset */}
          <rect x="148" y="118" width="84" height="80" rx="36" fill="#fde68a" />
          <path
            d="M146 152C146 120 164 104 190 104C216 104 234 120 234 152"
            stroke="#062e26"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <rect x="136" y="144" width="13" height="26" rx="6.5" fill="#0b5244" />
          <rect x="231" y="144" width="13" height="26" rx="6.5" fill="#0b5244" />
          <path d="M190 104V92" stroke="#062e26" strokeWidth="4" strokeLinecap="round" />
          <circle className="scout-pulse" cx="190" cy="88" r="5.5" fill="#b7f34d" />

          {/* Face */}
          <rect x="160" y="142" width="60" height="30" rx="14" fill="#062e26" />
          <ellipse className="scout-blink" cx="177" cy="157" rx="5" ry="6" fill="#b7f34d" />
          <ellipse className="scout-blink" cx="203" cy="157" rx="5" ry="6" fill="#b7f34d" />
          <path
            d="M180 176C185 181 195 181 200 176"
            stroke="#062e26"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <circle cx="163" cy="176" r="4.5" fill="#f59e0b" fillOpacity="0.28" />
          <circle cx="217" cy="176" r="4.5" fill="#f59e0b" fillOpacity="0.28" />

          {/* Laptop */}
          <rect x="126" y="252" width="128" height="62" rx="10" fill="#0f172a" stroke="#475569" strokeWidth="2" />
          <rect x="138" y="263" width="104" height="36" rx="5" fill="#0b3b32" />
          <rect x="146" y="271" width="44" height="5" rx="2.5" fill="#b7f34d" />
          <rect x="146" y="281" width="72" height="4" rx="2" fill="#5eead4" fillOpacity="0.45" />
          <rect x="146" y="289" width="56" height="4" rx="2" fill="#5eead4" fillOpacity="0.3" />
          <circle cx="226" cy="273" r="4" fill="#b7f34d" />
        </g>
      </svg>

      <div className="scout-status" role="status" aria-live="polite">
        <span className="scout-status-dot" />
        <span>{copy.label}</span>
      </div>
    </div>
  )
}
