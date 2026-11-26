/**
 * AtaStore.js
 * Estado da ata em edição (padrão observável simples).
 * Eventos: { tipo: 'carregada' | 'campo' | 'estrutura', caminho? }
 */
import { STATUS_ATA } from '../models/AtaModel.js';

/** Lê um valor por caminho "a.b.0.c". */
export function lerCaminho(obj, caminho) {
  return caminho.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

/** Define um valor por caminho "a.b.0.c" (o caminho deve existir até o penúltimo nível). */
export function definirCaminho(obj, caminho, valor) {
  const partes = caminho.split('.');
  const ultimo = partes.pop();
  const alvo = partes.reduce((o, k) => (o == null ? undefined : o[k]), obj);
  if (alvo == null || typeof alvo !== 'object') throw new Error(`Caminho inexistente: ${caminho}`);
  if (['__proto__', 'constructor', 'prototype'].includes(ultimo)) throw new Error('Caminho proibido.');
  alvo[ultimo] = valor;
}

export class AtaStore {
  constructor() {
    this.ata = null;
    this.ouvintes = new Set();
  }

  get somenteLeitura() {
    return this.ata?.status === STATUS_ATA.FINALIZADA;
  }

  definir(ata) {
    this.ata = ata;
    this._emitir({ tipo: 'carregada' });
  }

  alterar(caminho, valor) {
    if (this.somenteLeitura) return;
    definirCaminho(this.ata, caminho, valor);
    this._emitir({ tipo: 'campo', caminho });
  }

  /** Alteração estrutural (incluir/remover/reordenar). */
  mutar(fn) {
    if (this.somenteLeitura) return;
    fn(this.ata);
    this._emitir({ tipo: 'estrutura' });
  }

  assinar(fn) {
    this.ouvintes.add(fn);
    return () => this.ouvintes.delete(fn);
  }

  _emitir(evento) {
    for (const fn of this.ouvintes) fn(evento, this.ata);
  }
}
