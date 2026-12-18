export function launchConfettiBurst(
  canvas: HTMLCanvasElement | null,
  reducedMotion: boolean
): void {
  if (reducedMotion || !canvas) return;
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const palette = ['#e8b04a', '#7dffb0', '#ff6b81', '#5ec8ff', '#fff'];
  const particles = Array.from({ length: 60 }, () => ({
    x: canvas.width / 2 + (Math.random() - 0.5) * 140,
    y: canvas.height * 0.42,
    vx: (Math.random() - 0.5) * 10,
    vy: -Math.random() * 11 - 3,
    sz: 4 + Math.random() * 5,
    col: palette[Math.floor(Math.random() * palette.length)],
    rot: Math.random() * 6,
    vr: (Math.random() - 0.5) * 0.25,
  }));

  let frame = 0;
  const step = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    particles.forEach((p) => {
      p.vy += 0.34;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      if (p.y < canvas.height + 20) alive = true;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.col;
      ctx.fillRect(-p.sz / 2, -p.sz / 2, p.sz, p.sz * 0.6);
      ctx.restore();
    });
    frame++;
    if (alive && frame < 130) requestAnimationFrame(step);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  };
  requestAnimationFrame(step);
}
