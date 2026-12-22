import { PointerNetworkCanvas } from './PointerNetworkCanvas';

export function LogisticsAmbientLayer({ variant }: { variant: 'hero' | 'cargo' }) {
  if (variant === 'hero') return null;
  return <PointerNetworkCanvas variant="section" className="cargo-constellation-wrap" />;
}
