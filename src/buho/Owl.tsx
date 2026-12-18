// La lechuza del Ministerio: la ilustración de referencia separada en capas (alas, cuerpo, sobre y patas)
// para que las alas giren desde el hombro sin deformar el cuerpo. Los párpados, el sello del Ministerio
// y la carta que sale del sobre se dibujan encima en SVG.
import React from 'react';
import alaIzq from '../assets/img/buho-ala-izq.webp';
import alaDer from '../assets/img/buho-ala-der.webp';
import cuerpo from '../assets/img/buho-cuerpo.webp';
import sobre from '../assets/img/buho-sobre.webp';
import patas from '../assets/img/buho-patas.webp';

export type OwlMood = 'idle' | 'cheer' | 'open';

const Img = ({ href }: { href: string }) => <image href={href} x="0" y="0" width="1200" height="900" preserveAspectRatio="none" />;

/** Sello de lacre con la insignia del Ministerio de Magia (M con estrella y laureles). */
function SelloMinisterio() {
  return (
    <g className="bh-seal">
      <path d="M620 768c9 0 12 6 19 7s14-2 17 6-4 12-2 19 9 12 3 18-12 3-17 8-6 13-15 13-10-8-17-10-15 3-19-4 3-12 1-19-10-10-6-17 12-6 15-12 2-15 10-16 6 7 11 7z" fill="#8e1a10" />
      <path d="M620 768c9 0 12 6 19 7s14-2 17 6-4 12-2 19 9 12 3 18-12 3-17 8-6 13-15 13-10-8-17-10-15 3-19-4 3-12 1-19-10-10-6-17 12-6 15-12 2-15 10-16 6 7 11 7z" fill="none" stroke="#2b1a10" strokeWidth="4" strokeLinejoin="round" />
      <circle cx="620" cy="805" r="25" fill="#b0261a" />
      <circle cx="620" cy="805" r="25" fill="none" stroke="#6e130b" strokeWidth="2.2" />
      <circle cx="620" cy="805" r="20" fill="none" stroke="#e7a08a" strokeWidth="1.2" strokeDasharray="2.4 2.6" opacity=".8" />
      <path d="M607 816v-20l6.5 11 6.5-11 6.5 11 6.5-11v20" fill="none" stroke="#5c0f08" strokeWidth="3.6" strokeLinejoin="round" strokeLinecap="round" transform="translate(-6.5 0)" />
      <path d="M620 784l1.6 3.6 3.9.3-3 2.5 1 3.8-3.5-2.1-3.5 2.1 1-3.8-3-2.5 3.9-.3z" fill="#f1c27a" />
      <path d="M603 822c5 4 11 5 17 5s12-1 17-5" fill="none" stroke="#f1c27a" strokeWidth="1.6" strokeLinecap="round" opacity=".85" />
      <ellipse cx="610" cy="793" rx="7" ry="3.2" fill="#ffd2c0" opacity=".35" transform="rotate(-30 610 793)" />
    </g>
  );
}

/** Carta oficial que asoma del sobre cuando el Claustro queda completo. */
function Carta() {
  return (
    <g className="bh-letter">
      <rect x="548" y="640" width="150" height="128" rx="5" fill="#f6e7c1" stroke="#7a5428" strokeWidth="4" transform="rotate(-8 623 704)" />
      <g transform="rotate(-8 623 704)" stroke="#9a6d36" strokeWidth="3" strokeLinecap="round" opacity=".8">
        <path d="M572 668h102" /><path d="M572 686h88" /><path d="M572 704h96" />
      </g>
      <g transform="rotate(-8 623 704)">
        <circle cx="623" cy="660" r="10" fill="#d9a441" />
        <path d="M623 653l2 4.4 4.8.4-3.6 3.1 1.1 4.7-4.3-2.6-4.3 2.6 1.1-4.7-3.6-3.1 4.8-.4z" fill="#fff4cf" />
      </g>
    </g>
  );
}

/** Solapa trasera del sobre: se abre hacia arriba al final. */
function Solapa() {
  return <path className="bh-flap" d="M524 757L620 668L712 724Z" fill="#f4ead2" stroke="#2b1a10" strokeWidth="5" strokeLinejoin="round" />;
}

export function Owl({ mood = 'idle' }: { mood?: OwlMood }) {
  return (
    <svg className={'bh-owl ' + mood} viewBox="0 30 1200 860" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="bh-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#ffe6a6" stopOpacity=".55" />
          <stop offset=".55" stopColor="#f4c76a" stopOpacity=".16" />
          <stop offset="1" stopColor="#f4c76a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse className="bh-owl-halo" cx="600" cy="470" rx="470" ry="390" fill="url(#bh-halo)" />
      <g className="bh-float">
        <g className="bh-wing l"><Img href={alaIzq} /></g>
        <g className="bh-wing r"><Img href={alaDer} /></g>
        <Img href={cuerpo} />
        <g className="bh-lid l">
          <ellipse cx="417" cy="414" rx="41" ry="34" fill="#fff9ec" />
          <path d="M378 420q39 26 78 0" fill="none" stroke="#2b1a10" strokeWidth="6" strokeLinecap="round" />
        </g>
        <g className="bh-lid r">
          <ellipse cx="551" cy="395" rx="47" ry="33" fill="#fff9ec" transform="rotate(-6 551 395)" />
          <path d="M506 404q45 24 90-6" fill="none" stroke="#2b1a10" strokeWidth="6" strokeLinecap="round" />
        </g>
        <g className="bh-envgrp">
          <Solapa />
          <Carta />
          <Img href={sobre} />
          <path d="M583 789L616 806L654 784" fill="none" stroke="#2b1a10" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
          <SelloMinisterio />
        </g>
        <Img href={patas} />
      </g>
    </svg>
  );
}

/** Cabecita de la lechuza para el indicador minimizado. */
export function OwlHead() {
  return (
    <svg className="bh-head" viewBox="330 215 360 330" aria-hidden="true" focusable="false">
      <Img href={cuerpo} />
    </svg>
  );
}
