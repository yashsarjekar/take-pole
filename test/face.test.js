import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanFace } from '../server/face.js';
import { Game } from '../server/game.js';
import { cleanAvatar } from '../shared/look.js';
import { lap, jpg, seg } from './helper.js';
test('face picture: hidden details are cut out, anything else is refused', () => {
  const out = cleanFace('data:image/jpeg;base64,' + jpg(240, 320, [seg(0xe1, Buffer.from('Exif GPS home address')), seg(0xfe, Buffer.from('note to self'))], Buffer.from('<script>'))); assert.equal(out.toString('base64'), jpg()); assert.ok(!/GPS|note|script/.test(out.toString('latin1')));
  for (const b of [null, 5, {}, '', 'aGVsbG8=', jpg(241, 320), jpg(240, 4000), 'A'.repeat(200000), Buffer.from('<svg onload=alert(1)>'.repeat(20)).toString('base64'), jpg().slice(0, 60)]) assert.throws(() => cleanFace(b));
});
test('the head shape is kept with the picture, and only at its exact size', () => {
  const shape = Buffer.alloc(4684, 9); shape.write('TP3D'); const pic = Buffer.from(jpg(360, 480), 'base64'), both = Buffer.concat([pic, shape]);
  assert.deepEqual(cleanFace(both.toString('base64')), both); assert.deepEqual(cleanFace(Buffer.concat([Buffer.from(jpg(360, 480, [seg(0xe1, Buffer.from('GPS'))]), 'base64'), shape]).toString('base64')), both, 'hidden details still go');
  assert.deepEqual(cleanFace(Buffer.concat([pic, shape, Buffer.from('x')]).toString('base64')), pic, 'anything else after the picture is dropped');
});
test('the hairstyle is kept with the head shape, and only at its exact size', () => {
  const shape = Buffer.alloc(4684, 9), hair = Buffer.alloc(3470, 5); shape.write('TP3D'); hair.write('TPHR'); const pic = Buffer.from(jpg(360, 480), 'base64'), all = Buffer.concat([pic, hair, shape]);
  assert.deepEqual(cleanFace(all.toString('base64')), all); assert.deepEqual(cleanFace(Buffer.concat([pic, hair.subarray(0, 3000), shape]).toString('base64')), Buffer.concat([pic, shape]), 'a cut-off one is dropped');
  assert.equal(cleanAvatar({ hair: 7, hairC: 8 }).hair, 7); assert.equal(cleanAvatar({ hair: 8, hairC: 9 }).hair, 0); assert.equal(cleanAvatar({ hairC: 8 }).hairC, 8); assert.equal(cleanAvatar({ hairC: 9 }).hairC, 0);
});
test('a face belongs to one account, cannot be borrowed, and is gone once removed', () => {
  const g = new Game({ house: { name: 'HOUSE', bytes: lap(17) } }), a = g.register('Yash'), b = g.register('Meera'); const f = g.setFace(a.token, jpg()).face; assert.match(f, /^[0-9a-f]{24}$/); assert.equal(g.face(f).toString('base64'), jpg());
  g.look(b.token, { avatar: { face: f }, face: f }); assert.equal(g.me(b.token).face, null); assert.throws(() => g.setFace('wrong', jpg()), /Sign in/); assert.throws(() => g.setFace(a.token, 'junk'), /cannot be used/); assert.equal(g.me(a.token).face, f, 'a bad upload keeps the old face');
  const n = g.setFace(a.token, jpg()).face; assert.notEqual(n, f); assert.throws(() => g.face(f), /Not found/); assert.equal(g.setFace(a.token, null).face, null); assert.throws(() => g.face(n), /Not found/); assert.equal(Object.keys(g.db.faces).length, 0); assert.throws(() => g.face('constructor'), /Not found/);
});
