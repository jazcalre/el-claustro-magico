import React from 'react';
import { DEFAULT_FOCUS, Prof } from '../data';
import { Frame, Silhouette } from './art';

/* Una sola regla para todo el sitio: qué imagen representa a cada profesor. */
export function avatarOf(p?: Prof): { src: string; kind: 'selfie' | 'cromo' } | undefined {
  if (!p) return;
  if (p.avatar === 'cromo' && p.portrait) return { src: p.portrait, kind: 'cromo' };
  if (p.photo) return { src: p.photo, kind: 'selfie' };
  return;
}

/* Imagen del profesor (selfie, cromo recortado o silueta). Llena el contenedor que la recibe. */
export function ProfPic({ p, alt = '' }: { p?: Prof; alt?: string }) {
  const a = avatarOf(p);
  if (!a) return <Silhouette v={p?.silhouette ?? 0} />;
  if (a.kind === 'cromo') {
    const f = p!.cromoFocus || DEFAULT_FOCUS;
    return <img className="pic cromo-crop" src={a.src} alt={alt} style={{ objectPosition: `${f.x}% ${f.y}%`, transformOrigin: `${f.x}% ${f.y}%`, transform: `scale(${f.z})` }} />;
  }
  return <img className="pic" src={a.src} alt={alt} />;
}

/* Retrato con su marco barroco */
export function ProfFrame({ p, size, selected }: { p: Prof; size?: string; selected?: boolean }) {
  return <Frame size={size} selected={selected} variant={p.frame ?? 0}><ProfPic p={p} alt={`Retrato de ${p.name}`} /></Frame>;
}

/* Avatar circular con halo (Diario, comentarios, administración) */
export function Avatar({ p, size = 40 }: { p?: Prof; size?: number }) {
  return <span className="av" style={{ width: size, height: size }}><ProfPic p={p} /></span>;
}
