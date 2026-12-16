// Lista de comentarios con «Responder» (Diario y Copa). Mantiene las mismas clases y el mismo aspecto de antes.
import React, { useState } from 'react';
import type { Prof } from '../data';
import { Avatar } from '../ui/avatar';

export interface Cmt { id?: string; by: string; text: string; re?: string }

export function Comentarios({ items, profs, me, size = 28, onSend, canReply = true }: { items: Cmt[]; profs: Prof[]; me: Prof; size?: number; onSend: (t: string, re?: string) => void; canReply?: boolean }) {
  const [txt, setTxt] = useState('');
  const [re, setRe] = useState<Cmt>();
  const name = (id?: string) => profs.find(p => p.id === id)?.name;
  return (
    <div className="comments">
      {items.map((c, i) => {
        const cp = profs.find(p => p.id === c.by);
        const padre = c.re ? items.find(x => x.id === c.re) : undefined;
        return (
          <div key={c.id || i} id={c.id ? 'cmt-' + c.id : undefined} className={'cmt' + (padre ? ' cm-reply' : '')}>
            <Avatar p={cp} size={size} />
            <p>
              {padre && <span className="cm-re">↳ en respuesta a {padre.by === me.id ? 'vos' : name(padre.by)}</span>}
              <strong>{cp?.name}</strong> {c.text}
              {canReply && c.id && c.by !== me.id && <button type="button" className="cm-rbtn" onClick={() => setRe(c)}>Responder</button>}
            </p>
          </div>
        );
      })}
      {re && <p className="cm-to">Respondiendo a <b>{name(re.by)}</b> <button type="button" className="cm-rbtn" onClick={() => setRe(undefined)}>Cancelar</button></p>}
      <form onSubmit={e => { e.preventDefault(); if (txt.trim()) { onSend(txt.trim(), re?.id); setTxt(''); setRe(undefined); } }}>
        <input value={txt} onChange={e => setTxt(e.target.value)} placeholder={re ? `Respondé a ${name(re.by)}…` : 'Escribí un comentario…'} aria-label="Comentario" autoFocus={!!re} key={re?.id || 'n'} />
        <button className="link" disabled={!txt.trim()}>Publicar</button>
      </form>
    </div>
  );
}
