/** The sky and waves behind the top of every page. Drawn here, so there is no image to load. */
export function Waves() {
  return (
    <div className="sky" aria-hidden>
      <svg viewBox="0 0 1440 440" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="1" y2="0.5"><stop offset="0" stopColor="#cfe7f9" /><stop offset="0.45" stopColor="#e9f6fe" /><stop offset="1" stopColor="#d5ecfb" /></linearGradient>
          <linearGradient id="w1" x1="0" y1="0" x2="0.9" y2="1"><stop offset="0" stopColor="#b9dcf6" /><stop offset="1" stopColor="#8dc3ee" /></linearGradient>
          <linearGradient id="w2" x1="1" y1="0" x2="0.2" y2="1"><stop offset="0" stopColor="#7fbbec" /><stop offset="0.6" stopColor="#3f8bd0" /><stop offset="1" stopColor="#2a72b8" /></linearGradient>
          <linearGradient id="w3" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3d8ad0" /><stop offset="0.5" stopColor="#0f58a0" /><stop offset="1" stopColor="#063f7c" /></linearGradient>
          <linearGradient id="w4" x1="0.8" y1="0" x2="0.2" y2="1"><stop offset="0" stopColor="#1a68b3" /><stop offset="0.55" stopColor="#064582" /><stop offset="1" stopColor="#022a56" /></linearGradient>
          <linearGradient id="edge" x1="0" x2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.1" /><stop offset="0.6" stopColor="#fff" stopOpacity="0.95" /><stop offset="1" stopColor="#cfeaff" stopOpacity="0.5" /></linearGradient>
        </defs>
        <rect width="1440" height="440" fill="url(#sky)" />
        <path d="M0 330C190 318 330 372 560 352S930 196 1160 150s210-24 280-34v324H0Z" fill="url(#w1)" opacity="0.55" />
        <path d="M0 330C190 318 330 372 560 352S930 196 1160 150s210-24 280-34" fill="none" stroke="url(#edge)" strokeWidth="1.6" />
        <path d="M0 366c210-22 360 34 600 8s330-150 540-176 220 8 300-10v252H0Z" fill="url(#w2)" opacity="0.8" />
        <path d="M0 366c210-22 360 34 600 8s330-150 540-176 220 8 300-10" fill="none" stroke="url(#edge)" strokeWidth="1.8" />
        <path d="M0 384c240-30 420 34 680 4s330-116 510-122 170 26 250 16v158H0Z" fill="url(#w3)" opacity="0.92" />
        <path d="M0 384c240-30 420 34 680 4s330-116 510-122 170 26 250 16" fill="none" stroke="url(#edge)" strokeWidth="1.8" />
        <path d="M0 412c220-34 470 22 760-10s340-62 460-54 150 30 220 26v66H0Z" fill="url(#w4)" />
        <path d="M0 412c220-34 470 22 760-10s340-62 460-54 150 30 220 26" fill="none" stroke="url(#edge)" strokeWidth="1.5" />
      </svg>
    </div>
  );
}
