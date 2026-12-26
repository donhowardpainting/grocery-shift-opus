import { Star } from 'lucide-react';

export function Stars({ n, size = 18, pop = false }: { n: number; size?: number; pop?: boolean }) {
  return (
    <span className={`stars ${pop ? 'stars-pop' : ''}`} role="img" aria-label={`${n} of 3 stars`}>
      {[1, 2, 3].map((i) => (
        <Star key={i} size={size} className={i <= n ? 'on' : ''} style={{ animationDelay: `${i * 0.22}s` }} aria-hidden />
      ))}
    </span>
  );
}
