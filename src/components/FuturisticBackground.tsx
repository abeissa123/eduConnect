import { useEffect, useRef } from 'react';

export default function FuturisticBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    
    // 3D Configuration
    const particleCount = 150;
    const fov = 250;
    const maxZ = 1000;
    const minZ = -1000;
    
    let mouse = {
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
      targetX: window.innerWidth / 2,
      targetY: window.innerHeight / 2,
    };

    const handleMouseMove = (e: MouseEvent) => {
      mouse.targetX = e.clientX;
      mouse.targetY = e.clientY;
    };

    window.addEventListener('mousemove', handleMouseMove);

    class Particle3D {
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      vz: number;
      color: string;
      size: number;

      constructor() {
        this.x = (Math.random() - 0.5) * window.innerWidth * 2;
        this.y = (Math.random() - 0.5) * window.innerHeight * 2;
        this.z = Math.random() * maxZ;
        
        this.vx = (Math.random() - 0.5) * 2;
        this.vy = (Math.random() - 0.5) * 2;
        this.vz = (Math.random() - 0.5) * 5;
        
        const colors = ['#6366F1', '#06B6D4', '#A855F7', '#818CF8'];
        this.color = colors[Math.floor(Math.random() * colors.length)];
        this.size = Math.random() * 2 + 1;
      }

      update() {
        this.x += this.vx;
        this.y += this.vy;
        this.z += this.vz;

        // Mouse interaction (rotate camera slightly based on mouse)
        const dx = (mouse.x - window.innerWidth / 2) * 0.0005;
        const dy = (mouse.y - window.innerHeight / 2) * 0.0005;
        
        // Simple rotation around Y axis
        const cosY = Math.cos(dx);
        const sinY = Math.sin(dx);
        const x1 = this.x * cosY - this.z * sinY;
        const z1 = this.z * cosY + this.x * sinY;
        
        // Simple rotation around X axis
        const cosX = Math.cos(dy);
        const sinX = Math.sin(dy);
        const y2 = this.y * cosX - z1 * sinX;
        const z2 = z1 * cosX + this.y * sinX;

        this.x = x1;
        this.y = y2;
        this.z = z2;

        // Reset if out of bounds
        if (this.z > maxZ) this.z = minZ;
        if (this.z < minZ) this.z = maxZ;
        if (this.x > window.innerWidth) this.x = -window.innerWidth;
        if (this.x < -window.innerWidth) this.x = window.innerWidth;
        if (this.y > window.innerHeight) this.y = -window.innerHeight;
        if (this.y < -window.innerHeight) this.y = window.innerHeight;
      }

      draw(ctx: CanvasRenderingContext2D, width: number, height: number) {
        if (this.z < -fov) return; // Behind camera

        const scale = fov / (fov + this.z);
        const x2d = (this.x * scale) + (width / 2);
        const y2d = (this.y * scale) + (height / 2);
        
        const projectedSize = this.size * scale * 2;
        const opacity = Math.max(0, Math.min(1, 1 - (this.z / maxZ)));

        ctx.beginPath();
        ctx.arc(x2d, y2d, projectedSize, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.globalAlpha = opacity;
        ctx.fill();
        
        // Add glow for closer particles
        if (this.z < 300) {
          ctx.shadowBlur = 15 * scale;
          ctx.shadowColor = this.color;
        } else {
          ctx.shadowBlur = 0;
        }
      }
    }

    let particles: Particle3D[] = [];

    const init = () => {
      particles = [];
      for (let i = 0; i < particleCount; i++) {
        particles.push(new Particle3D());
      }
    };

    const animate = () => {
      if (!ctx || !canvas) return;
      
      // Smooth mouse movement
      mouse.x += (mouse.targetX - mouse.x) * 0.05;
      mouse.y += (mouse.targetY - mouse.y) * 0.05;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      
      // Sort particles by Z index for proper rendering (painters algorithm)
      particles.sort((a, b) => b.z - a.z);

      // Draw connections (only between close particles in 3D space)
      ctx.globalAlpha = 0.15;
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const p1 = particles[i];
          const p2 = particles[j];
          
          const dx = p1.x - p2.x;
          const dy = p1.y - p2.y;
          const dz = p1.z - p2.z;
          const distSq = dx*dx + dy*dy + dz*dz;
          
          if (distSq < 20000 && p1.z > -fov && p2.z > -fov) {
            const scale1 = fov / (fov + p1.z);
            const x1 = (p1.x * scale1) + (canvas.width / 2);
            const y1 = (p1.y * scale1) + (canvas.height / 2);
            
            const scale2 = fov / (fov + p2.z);
            const x2 = (p2.x * scale2) + (canvas.width / 2);
            const y2 = (p2.y * scale2) + (canvas.height / 2);
            
            ctx.beginPath();
            ctx.strokeStyle = p1.color;
            ctx.lineWidth = 0.5 * ((scale1 + scale2) / 2);
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
          }
        }
      }

      ctx.globalAlpha = 1;
      for (let i = 0; i < particles.length; i++) {
        particles[i].update();
        particles[i].draw(ctx, canvas.width, canvas.height);
      }

      animationFrameId = requestAnimationFrame(animate);
    };

    const handleResize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      init();
    };

    window.addEventListener('resize', handleResize);
    handleResize();
    animate();

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('mousemove', handleMouseMove);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none z-0 opacity-60"
      style={{ background: 'transparent' }}
    />
  );
}
