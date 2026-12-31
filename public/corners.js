// Where the bends of a circuit end, in metres from the finish line. A bend turns at least 25 degrees; a chicane counts as two.
export function corners(T) {
  const out = []; let sign = 0, turn = 0, end = 0, quiet = 0;
  const close = () => { if (Math.abs(turn) > 0.436) out.push(Math.round(end * T.ds)); sign = 0; turn = 0; quiet = 0; };
  for (let i = 0; i < T.N; i++) {
    const k = T.k[i], s = Math.abs(k) > 0.005 ? Math.sign(k) : 0;
    if (s && sign && s !== sign) close();
    if (s) { sign = s; turn += k * T.ds; end = i; quiet = 0; } else if (sign && (quiet += T.ds) > 25) close();
  }
  if (sign) close(); return out;
}
