import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as i18n from '../src/app/i18n.js';

test('all four languages resolve and format strings', () => {
  for (const lang of ['en', 'es', 'pt', 'fr']) {
    i18n.setLang(lang);
    assert.equal(i18n.getLang(), lang);
    assert.ok(i18n.t('home.play').length > 0);
    assert.ok(i18n.t('home.record', { best: 12, depth: 30, chain: 4 }).includes('12'));
    assert.ok(i18n.tn('players', 2).includes('2'));
    assert.notEqual(i18n.t('home.play'), 'home.play');
  }
  assert.equal(i18n.resolveLang('pt-BR'), 'pt');
  assert.equal(i18n.resolveLang('fr-CA'), 'fr');
  assert.equal(i18n.resolveLang('es-419'), 'es');
  assert.equal(i18n.resolveLang('de-DE'), 'en');
});

test('every data-i18n key in index.html exists in all four languages', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const keys = [...html.matchAll(/data-i18n(?:-aria)?="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(keys.length >= 20, 'expected localized markup');
  for (const lang of i18n.LANGS) {
    i18n.setLang(lang);
    for (const k of keys) {
      assert.notEqual(i18n.t(k), k, `missing ${k} in ${lang}`);
    }
  }
});

test('result breakdown uses singular and plural in every language', () => {
  for (const lang of i18n.LANGS) {
    i18n.setLang(lang);
    assert.notEqual(i18n.tn('dead.gems', 1), 'dead.gems.one');
    assert.notEqual(i18n.tn('dead.gems', 2), 'dead.gems.other');
    assert.notEqual(i18n.tn('dead.chains', 1), 'dead.chains.one');
    assert.notEqual(i18n.tn('dead.chains', 0), 'dead.chains.other');
  }
  i18n.setLang('en');
  assert.equal(i18n.tn('dead.gems', 1), '1 gem');
  assert.equal(i18n.tn('dead.gems', 3), '3 gems');
  assert.equal(i18n.tn('dead.chains', 1), '1 chain');
  assert.equal(i18n.tn('dead.chains', 0), '0 chains');
});

test('nextLang cycles through all languages', () => {
  i18n.setLang('en');
  assert.equal(i18n.nextLang(), 'es');
  i18n.setLang('es');
  assert.equal(i18n.nextLang(), 'pt');
  i18n.setLang('pt');
  assert.equal(i18n.nextLang(), 'fr');
  i18n.setLang('fr');
  assert.equal(i18n.nextLang(), 'en');
});
