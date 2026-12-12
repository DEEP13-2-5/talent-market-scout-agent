export default function ScoutCharacter({ status }) {
  const statusLabel =
    status === 'running'
      ? 'Scouting live Adzuna postings...'
      : status === 'needs_input'
        ? 'Paused at clarify interrupt'
        : status === 'done'
          ? 'Market brief ready'
          : 'Ready to scout';

  const dotColor =
    status === 'running'
      ? '#84cc16'
      : status === 'needs_input'
        ? '#f59e0b'
        : status === 'done'
          ? '#10b981'
          : '#0b5244';

  return (
    <div className="character-stage">
      <svg
        width="340"
        height="310"
        viewBox="0 0 340 310"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Animated AI Talent Scout Character"
      >
        {/* Clover / organic backdrop inspired by reference */}
        <circle cx="120" cy="115" r="78" fill="#0e5a4a" />
        <circle cx="220" cy="115" r="78" fill="#0e5a4a" />
        <circle cx="120" cy="200" r="78" fill="#0e5a4a" />
        <circle cx="220" cy="200" r="78" fill="#0e5a4a" />

        {/* Subtle lime orbit ring */}
        <circle
          cx="170"
          cy="158"
          r="122"
          stroke="#b7f34d"
          strokeOpacity="0.28"
          strokeWidth="1.5"
          strokeDasharray="6 6"
        />

        {/* Animated character group */}
        <g className="float-anim">
          {/* Body / Jacket */}
          <path
            d="M112 246C112 206 138 186 170 186C202 186 228 206 228 246H112Z"
            fill="#b7f34d"
          />
          <path
            d="M154 188L170 218L186 188"
            stroke="#062e26"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Waving arm */}
          <g className="wave-arm">
            <path
              d="M215 196C236 184 248 164 252 146"
              stroke="#b7f34d"
              strokeWidth="16"
              strokeLinecap="round"
            />
            <circle cx="253" cy="142" r="10" fill="#fde68a" />
          </g>

          {/* Head */}
          <rect x="130" y="96" width="80" height="78" rx="34" fill="#fde68a" />
          {/* Hair / Headset band */}
          <path
            d="M128 130C128 100 146 84 170 84C194 84 212 100 212 130"
            stroke="#062e26"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <rect x="120" y="122" width="12" height="24" rx="6" fill="#0b5244" />
          <rect x="208" y="122" width="12" height="24" rx="6" fill="#0b5244" />

          {/* Eyes (animated blink) */}
          <ellipse className="blink-eye" cx="153" cy="134" rx="5" ry="6" fill="#062e26" />
          <ellipse className="blink-eye" cx="187" cy="134" rx="5" ry="6" fill="#062e26" />

          {/* Smile */}
          <path
            d="M158 152C164 159 176 159 182 152"
            stroke="#062e26"
            strokeWidth="3.5"
            strokeLinecap="round"
          />

          {/* Laptop */}
          <rect x="124" y="214" width="92" height="54" rx="8" fill="#1e293b" stroke="#94a3b8" strokeWidth="2" />
          <circle cx="170" cy="241" r="7" fill="#b7f34d" />
        </g>
      </svg>

      <div className="status-floating">
        <span
          className="pulse-dot"
          style={{ width: 10, height: 10, borderRadius: '50%', background: dotColor, display: 'inline-block' }}
        />
        <span>{statusLabel}</span>
      </div>
    </div>
  )
}
