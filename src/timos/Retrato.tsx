// Retrato de un participante: su avatar (selfie o cromo recortado) o la silueta de su legajo.
import React, { useState } from 'react';
import { DEFAULT_FOCUS, HOUSE } from '../data';
import { Silhouette } from '../ui/art';
import type { Foto, Jug } from './api';

export function Retrato({ j, foto, className = '' }: { j: Jug; foto?: Foto; className?: string }) {
  const [rota, setRota] = useState<string>();
  const f = foto?.foco || DEFAULT_FOCUS;
  const src = foto?.avatar && foto.avatar !== rota ? foto.avatar : null;
  return (
    <span className={'ti-ret ' + className} style={{ ['--casa' as any]: j.casa ? HOUSE[j.casa].secondary : '#d9b25f', ['--casa2' as any]: j.casa ? HOUSE[j.casa].primary : '#5a1309' }}>
      <span className="ti-ret-in">
        {src ? <img src={src} alt="" onError={() => setRota(src)} style={foto!.esCromo ? { objectPosition: `${f.x}% ${f.y}%`, transformOrigin: `${f.x}% ${f.y}%`, transform: `scale(${f.z})` } : undefined} /> : <Silhouette v={j.sil} />}
      </span>
    </span>
  );
}
