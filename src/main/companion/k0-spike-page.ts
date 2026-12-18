// Self-contained placeholder pet: no preload, no network, no Node. Shows taps and any keys it receives.
const PAGE = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Orca Companion Spike</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
  html, body { margin: 0; height: 100%; background: transparent; overflow: hidden;
    font: 11px -apple-system, system-ui, sans-serif; user-select: none; }
  body { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; }
  #bubble { margin-bottom: 6px; padding: 3px 8px; border-radius: 8px; background: rgba(20,20,20,.82);
    color: #fff; white-space: nowrap; }
  #pet { width: 112px; height: 112px; cursor: pointer; }
  body.bob #pet { animation: bob 1.2s ease-in-out infinite; }
  @keyframes bob { 50% { transform: translateY(-6px); } }
</style></head>
<body>
  <div id="bubble">taps 0 · Orca active 0</div>
  <svg id="pet" viewBox="0 0 112 112" aria-label="Placeholder pet">
    <ellipse cx="56" cy="104" rx="30" ry="5" fill="rgba(0,0,0,.25)"/>
    <path d="M16 70c0-26 18-48 40-48s40 22 40 48c0 18-14 30-40 30S16 88 16 70z" fill="#8b6cf6"/>
    <circle cx="42" cy="62" r="8" fill="#fff"/><circle cx="70" cy="62" r="8" fill="#fff"/>
    <circle cx="44" cy="64" r="4" fill="#1c1530"/><circle cx="72" cy="64" r="4" fill="#1c1530"/>
    <path d="M46 80q10 8 20 0" stroke="#1c1530" stroke-width="3" fill="none" stroke-linecap="round"/>
  </svg>
<script>
  let taps = 0, activations = 0, lastKey = ''
  const bubble = document.getElementById('bubble')
  const render = () => { bubble.textContent = 'taps ' + taps + ' · Orca active ' + activations + (lastKey ? ' · key ' + lastKey : '') }
  window.k0SetActivations = (n) => { activations = n; render() }
  document.getElementById('pet').addEventListener('click', () => { taps++; render() })
  window.addEventListener('keydown', (e) => { lastKey = e.key; render() })
</script>
</body></html>`

export const K0_SPIKE_PAGE_URL = `data:text/html;charset=utf-8,${encodeURIComponent(PAGE)}`

export const k0SpikeSetBobScript = (on: boolean): string =>
  `document.body.classList.toggle('bob', ${on ? 'true' : 'false'})`

export const k0SpikeSetActivationsScript = (count: number): string =>
  `window.k0SetActivations(${Math.trunc(count)})`
